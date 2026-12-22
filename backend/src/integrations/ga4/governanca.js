/**
 * Governança com dados do GA4 e do Tag Manager (só leitura).
 *
 * Usa o login do Google feito na tela de teste do GA4 (máquina do servidor).
 * Toda leitura fica gravada na base local (backend/data/google-base) e as telas leem
 * sempre dela, na hora: quem atualiza é a sincronização (manual ou a cada poucas horas).
 * O Google só é chamado por uma tela quando aquele dado nunca foi lido. Leituras iguais
 * ao mesmo tempo viram uma só, e se o Google falhar fica a última leitura boa.
 *
 * O cruzamento com os mapas é feito na tela, com o inventário que ela já tem.
 */
import { googleApi } from './ga4Client.js';
import * as base from '../../repositories/googleBaseRepository.js';
/**
 * Cota do GA4 por propriedade (PR 68). O Google conta "tokens" por hora e por dia em cada
 * propriedade; ao passar, recusa tudo até a cota voltar. Cada relatório pede a cota junto
 * (returnPropertyQuota) e, se sobrar menos de 10%, o OMNI para de pedir àquela propriedade
 * até a hora seguinte ou o dia seguinte, com uma frase clara, em vez de estourar.
 */
const cotaPausada = new Map();
const PERTO_DO_FIM = 0.1;
export function situacaoCotaGa4() {
  const agora = Date.now();
  return [...cotaPausada.entries()].filter(([, v]) => v.ate > agora).map(([propriedade, v]) => ({ propriedade, ...v }));
}
function exigirCota(pid, agora = Date.now()) {
  const p = cotaPausada.get(pid);
  if (p && p.ate > agora) {
    throw Object.assign(new Error(p.motivo), { etapa: 'cota', status: 503 });
  }
}
export function conferirCota(pid, cota, agora = new Date()) {
  if (!cota) return;
  const perto = (q) => q && typeof q.remaining === 'number' && typeof q.consumed === 'number'
    && q.remaining < PERTO_DO_FIM * (q.remaining + q.consumed);
  if (perto(cota.tokensPerDay)) {
    // A cota diária do GA4 volta à meia-noite do horário do Pacífico (~05h em Brasília); próximo dia + margem
    const ate = new Date(agora); ate.setUTCHours(8, 5, 0, 0); if (ate <= agora) ate.setUTCDate(ate.getUTCDate() + 1);
    cotaPausada.set(pid, { ate: ate.getTime(), motivo: `A cota diária do GA4 da propriedade ${pid} está no fim (restam ${cota.tokensPerDay.remaining}). O OMNI volta a ler essa propriedade amanhã, por volta das 05h.` });
  } else if (perto(cota.tokensPerHour)) {
    const ate = new Date(agora); ate.setUTCMinutes(60, 30, 0);
    cotaPausada.set(pid, { ate: ate.getTime(), motivo: `A cota por hora do GA4 da propriedade ${pid} está no fim. O OMNI volta a ler essa propriedade às ${ate.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' })}.` });
  }
}
async function relatorioGa4(pid, body) {
  exigirCota(pid);
  const r = await googleApi(`${DATA}/properties/${pid}:runReport`, { method: 'POST', body: { ...body, returnPropertyQuota: true } });
  conferirCota(pid, r?.propertyQuota);
  return r;
}

const base_ler = (chave) => { try { return base.ler(chave); } catch { return null; } };

const ADMIN = 'https://analyticsadmin.googleapis.com/v1beta';
const ADMIN_ALPHA = 'https://analyticsadmin.googleapis.com/v1alpha';
const DATA = 'https://analyticsdata.googleapis.com/v1beta';
const GTM = 'https://tagmanager.googleapis.com/tagmanager/v2';
const VALIDADE_MS = 30 * 60_000;
const DIAS = 30;

const cache = new Map(); // chave -> { em, dados }
const emAndamento = new Map(); // chave -> Promise (a mesma leitura não sai duas vezes ao mesmo tempo)

/** Quando a leitura está "velha" (para a tela avisar): configuração 6 horas; disparos e tags, 30 minutos. */
const VALIDADE_LONGA_MS = 6 * 60 * 60_000;
const LONGA = [/^ga4:propriedades$/, /^ga4:indice-fluxos$/, /^ga4:regras:/, /^ga4:dimensoes:/, /^gtm:conteineres$/];
export const validadeDe = (chave) => (LONGA.some((r) => r.test(chave)) ? VALIDADE_LONGA_MS : VALIDADE_MS);

/**
 * Leitura guardada na base local:
 * - se já foi lida alguma vez, responde a base na hora (sem esperar o Google), de qualquer idade;
 *   a sincronização é quem mantém a base em dia (validadeDe só diz quando ela está "velha");
 * - se nunca foi lida, ou se pediram para atualizar, busca no Google e grava;
 * - várias pessoas ao mesmo tempo esperam a mesma leitura;
 * - se o Google falhar ou limitar, responde a última leitura boa, avisando.
 */
