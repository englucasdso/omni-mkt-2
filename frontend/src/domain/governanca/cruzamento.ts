/**
 * Cruzamento dos nomes de evento (GA4 / Tag Manager) com os mapas do OMNI.
 *
 * Um evento "está no mapa" quando o mesmo nome aparece num código de disparo:
 * no evento lido do snippet ou no valor dos parâmetros de nome de evento.
 * A comparação ignora maiúsculas, acentos, espaços e separadores
 * ("Screen Data", "screen_data" e "screen-data" são o mesmo nome).
 */
import type { Artifact, ScreenItem } from '../../types';
import type { Ga4Regra, GtmTag, VinculoManual } from '../../services/governanca';

export function chaveEvento(nome: string | null | undefined): string {
  return String(nome || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

/** Parâmetros que carregam o nome do evento no código de disparo. */
const PARAMETROS_DE_EVENTO = new Set(['event', 'event_name', 'eventname', 'ga_event_name', 'ga_event.name']);

export type ViaVinculo = 'manual' | 'regra' | 'gtm' | 'nome';

export interface OndeNoMapa {
  mapa: Artifact;
  telaIndice: number;
  status: string | null;
  /** Como o OMNI chegou nesse mapa (só nos cruzamentos com GA4/GTM) */
  via?: ViaVinculo;
  /** Explicação curta do vínculo */
  detalhe?: string;
}

export const ROTULO_VIA: Record<ViaVinculo, string> = {
  manual: 'de-para manual',
  regra: 'regra do GA4',
  gtm: 'Tag Manager',
  nome: 'mesmo nome',
};

/** Índice: nome do evento (normalizado) → onde aparece nos mapas, na ordem do inventário. */
/** Calculados uma vez por lista de mapas e reaproveitados entre as telas (PR 69). */
const guardaIndice = new WeakMap<Artifact[], Map<string, OndeNoMapa[]>>();
const guardaTelas = new WeakMap<Artifact[], TelaComValores[]>();
export function indiceDeEventos(artifacts: Artifact[]): Map<string, OndeNoMapa[]> {
  let r = guardaIndice.get(artifacts);
  if (!r) { r = calcularIndiceDeEventos(artifacts); guardaIndice.set(artifacts, r); }
  return r;
}
export function telasComValores(artifacts: Artifact[]): TelaComValores[] {
  let r = guardaTelas.get(artifacts);
  if (!r) { r = calcularTelasComValores(artifacts); guardaTelas.set(artifacts, r); }
  return r;
}

function calcularIndiceDeEventos(artifacts: Artifact[]): Map<string, OndeNoMapa[]> {
  const indice = new Map<string, OndeNoMapa[]>();
  const add = (nome: string, onde: OndeNoMapa) => {
    const k = chaveEvento(nome);
    if (!k) return;
    const lista = indice.get(k) || [];
    if (!lista.some((o) => o.mapa.id === onde.mapa.id)) lista.push(onde);
    indice.set(k, lista);
  };
  for (const mapa of artifacts) {
    if (mapa.artifact_type && mapa.artifact_type !== 'MAPA') continue;
    for (const tela of mapa.screens || []) {
      const onde: OndeNoMapa = { mapa, telaIndice: tela.screen_index, status: tela.status || null };
      for (const sn of tela.snippets || []) {
        if (sn.event_raw) add(sn.event_raw, onde);
        if (sn.event_normalized) add(sn.event_normalized, onde);
        for (const p of sn.parameters || []) {
          const chave = String(p.path || p.name || '').toLowerCase();
          if (PARAMETROS_DE_EVENTO.has(chave)) add(p.normalized_value || p.raw_value || p.value || '', onde);
        }
      }
    }
  }
  // Quando o mesmo evento está em vários mapas: primeiro os mapas GA4 (e híbridos),
  // depois o atualizado mais recentemente, que tende a ser o vigente.
  const peso = (m: Artifact) => (m.measurement_class === 'GA4' ? 0 : m.measurement_class === 'HIBRIDO' ? 1 : 2);
  indice.forEach((lista) => lista.sort((a, b) =>
    peso(a.mapa) - peso(b.mapa) || String(b.mapa.ultima_atualizacao || '').localeCompare(String(a.mapa.ultima_atualizacao || ''))));
  return indice;
}

/** Eventos automáticos do GA4: não são candidatos a conversão. */
const AUTOMATICOS = new Set([
  'page_view', 'session_start', 'first_visit', 'user_engagement', 'scroll', 'click', 'view_search_results',
  'screen_view', 'first_open', 'app_update', 'os_update', 'app_remove', 'app_clear_data', 'app_exception',
  'notification_receive', 'notification_open', 'notification_dismiss', 'form_start', 'form_submit',
  'file_download', 'video_start', 'video_progress', 'video_complete',
]);

/** Nome com cara de resultado de negócio (contratação, conclusão, compra...). */
const CARA_DE_CONVERSAO = /(sucesso|success|conclu|contrat|purchase|compra|finaliz|confirma|efetiva|aprovad|abertura_?de_?conta|cadastro|sign_?up|lead)/;

export function pareceConversao(nome: string): boolean {
  const k = chaveEvento(nome);
  return !AUTOMATICOS.has(k) && CARA_DE_CONVERSAO.test(k);
}


/* ---------------- de-para: GA4 / Tag Manager → mapas ---------------- */

const CAMPOS_CAMINHO = ['page_location', 'page_path', 'page_url', 'url', 'path', 'screen.path', 'screen_path', 'pagepath'];
const CAMPOS_TITULO = ['page_title', 'title', 'screen.name', 'screen_name', 'firebase_screen'];

export interface TelaComValores { mapa: Artifact; tela: ScreenItem; caminhos: string[]; titulos: string[] }

/** Caminhos de página e nomes de tela que cada tela dos mapas declara nos parâmetros. */
function calcularTelasComValores(artifacts: Artifact[]): TelaComValores[] {
  const out: TelaComValores[] = [];
  for (const mapa of artifacts) {
    if (mapa.artifact_type && mapa.artifact_type !== 'MAPA') continue;
    for (const tela of mapa.screens || []) {
      const caminhos = new Set<string>();
      const titulos = new Set<string>();
      for (const sn of tela.snippets || []) {
        for (const p of sn.parameters || []) {
          const chave = String(p.path || p.name || '').toLowerCase();
          const valor = String(p.raw_value || p.value || p.normalized_value || '').trim();
          if (!valor || valor.includes('{{')) continue;
          if (CAMPOS_CAMINHO.some((c) => chave === c || chave.endsWith(`.${c}`))) caminhos.add(valor);
          if (CAMPOS_TITULO.some((c) => chave === c || chave.endsWith(`.${c}`))) titulos.add(valor);
        }
      }
      if (caminhos.size || titulos.size) out.push({ mapa, tela, caminhos: [...caminhos], titulos: [...titulos] });
    }
  }
  return out;
}

/** Tira protocolo e domínio: o mapa guarda o caminho, a regra às vezes usa a URL inteira. */
const semDominio = (v: string) => v.replace(/^[a-z]+:\/\/[^/]+/i, '');

/** A condição da regra vale para algum dos valores da tela? */
function condicaoBate(comparacao: string, alvo: string, valores: string[]): boolean {
  const ci = comparacao.endsWith('_CASE_INSENSITIVE');
  const tipo = comparacao.replace('_CASE_INSENSITIVE', '');
  const norm = (x: string) => (ci ? x.toLowerCase() : x);
  let re: RegExp | null = null;
  if (tipo === 'REGULAR_EXPRESSION') {
    try { re = new RegExp(alvo, ci ? 'i' : ''); } catch { return false; }
  }
  const alvoCaminho = norm(semDominio(alvo));
  return valores.some((bruto) => {
    const v = norm(bruto);
    const vBarra = v.startsWith('/') ? v : `/${v}`;
    switch (tipo) {
      case 'EQUALS': return v === norm(alvo) || vBarra === alvoCaminho || v === alvoCaminho;
      case 'CONTAINS': return v.includes(norm(alvo)) || vBarra.includes(alvoCaminho);
      case 'STARTS_WITH': return v.startsWith(alvoCaminho) || vBarra.startsWith(alvoCaminho);
      case 'ENDS_WITH': return v.endsWith(norm(alvo)) || v.endsWith(alvoCaminho);
      case 'REGULAR_EXPRESSION': return Boolean(re && (re.test(bruto) || re.test(`/${bruto.replace(/^\//, '')}`)));
      default: return false;
    }
  });
}

/** Descreve a regra em português, para a tela de detalhe. */
export function descreverCondicao(c: { campo: string; comparacao: string; valor: string; negada: boolean }): string {
  const tipo = c.comparacao.replace('_CASE_INSENSITIVE', '');
  const verbo: Record<string, string> = {
    EQUALS: 'é igual a', CONTAINS: 'contém', STARTS_WITH: 'começa com', ENDS_WITH: 'termina com',
    REGULAR_EXPRESSION: 'corresponde à regex', GREATER_THAN: 'é maior que', LESS_THAN: 'é menor que',
  };
  return `${c.campo} ${c.negada ? 'não ' : ''}${verbo[tipo] || c.comparacao.toLowerCase()} ${c.valor}`;
}

/** Telas dos mapas que atendem às condições de uma regra de "Criar evento". */
export function telasDaRegra(regra: Ga4Regra, telas: TelaComValores[], indice: Map<string, OndeNoMapa[]>): OndeNoMapa[] {
  const testaveis = regra.condicoes.filter((c) => c.campo !== 'event_name');
  const detalhe = `regra no fluxo ${regra.fluxo}: ${regra.condicoes.map(descreverCondicao).join(' e ')}`;
  if (testaveis.length === 0) {
    // Só renomeia um evento: vale o mapa do evento de origem (exceto page_view/screen_view, genéricos demais)
    const origem = regra.condicoes.find((c) => c.campo === 'event_name' && c.comparacao.startsWith('EQUALS'))?.valor || '';
    if (!origem || ['page_view', 'screen_view'].includes(chaveEvento(origem))) return [];
    return (indice.get(chaveEvento(origem)) || []).map((o) => ({ ...o, via: 'regra' as const, detalhe }));
  }
  const out: OndeNoMapa[] = [];
  for (const t of telas) {
    const ok = testaveis.every((c) => {
      const campo = c.campo.toLowerCase();
      const valores = CAMPOS_TITULO.includes(campo) ? t.titulos : t.caminhos;
      if (!valores.length) return c.negada;
      const bate = condicaoBate(c.comparacao, c.valor, valores);
      return c.negada ? !bate : bate;
    });
    if (ok) out.push({ mapa: t.mapa, telaIndice: t.tela.screen_index, status: t.tela.status || null, via: 'regra', detalhe });
  }
  return out;
}

/** Mapas ligados a uma tag GA4 pelo evento do dataLayer que dispara o acionador dela. */
export function mapasPeloAcionador(tag: GtmTag, indice: Map<string, OndeNoMapa[]>): OndeNoMapa[] {
  const out: OndeNoMapa[] = [];
  for (const a of tag.acionadoresDetalhe || []) {
    const ev = a.eventoDataLayer;
    if (!ev?.valor) continue;
    const k = chaveEvento(ev.valor);
    const detalhe = `tag ${tag.nome}, acionador ${a.nome} (evento do dataLayer "${ev.valor}")`;
    if (ev.comparacao === 'equals') {
      for (const o of indice.get(k) || []) out.push({ ...o, via: 'gtm', detalhe });
    } else if (ev.comparacao === 'contains') {
      indice.forEach((lista, chave) => { if (chave.includes(k)) lista.forEach((o) => out.push({ ...o, via: 'gtm', detalhe })); });
    } else if (ev.comparacao === 'matchRegex') {
      let re: RegExp | null = null;
      try { re = new RegExp(ev.valor, 'i'); } catch { re = null; }
      if (re) indice.forEach((lista) => lista.forEach((o) => {
        const nomes = (o.mapa.screens || []).find((t) => t.screen_index === o.telaIndice)?.snippets?.map((s) => s.event_raw) || [];
        if (nomes.some((n) => re!.test(n))) out.push({ ...o, via: 'gtm', detalhe });
      }));
    }
  }
  return out;
}

export interface ContextoVinculo {
  artifacts: Artifact[];
  indice: Map<string, OndeNoMapa[]>;
  telas: TelaComValores[];
  regras: Ga4Regra[];
  tags: GtmTag[];
  manual: Record<string, VinculoManual[]>;
}

/**
 * Todos os mapas de um evento do GA4, na ordem de confiança:
 * de-para manual, regra de "Criar evento", Tag Manager e, por último, nome igual.
 */
export function vincularEventoGa4(evento: string, ctx: ContextoVinculo): OndeNoMapa[] {
  const out: OndeNoMapa[] = [];
  const vistos = new Set<string>();
  const add = (lista: OndeNoMapa[]) => lista.forEach((o) => {
    if (vistos.has(o.mapa.id)) return;
    vistos.add(o.mapa.id);
    out.push(o);
  });
  const porId = new Map(ctx.artifacts.map((a) => [String(a.id), a]));
  add((ctx.manual[evento] || []).flatMap((v) => {
    const mapa = porId.get(String(v.mapaId));
    if (!mapa) return [];
    const tela = v.tela !== null && v.tela !== undefined ? (mapa.screens || []).find((t) => t.screen_index === v.tela) : (mapa.screens || [])[0];
    return [{ mapa, telaIndice: tela?.screen_index ?? 0, status: tela?.status || null, via: 'manual' as const, detalhe: 'ligado à mão no OMNI' }];
  }));
  for (const r of ctx.regras.filter((r) => r.evento === evento)) add(telasDaRegra(r, ctx.telas, ctx.indice));
  for (const t of ctx.tags.filter((t) => t.ga4Evento && !t.eventoDinamico && chaveEvento(t.nomeEvento) === chaveEvento(evento))) add(mapasPeloAcionador(t, ctx.indice));
  add((ctx.indice.get(chaveEvento(evento)) || []).map((o) => ({ ...o, via: 'nome' as const, detalhe: 'o mesmo nome aparece no código de disparo' })));
  return out;
}
