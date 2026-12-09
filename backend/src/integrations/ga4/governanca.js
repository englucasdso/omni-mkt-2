/**
 * Governança com dados do GA4 e do Tag Manager (só leitura).
 *
 * Usa o login do Google feito na tela de teste do GA4 (máquina do servidor).
 * As respostas ficam guardadas por 30 minutos, para quem abre a tela pelo IP
 * não disparar uma chamada ao Google a cada clique.
 *
 * O cruzamento com os mapas é feito na tela, com o inventário que ela já tem.
 */
import { googleApi } from './ga4Client.js';

const ADMIN = 'https://analyticsadmin.googleapis.com/v1beta';
const ADMIN_ALPHA = 'https://analyticsadmin.googleapis.com/v1alpha';
const DATA = 'https://analyticsdata.googleapis.com/v1beta';
const GTM = 'https://tagmanager.googleapis.com/tagmanager/v2';
const VALIDADE_MS = 30 * 60_000;
const DIAS = 30;

const cache = new Map(); // chave -> { em, dados }

async function guardado(chave, atualizar, buscar) {
  const c = cache.get(chave);
  if (!atualizar && c && Date.now() - c.em < VALIDADE_MS) return { ...c.dados, guardadoEm: new Date(c.em).toISOString() };
  const dados = await buscar();
  const em = Date.now();
  cache.set(chave, { em, dados });
  return { ...dados, guardadoEm: new Date(em).toISOString() };
}

export function limparCache() {
  cache.clear();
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
      googleApi(`${DATA}/properties/${pid}:runReport`, {
        method: 'POST',
        body: {
          dateRanges: [{ startDate: `${DIAS}daysAgo`, endDate: 'yesterday' }],
          dimensions: [{ name: 'eventName' }, { name: 'date' }],
          metrics: [{ name: 'eventCount' }],
          limit: 100000,
        },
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