export async function guardado(chave, atualizar, buscar) {
  let c = cache.get(chave);
  if (!c) {
    const salvo = base.ler(chave);
    if (salvo) { c = { em: salvo.em, dados: salvo.dados }; cache.set(chave, c); }
  }
  const resposta = (x, extra = {}) => ({ ...x.dados, guardadoEm: new Date(x.em).toISOString(), ...extra });
  if (!atualizar && c) return resposta(c);
  if (emAndamento.has(chave)) return emAndamento.get(chave);
  const leitura = (async () => {
    try {
      const dados = await buscar();
      const novo = { em: Date.now(), dados };
      cache.set(chave, novo);
      try { base.gravar(chave, novo.em, dados); } catch (e) { console.warn(`[Governança] Não gravou ${chave} na base local: ${e.message}`); }
      return resposta(novo);
    } catch (e) {
      // Erro de entrada (ex.: faltou a propriedade) não tem o que reaproveitar
      if (c && e?.status !== 400) {
        console.warn(`[Governança] ${chave}: Google falhou (${e.message}); usando a leitura de ${new Date(c.em).toLocaleString('pt-BR')}.`);
        return resposta(c, { desatualizado: true, aviso: `O Google não respondeu agora (${e.message}). Mostrando a última leitura.` });
      }
      throw e;
    } finally {
      emAndamento.delete(chave);
    }
  })();
  emAndamento.set(chave, leitura);
  return leitura;
}

export function limparCache() {
  cache.clear();
  emAndamento.clear();
}

/* ---------------- GA4 ---------------- */

/** Propriedades do GA4 que o login enxerga. */
export function propriedadesGa4({ atualizar = false } = {}) {
  return guardado('ga4:propriedades', atualizar, async () => {
    const itens = [];
    let pageToken = '';
    do {
      const r = await googleApi(`${ADMIN}/accountSummaries?pageSize=200${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`);
      for (const a of r.accountSummaries || []) {
        for (const p of a.propertySummaries || []) {
          itens.push({ id: String(p.property || '').replace('properties/', ''), nome: p.displayName || '', conta: a.displayName || '' });
        }
      }
      pageToken = r.nextPageToken || '';
    } while (pageToken);
    itens.sort((x, y) => x.conta.localeCompare(y.conta) || x.nome.localeCompare(y.nome));
    return { itens };
  });
}

/**
 * Eventos de uma propriedade nos últimos 30 dias, com a série diária e a marca de
 * evento de conversão (no GA4: "evento principal" / key event).
 */
export function eventosGa4(propriedade, { atualizar = false } = {}) {
  const pid = String(propriedade || '').replace(/\D/g, '');
  if (!pid) throw Object.assign(new Error('Escolha uma propriedade do GA4.'), { etapa: 'entrada', status: 400 });
  return guardado(`ga4:eventos:${pid}`, atualizar, async () => {
    const [chave, relatorio] = await Promise.all([
      googleApi(`${ADMIN}/properties/${pid}/keyEvents?pageSize=200`),
      relatorioGa4(pid, {
        dateRanges: [{ startDate: `${DIAS}daysAgo`, endDate: 'yesterday' }],
        dimensions: [{ name: 'eventName' }, { name: 'date' }],
        metrics: [{ name: 'eventCount' }],
        limit: 100000,
      }),
    ]);

    const eventos = montarEventos(chave, relatorio, new Date());
    return { propriedade: pid, dias: DIAS, eventos };
  });
}


/**
 * Junta os eventos de conversão (Admin API) com o relatório de eventos (Data API):
 * total e série diária dos últimos 30 dias (a última posição é ontem).
 * Conversão sem nenhum disparo também entra, com total zero.
 */
export function montarEventos(chave, relatorio, hoje) {
  // Série diária por evento (30 posições, a última é ontem)
  const dias = Array.from({ length: DIAS }, (_, i) => {
    const d = new Date(hoje);
    d.setDate(d.getDate() - (DIAS - i));
    return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  });
  const posicao = new Map(dias.map((d, i) => [d, i]));
  const porEvento = new Map();
  for (const row of relatorio.rows || []) {
    const nome = row.dimensionValues?.[0]?.value || '';
    const data = row.dimensionValues?.[1]?.value || '';
    const n = Number(row.metricValues?.[0]?.value || 0);
    if (!porEvento.has(nome)) porEvento.set(nome, { nome, total: 0, serie: new Array(DIAS).fill(0) });
    const e = porEvento.get(nome);
    e.total += n;
    const i = posicao.get(data);
    if (i !== undefined) e.serie[i] += n;
  }

  const conversoes = (chave.keyEvents || []).map((k) => ({ nome: k.eventName, criadoEm: k.createTime || null }));
  for (const c of conversoes) {
    if (!porEvento.has(c.nome)) porEvento.set(c.nome, { nome: c.nome, total: 0, serie: new Array(DIAS).fill(0) });
  }
  const nomesConversao = new Set(conversoes.map((c) => c.nome));
  const eventos = [...porEvento.values()]
    .map((e) => ({ ...e, conversao: nomesConversao.has(e.nome) }))
    .sort((a, b) => Number(b.conversao) - Number(a.conversao) || b.total - a.total);

  return eventos;
}

/**
 * Regras de "Criar evento" (evento de origem + condições) de todos os fluxos da propriedade.
 * Essa parte da API do Google ainda é alpha: se falhar, a tela segue sem as regras.
 */
export function regrasGa4(propriedade, { atualizar = false } = {}) {
  const pid = String(propriedade || '').replace(/\D/g, '');
  if (!pid) throw Object.assign(new Error('Escolha uma propriedade do GA4.'), { etapa: 'entrada', status: 400 });
  return guardado(`ga4:regras:${pid}`, atualizar, async () => {
    const fluxos = await googleApi(`${ADMIN}/properties/${pid}/dataStreams?pageSize=200`);
    const regras = [];
    for (const f of fluxos.dataStreams || []) {
      const sid = String(f.name || '').split('/').pop();
      const r = await googleApi(`${ADMIN_ALPHA}/properties/${pid}/dataStreams/${sid}/eventCreateRules?pageSize=200`);
      for (const x of r.eventCreateRules || []) {
        regras.push({
          fluxo: f.displayName || sid,
          evento: x.destinationEvent || '',
          copiaParametros: Boolean(x.sourceCopyParameters),
          condicoes: (x.eventConditions || []).map((c) => ({
            campo: c.field || '', comparacao: c.comparisonType || '', valor: c.value || '', negada: Boolean(c.negated),
          })),
          alteracoes: (x.parameterMutations || []).map((m) => ({ parametro: m.parameter || '', valor: m.parameterValue || '' })),
        });
      }
    }
    return { propriedade: pid, regras };
  });
}

/** Dimensões e métricas personalizadas, e o nível da propriedade (padrão ou 360) para os limites. */
export function dimensoesGa4(propriedade, { atualizar = false } = {}) {
  const pid = String(propriedade || '').replace(/\D/g, '');
  if (!pid) throw Object.assign(new Error('Escolha uma propriedade do GA4.'), { etapa: 'entrada', status: 400 });
  return guardado(`ga4:dimensoes:${pid}`, atualizar, async () => {
    const [prop, dims, mets] = await Promise.all([
      googleApi(`${ADMIN}/properties/${pid}`),
      googleApi(`${ADMIN}/properties/${pid}/customDimensions?pageSize=200`),
      googleApi(`${ADMIN}/properties/${pid}/customMetrics?pageSize=200`),
    ]);
    const nivel360 = String(prop.serviceLevel || '').includes('360');
    return {
      propriedade: pid,
      nivel: nivel360 ? '360' : 'padrao',
      // Limites publicados pelo Google para cada nível
      limites: nivel360 ? { evento: 125, usuario: 100, item: 25, metricas: 125 } : { evento: 50, usuario: 25, item: 10, metricas: 50 },
      dimensoes: (dims.customDimensions || []).map((d) => ({
        parametro: d.parameterName || '', nome: d.displayName || '', escopo: d.scope || '', descricao: d.description || '',
      })),
      metricas: (mets.customMetrics || []).map((m) => ({
        parametro: m.parameterName || '', nome: m.displayName || '', escopo: m.scope || '', unidade: m.measurementUnit || '',
      })),
    };
  });
}

/**
 * Parâmetros que identificam uma tela no GA4 (regra do time, 22/12):
 * interação = element_name, action e location; visualização = screen name e path; nos dois, product, flow e index.
 * Os de usuário (user_id, segment...) ficam de fora. Até 8 parâmetros: com o eventName, o limite de 9 dimensões do GA4.
 */
export const PARAMETROS_DA_TELA = ['element_name', 'action', 'location', 'screen_name', 'screen_path', 'product', 'flow', 'index'];

/** Outros nomes que a dimensão pode ter na propriedade (formato antigo, em português). */
export const APELIDOS_DO_PARAMETRO = {
  element_name: ['element_name', 'nome_elemento', 'elemento'],
  action: ['action', 'tipo_acao'],
  location: ['location', 'local_acao'],
  screen_name: ['screen_name', 'firebase_screen'],
  screen_path: ['screen_path'],
  product: ['product', 'produto'],
  flow: ['flow', 'fluxo'],
  index: ['index'],
};

/** Eventos de interação e de visualização e as variações (Event_Data, event data, Screen_Data novo...). */
const REGEX_EVENTO_DA_TELA = '.*(event|screen)[ _-]?data.*';

/**
 * Qual dimensão personalizada (de evento) a propriedade tem para cada parâmetro da tela:
 * o mesmo nome (ou um apelido), ou terminado nele (ga_event_action, ga_event.action). Sem dimensão: fica de fora.
 */
export function dimensoesDaTela(dimensoes = []) {
  const deEvento = dimensoes.filter((d) => !d.escopo || d.escopo === 'EVENT');
  const out = {};
  const usadas = new Set();
  for (const p of PARAMETROS_DA_TELA) {
    const nomes = APELIDOS_DO_PARAMETRO[p] || [p];
    const livre = (x) => !usadas.has(x.parametro);
    const d = nomes.map((n) => deEvento.find((x) => livre(x) && x.parametro === n)).find(Boolean)
      || nomes.map((n) => deEvento.find((x) => livre(x) && (x.parametro.endsWith(`_${n}`) || x.parametro.endsWith(`.${n}`)))).find(Boolean);
    if (d) { out[p] = d.parametro; usadas.add(d.parametro); }
  }
  return out;
}

/** Linhas do relatório: o evento, o valor de cada parâmetro e os disparos em 30 dias. */
export function montarCombinacoes(relatorio, parametros) {
  const linhas = [];
  for (const row of relatorio.rows || []) {
    const v = row.dimensionValues || [];
    const valores = {};
    parametros.forEach((p, i) => {
      const x = v[i + 1]?.value;
      // "(not set)": o parâmetro não veio nesse disparo
      if (x && x !== '(not set)') valores[p] = x;
    });
    linhas.push({ evento: v[0]?.value || '', valores, total: Number(row.metricValues?.[0]?.value || 0) });
  }
  return linhas.sort((a, b) => b.total - a.total);
}

/**
 * Combinações que chegam no GA4 para os eventos de tela (interação e visualização), quebradas
 * pelos parâmetros que identificam a tela e que a propriedade tem como dimensão.
 * É com isso que cada tela dos mapas é conferida pelo snippet, e não só pelo nome do evento.
 */
export function combinacoesGa4(propriedade, { atualizar = false } = {}) {
  const pid = String(propriedade || '').replace(/\D/g, '');
  if (!pid) throw Object.assign(new Error('Escolha uma propriedade do GA4.'), { etapa: 'entrada', status: 400 });
  return guardado(`ga4:combinacoes:${pid}`, atualizar, async () => {
    const dims = await dimensoesGa4(pid);
    const porParametro = dimensoesDaTela(dims.dimensoes || []);
    const parametros = Object.keys(porParametro);
    // Um parâmetro sem dimensão faria o GA4 recusar o pedido inteiro: só os que existem
    const relatorio = await relatorioGa4(pid, {
      dateRanges: [{ startDate: `${DIAS}daysAgo`, endDate: 'yesterday' }],
      dimensions: [{ name: 'eventName' }, ...parametros.map((p) => ({ name: `customEvent:${porParametro[p]}` }))],
      metrics: [{ name: 'eventCount' }],
      dimensionFilter: { filter: { fieldName: 'eventName', stringFilter: { matchType: 'FULL_REGEXP', value: REGEX_EVENTO_DA_TELA, caseSensitive: false } } },
      limit: 100000,
    });
    return { propriedade: pid, dias: DIAS, parametros, semDimensao: PARAMETROS_DA_TELA.filter((p) => !porParametro[p]), linhas: montarCombinacoes(relatorio, parametros) };
  });
}

/* ---------------- Tag Manager ---------------- */

/** Contêineres do Tag Manager que o login enxerga. */
export function conteineresGtm({ atualizar = false } = {}) {
  return guardado('gtm:conteineres', atualizar, async () => {
    const contas = await googleApi(`${GTM}/accounts`);
    const itens = [];
    for (const a of contas.account || []) {
      const cs = await googleApi(`${GTM}/accounts/${a.accountId}/containers`);
      for (const c of cs.container || []) {
        itens.push({ conta: a.name || '', contaId: a.accountId, id: c.containerId, publicId: c.publicId || '', nome: c.name || '' });
      }
    }
    itens.sort((x, y) => x.conta.localeCompare(y.conta) || x.nome.localeCompare(y.nome));
    return { itens };
  });
}

const valorParametro = (params, chave) => (params || []).find((p) => p.key === chave)?.value ?? '';
/**
 * Evento do dataLayer que dispara um acionador de "Evento personalizado":
 * é a ponte entre o nome no código do mapa e o nome que chega no GA4.
 */
function eventoDoAcionador(t) {
  if (t.type !== 'customEvent') return null;
  for (const f of t.customEventFilter || []) {
    const arg = (k) => (f.parameter || []).find((p) => p.key === k)?.value ?? '';
    const valor = String(arg('arg1'));
    if (!valor) continue;
    return { valor, comparacao: f.type || 'equals' };
  }
  return null;
}

/** Parâmetros do evento da tag GA4 (tabela "Parâmetros do evento" do Tag Manager). */
function parametrosDoEvento(params) {
  const out = [];
  for (const p of params || []) {
    if (!['eventSettingsTable', 'eventParameters'].includes(p.key) || !Array.isArray(p.list)) continue;
    for (const linha of p.list) {
      const campos = new Map((linha.map || []).map((m) => [m.key, m.value]));
      const nome = campos.get('parameter') ?? campos.get('name') ?? '';
      if (nome) out.push({ nome: String(nome), valor: String(campos.get('parameterValue') ?? campos.get('value') ?? '') });
    }
  }
  return out;
}

const TIPOS_ACIONADOR = {
  pageview: 'Visualização de página', domReady: 'DOM pronto', windowLoaded: 'Janela carregada', customEvent: 'Evento personalizado',
  click: 'Clique', linkClick: 'Clique em link', formSubmission: 'Envio de formulário', historyChange: 'Mudança de histórico',
  timer: 'Temporizador', scrollDepth: 'Rolagem', elementVisibility: 'Visibilidade de elemento', youTubeVideo: 'Vídeo do YouTube',
  jsError: 'Erro de JavaScript', triggerGroup: 'Grupo de acionadores', init: 'Inicialização', consentInit: 'Inicialização de consentimento',
};
const tipoAcionador = (t) => TIPOS_ACIONADOR[t] || t || '';

const quando = (fingerprint) => {
  const n = Number(fingerprint);
  return Number.isFinite(n) && n > 1e12 ? new Date(n).toISOString() : null;
};

/** Tags e acionadores da versão publicada de um contêiner. */
export function tagsGtm(contaId, conteinerId, { atualizar = false } = {}) {
  const a = String(contaId || '').replace(/\D/g, '');
  const c = String(conteinerId || '').replace(/\D/g, '');
  if (!a || !c) throw Object.assign(new Error('Escolha um contêiner do Tag Manager.'), { etapa: 'entrada', status: 400 });
  return guardado(`gtm:tags:${a}:${c}`, atualizar, async () => {
    const v = await googleApi(`${GTM}/accounts/${a}/containers/${c}/versions:live`);
    const acionadores = new Map((v.trigger || []).map((t) => [t.triggerId, { nome: t.name || '', tipo: tipoAcionador(t.type), eventoDataLayer: eventoDoAcionador(t) }]));
    const nomeAcionador = (id) => acionadores.get(id) || { nome: `Acionador ${id}`, tipo: '', eventoDataLayer: null };
    const tags = (v.tag || []).map((t) => {
      const ga4Evento = t.type === 'gaawe';
      const nomeEvento = ga4Evento ? String(valorParametro(t.parameter, 'eventName')) : '';
      const ids = t.firingTriggerId || [];
      return {
        id: t.tagId,
        nome: t.name || '',
        tipo: t.type || '',
        ga4Evento,
        nomeEvento,
        eventoDinamico: /\{\{.+\}\}/.test(nomeEvento),
        pausada: Boolean(t.paused),
        acionadores: ids.map((id) => nomeAcionador(id).nome),
        acionadoresDetalhe: ids.map((id) => nomeAcionador(id)),
        bloqueios: (t.blockingTriggerId || []).map((id) => nomeAcionador(id).nome),
        parametros: parametrosDoEvento(t.parameter),
        medicao: String(valorParametro(t.parameter, 'measurementIdOverride') || valorParametro(t.parameter, 'measurementId') || ''),
        observacao: t.notes || '',
        link: t.tagManagerUrl || '',
        alteradaEm: quando(t.fingerprint),
      };
    });
    return {
      conteiner: { contaId: a, id: c, publicId: v.container?.publicId || '', nome: v.container?.name || '' },
      versao: { id: v.containerVersionId || '', nome: v.name || '', publicadaEm: quando(v.fingerprint), link: v.tagManagerUrl || '' },
      tags,
    };
  });
}

/* ---------------- Histórico de mudanças ---------------- */

const VERSOES_HISTORICO = 6;

/** Itens de uma versão do contêiner, por tipo, com a marca de alteração de cada um. */
function itensDaVersao(v) {
  const pega = (lista, id, tipo) => (lista || []).map((x) => ({ tipo, id: String(x[id]), nome: x.name || '', marca: String(x.fingerprint || ''), link: x.tagManagerUrl || '' }));
  return [...pega(v.tag, 'tagId', 'tag'), ...pega(v.trigger, 'triggerId', 'acionador'), ...pega(v.variable, 'variableId', 'variavel')];
}

/**
 * O que mudou de uma versão do contêiner para a seguinte: itens criados, removidos e
 * alterados (a marca de alteração do Tag Manager mudou).
 */
export function diffVersoes(anterior, atual) {
  const antes = new Map(itensDaVersao(anterior).map((i) => [`${i.tipo}:${i.id}`, i]));
  const depois = new Map(itensDaVersao(atual).map((i) => [`${i.tipo}:${i.id}`, i]));
  const mudancas = [];
  for (const [k, i] of depois) {
    const a = antes.get(k);
    if (!a) mudancas.push({ acao: 'criado', tipo: i.tipo, nome: i.nome, link: i.link });
    else if (a.marca !== i.marca || a.nome !== i.nome) mudancas.push({ acao: 'alterado', tipo: i.tipo, nome: i.nome, antes: a.nome !== i.nome ? a.nome : undefined, link: i.link });
  }
  for (const [k, a] of antes) if (!depois.has(k)) mudancas.push({ acao: 'removido', tipo: a.tipo, nome: a.nome });
  const ordem = { tag: 0, acionador: 1, variavel: 2 };
  return mudancas.sort((x, y) => ordem[x.tipo] - ordem[y.tipo] || x.nome.localeCompare(y.nome));
}

/**
 * Últimas versões do contêiner e o que cada uma mudou em relação à anterior.
 * O Tag Manager não informa pela API quem publicou: só a data em que a versão foi criada.
 */
/** O histórico guardado ainda vale? (a versão mais recente e a publicada são as mesmas) */
export function salvoAtual(dados, maisRecente, publicada) {
  const itens = dados?.itens;
  if (!Array.isArray(itens) || !itens.length || !maisRecente) return false;
  if (String(itens[0].id) !== String(maisRecente)) return false;
  const pub = itens.find((i) => i.publicada);
  return pub ? String(pub.id) === String(publicada) : !itens.some((i) => String(i.id) === String(publicada));
}

export function historicoGtm(contaId, conteinerId, { atualizar = false } = {}) {
  const a = String(contaId || '').replace(/\D/g, '');
  const c = String(conteinerId || '').replace(/\D/g, '');
  if (!a || !c) throw Object.assign(new Error('Escolha um contêiner do Tag Manager.'), { etapa: 'entrada', status: 400 });
  return guardado(`gtm:historico:${a}:${c}`, atualizar, async () => {
    const base = `${GTM}/accounts/${a}/containers/${c}`;
    const [cab, viva] = [await googleApi(`${base}/version_headers`), await googleApi(`${base}/versions:live`)];
    const ids = (cab.containerVersionHeader || [])
      .filter((h) => !h.deleted && Number(h.containerVersionId) > 0)
      .map((h) => Number(h.containerVersionId))
      .sort((x, y) => y - x)
      .slice(0, VERSOES_HISTORICO + 1); // uma a mais, para saber o que a mais antiga mudou
    // Nada novo desde a última leitura (mesma versão mais recente e mesma publicada): reaproveita,
    // sem ler versão por versão. É o que mais economiza chamadas ao Tag Manager.
    const salvo = base_ler(`gtm:historico:${a}:${c}`);
    if (salvoAtual(salvo?.dados, ids[0], viva.containerVersionId)) return salvo.dados;
    const versoes = [];
    let aviso = '';
    for (const id of ids) {
      if (String(id) === String(viva.containerVersionId)) { versoes.push(viva); continue; }
      try {
        versoes.push(await googleApi(`${base}/versions/${id}`));
      } catch (e) {
        if (e.status === 429) { aviso = 'O Tag Manager limitou as leituras: aparecem só as versões mais recentes.'; break; }
        throw e;
      }
    }
    const itens = versoes.slice(0, VERSOES_HISTORICO).map((v, i) => {
      const anterior = versoes[i + 1];
      return {
        id: String(v.containerVersionId || ''),
        nome: v.name || '',
        descricao: v.description || '',
        criadaEm: quando(v.fingerprint),
        publicada: String(v.containerVersionId) === String(viva.containerVersionId),
        link: v.tagManagerUrl || '',
        mudancas: anterior ? diffVersoes(anterior, v) : null,
      };
    });
    return { conteiner: { contaId: a, id: c, publicId: viva.container?.publicId || '', nome: viva.container?.name || '' }, versoes: itens, aviso };
  });
}

/**
 * Foto da configuração do GA4 que o OMNI compara a cada leitura: eventos de conversão,
 * dimensões e métricas personalizadas e regras de "Criar evento".
 * A API do histórico de alterações do GA4 pede permissão de edição, e o OMNI só lê;
 * por isso as mudanças são as percebidas entre uma leitura e outra.
 */
const COMPARACAO = {
  EQUALS: 'igual a', EQUALS_CASE_INSENSITIVE: 'igual a (sem caixa)', CONTAINS: 'contém', CONTAINS_CASE_INSENSITIVE: 'contém (sem caixa)',
  STARTS_WITH: 'começa com', STARTS_WITH_CASE_INSENSITIVE: 'começa com (sem caixa)', ENDS_WITH: 'termina com', ENDS_WITH_CASE_INSENSITIVE: 'termina com (sem caixa)',
  REGULAR_EXPRESSION: 'bate com a regex', REGULAR_EXPRESSION_CASE_INSENSITIVE: 'bate com a regex (sem caixa)',
  GREATER_THAN: 'maior que', GREATER_THAN_OR_EQUAL: 'maior ou igual a', LESS_THAN: 'menor que', LESS_THAN_OR_EQUAL: 'menor ou igual a',
};
const CONTAGEM = { ONCE_PER_EVENT: 'conta todo disparo', ONCE_PER_SESSION: 'conta uma vez por sessão' };

export async function fotoGa4(propriedade) {
  const pid = String(propriedade || '').replace(/\D/g, '');
  if (!pid) throw Object.assign(new Error('Escolha uma propriedade do GA4.'), { etapa: 'entrada', status: 400 });
  const [chave, dims, mets] = await Promise.all([
    googleApi(`${ADMIN}/properties/${pid}/keyEvents?pageSize=200`),
    googleApi(`${ADMIN}/properties/${pid}/customDimensions?pageSize=200`),
    googleApi(`${ADMIN}/properties/${pid}/customMetrics?pageSize=200`),
  ]);
  let regras = null;
  try { regras = (await regrasGa4(pid)).regras; } catch { regras = null; } // alpha: pode falhar
  const itens = [];
  for (const k of chave.keyEvents || []) itens.push({ tipo: 'conversao', chave: k.eventName, nome: k.eventName, valor: CONTAGEM[k.countingMethod] || k.countingMethod || '', criadoEm: k.createTime || null });
  for (const d of dims.customDimensions || []) itens.push({ tipo: 'dimensao', chave: `${d.scope}:${d.parameterName}`, nome: d.displayName || d.parameterName, valor: `${d.parameterName} · ${d.scope}` });
  for (const m of mets.customMetrics || []) itens.push({ tipo: 'metrica', chave: `${m.scope}:${m.parameterName}`, nome: m.displayName || m.parameterName, valor: `${m.parameterName} · ${m.measurementUnit || ''}` });
  for (const r of regras || []) {
    const cond = r.condicoes.map((c) => `${c.campo} ${c.negada ? 'não ' : ''}${COMPARACAO[c.comparacao] || c.comparacao} ${c.valor}`).join(' e ');
    itens.push({ tipo: 'regra', chave: `${r.fluxo}:${r.evento}:${cond}`, nome: r.evento, valor: cond });
  }
  return { pid, itens, regrasLidas: regras !== null };
}

/** Compara duas fotos (antes e agora) e devolve o que foi criado, removido ou alterado. */
export function diffFotos(antes, agora, { compararRegras = true } = {}) {
  const ant = new Map((antes || []).map((i) => [`${i.tipo}:${i.chave}`, i]));
  const atu = new Map((agora || []).map((i) => [`${i.tipo}:${i.chave}`, i]));
  const mudancas = [];
  for (const [k, i] of atu) {
    const a = ant.get(k);
    if (!a) mudancas.push({ acao: 'criado', tipo: i.tipo, nome: i.nome, depois: i.valor });
    else if (a.nome !== i.nome || a.valor !== i.valor) mudancas.push({ acao: 'alterado', tipo: i.tipo, nome: i.nome, antes: a.nome !== i.nome ? a.nome : a.valor, depois: a.nome !== i.nome ? i.nome : i.valor });
  }
  for (const [k, a] of ant) {
    if (!atu.has(k) && (compararRegras || a.tipo !== 'regra')) mudancas.push({ acao: 'removido', tipo: a.tipo, nome: a.nome, antes: a.valor });
  }
  return mudancas;
}

/* ---------------- Fontes do mapa (cabeçalho do Confluence → GA4 / Tag Manager) ---------------- */

/**
 * Índice dos fluxos de dados de todas as propriedades: ID de medição (G-...), ID do fluxo
 * e ID do app do Firebase → propriedade. Lido uma vez e guardado por 30 minutos.
 */
export function indiceFluxos({ atualizar = false } = {}) {
  return guardado('ga4:indice-fluxos', atualizar, async () => {
    const { itens } = await propriedadesGa4({ atualizar });
    // Leitura anterior: se o Google falhar numa propriedade (ex.: limite por minuto durante a sincronização),
    // os fluxos dela continuam os da última leitura, em vez de sumirem (o mapa perdia a propriedade do GA4).
    const anterior = cache.get('ga4:indice-fluxos')?.dados || base_ler('ga4:indice-fluxos')?.dados || null;
    const fluxos = [];
    let falhas = 0;
    const fila = [...itens];
    const trabalhar = async () => {
      while (fila.length) {
        const p = fila.shift();
        try {
          const r = await googleApi(`${ADMIN}/properties/${p.id}/dataStreams?pageSize=200`);
          for (const f of r.dataStreams || []) {
            fluxos.push({
              propriedade: p.id,
              fluxo: String(f.name || '').split('/').pop(),
              nome: f.displayName || '',
              medicao: f.webStreamData?.measurementId || '',
              app: f.androidAppStreamData?.firebaseAppId || f.iosAppStreamData?.firebaseAppId || '',
            });
          }
        } catch {
          falhas += 1;
          for (const f of anterior?.fluxos || []) if (f.propriedade === p.id) fluxos.push(f);
        }
      }
    };
    await Promise.all(Array.from({ length: 4 }, trabalhar));
    if (falhas) console.warn(`[Governança] Fluxos do GA4: ${falhas} propriedade(s) sem resposta agora; mantidos os fluxos da última leitura.`);
    return { propriedades: itens, fluxos };
  });
}

/**
 * Lê o que o mapa diz no cabeçalho e acha a propriedade e o contêiner certos.
 * O campo do GA4 varia: ID de medição, ID do fluxo ou ID da propriedade (às vezes com texto junto).
 */
export function lerIdsDoCabecalho(ga4Bruto, gtmBruto) {
  const ga4 = String(ga4Bruto || '');
  const gtm = String(gtmBruto || '');
  return {
    medicoes: [...new Set((ga4.match(/\bG-[A-Z0-9]{4,}\b/gi) || []).map((x) => x.toUpperCase()))],
    numeros: [...new Set(ga4.replace(/\bG-[A-Z0-9]+\b/gi, ' ').match(/\b\d{6,}\b/g) || [])],
    conteineres: [...new Set((gtm.match(/\bGTM-[A-Z0-9]{4,}\b/gi) || []).map((x) => x.toUpperCase()))],
  };
}

/** Acha a propriedade a partir dos IDs lidos no cabeçalho (puro, para testar). */
export function acharPropriedade(ids, indice) {
  const porId = new Map(indice.propriedades.map((p) => [p.id, p]));
  for (const m of ids.medicoes) {
    const f = indice.fluxos.find((x) => x.medicao.toUpperCase() === m);
    if (f && porId.has(f.propriedade)) return { propriedade: porId.get(f.propriedade), via: 'medicao', valor: m, fluxo: f.nome };
  }
  for (const n of ids.numeros) {
    const f = indice.fluxos.find((x) => x.fluxo === n);
    if (f && porId.has(f.propriedade)) return { propriedade: porId.get(f.propriedade), via: 'fluxo', valor: n, fluxo: f.nome };
    if (porId.has(n)) return { propriedade: porId.get(n), via: 'propriedade', valor: n };
  }
  return null;
}

export async function fontesDoMapa(ga4Bruto, gtmBruto, { atualizar = false } = {}) {
  const ids = lerIdsDoCabecalho(ga4Bruto, gtmBruto);
  const out = { ga4: null, gtm: null };
  if (ids.medicoes.length || ids.numeros.length) {
    try {
      const achou = acharPropriedade(ids, await indiceFluxos({ atualizar }));
      out.ga4 = achou ? { ...achou, encontrado: true } : { encontrado: false, valor: [...ids.medicoes, ...ids.numeros].join(', ') };
    } catch (e) {
      out.ga4 = { encontrado: false, valor: [...ids.medicoes, ...ids.numeros].join(', '), erro: e.message, etapa: e.etapa || null };
    }
  }
  if (ids.conteineres.length) {
    try {
      const { itens } = await conteineresGtm({ atualizar });
      const c = itens.find((x) => ids.conteineres.includes(String(x.publicId).toUpperCase()));
      out.gtm = c ? { conteiner: c, valor: c.publicId, encontrado: true } : { encontrado: false, valor: ids.conteineres.join(', ') };
    } catch (e) {
      out.gtm = { encontrado: false, valor: ids.conteineres.join(', '), erro: e.message, etapa: e.etapa || null };
    }
  }
  return out;
}

/* ---------------- Relação GA4 ↔ GTM pelos mapas ---------------- */

/**
 * Monta, a partir do cabeçalho de cada mapa, quais contêineres do GTM cada propriedade do GA4
 * usa (puro, para testar). Um GA4 pode ter vários GTMs. Só vale o que o mapa informa.
 * mapas: [{ id, ga4, gtm }] (texto bruto do cabeçalho)
 */
export function montarRelacao(mapas, indice, conteineres) {
  const porPublico = new Map((conteineres || []).map((c) => [String(c.publicId).toUpperCase(), c]));
  const propriedades = {};
  const semGa4 = [];
  for (const m of mapas || []) {
    const ids = lerIdsDoCabecalho(m.ga4, m.gtm);
    const achou = (ids.medicoes.length || ids.numeros.length) ? acharPropriedade(ids, indice) : null;
    if (!achou) { semGa4.push(m.id); continue; }
    const pid = achou.propriedade.id;
    const p = propriedades[pid] || (propriedades[pid] = { mapas: [], conteineres: {}, semGtm: [] });
    p.mapas.push(m.id);
    const conhecidos = ids.conteineres.map((x) => porPublico.get(x)).filter(Boolean);
    if (!conhecidos.length) { p.semGtm.push(m.id); continue; }
    for (const c of conhecidos) {
      const chave = `${c.contaId}:${c.id}`;
      (p.conteineres[chave] || (p.conteineres[chave] = [])).push(m.id);
    }
  }
  return { propriedades, semGa4 };
}

/** Relação GA4 ↔ GTM a partir dos cabeçalhos dos mapas (lê o índice de fluxos e os contêineres guardados). */
export async function relacaoMapas(mapas, { atualizar = false } = {}) {
  const lista = Array.isArray(mapas) ? mapas.slice(0, 20000).map((m) => ({ id: String(m?.id || ''), ga4: String(m?.ga4 || '').slice(0, 500), gtm: String(m?.gtm || '').slice(0, 500) })) : [];
  const [indice, gtm] = await Promise.all([indiceFluxos({ atualizar }), conteineresGtm({ atualizar }).catch(() => ({ itens: [] }))]);
  const medicoes = {};
  for (const f of indice.fluxos || []) if (f.medicao) (medicoes[f.propriedade] || (medicoes[f.propriedade] = [])).push(f.medicao);
  return { ...montarRelacao(lista, indice, gtm.itens), medicoes };
}


/**
 * Tudo o que a base local tem do GA4 e do Tag Manager, de uma vez, sem falar com o Google:
 * cada propriedade com eventos, regras e de-para; cada contêiner com as tags e a última publicação.
 * Usado pela Insights, que vê todas as fontes (o recorte é pelo filtro de produto).
 * O que ainda não foi lido fica null (a sincronização completa preenche).
 */
export function baseCompleta(deparaDe = (_pid) => ({})) {
  const dados = (chave) => base.ler(chave)?.dados || null;
  const props = dados('ga4:propriedades')?.itens || [];
  const conts = dados('gtm:conteineres')?.itens || [];
  return {
    propriedades: props.map((p) => {
      const eventos = dados(`ga4:eventos:${p.id}`);
      return { ...p, eventos, regras: dados(`ga4:regras:${p.id}`)?.regras || [], depara: deparaDe(p.id) || {}, combinacoes: dados(`ga4:combinacoes:${p.id}`) };
    }),
    conteineres: conts.map((c) => {
      const t = dados(`gtm:tags:${c.contaId}:${c.id}`);
      return { conteiner: c, tags: t?.tags || null, publicadaEm: t?.versao?.publicadaEm || null };
    }),
  };
}
