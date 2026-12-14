/**
 * Classificação canônica do que está no ar (GA4 e Tag Manager) contra os mapas.
 * Usada pelas telas de Governança e pela Insights, para os números baterem nas duas.
 */
import type { Ga4Eventos, GtmTag } from '../../services/governanca';
import { chaveEvento, mapasPeloAcionador, vincularEventoGa4, type ContextoVinculo, type OndeNoMapa } from './cruzamento';

export type TipoSituacaoGov = 'ok' | 'alerta' | 'candidato' | 'neutro';

/* ---------------- Eventos recebidos (GA4) ---------------- */

export type AbaRecebido = 'fora' | 'queda' | 'sem_disparo';

export interface LinhaRecebida {
  nome: string;
  total: number;
  serie: number[];
  variacao: number | null;
  mapas: OndeNoMapa[];
  /** Tags do GTM que enviam o evento (ou que o evento do dataLayer aciona) */
  tags: GtmTag[];
  /** Evento padrão do GA4 (coletado sozinho): não precisa de mapa */
  padrao: boolean;
  recebido: boolean;
  /** Marcado como conversão (evento-chave) no GA4 */
  conversao: boolean;
  situacao: { tipo: TipoSituacaoGov; texto: string; aba: AbaRecebido | null };
}

/** Eventos que o próprio GA4 coleta (medição otimizada e automáticos): não precisam de mapa. */
export const EVENTOS_AUTOMATICOS = new Set([
  'page_view', 'session_start', 'first_visit', 'user_engagement', 'scroll', 'click', 'view_search_results',
  'file_download', 'form_start', 'form_submit', 'video_start', 'video_progress', 'video_complete',
  'first_open', 'screen_view', 'app_remove', 'os_update', 'app_update', 'app_clear_data', 'notification_receive',
  'notification_open', 'notification_dismiss', 'notification_foreground', 'error', 'app_exception',
].map(chaveEvento));

const soma = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/** Últimos 7 dias contra os 7 anteriores (em %), só com volume que permita comparar. */
export function variacaoSemanal(serie: number[]): number | null {
  const ult = soma(serie.slice(-7));
  const ant = soma(serie.slice(-14, -7));
  if (ant < 100) return null;
  return Math.round(((ult - ant) / ant) * 100);
}

/** Parou: tinha disparo no período e os últimos 3 dias estão zerados. */
export const parouDeChegar = (serie: number[]) => soma(serie) > 0 && soma(serie.slice(-3)) === 0;

/**
 * Tudo o que chegou no GA4, cruzado com os mapas, mais o que os mapas GA4 documentam e não chegou.
 * Ordem: quedas, fora do mapa, recebidos, sem disparo.
 */
export function classificarRecebidos(dados: Ga4Eventos, ctx: ContextoVinculo): LinhaRecebida[] {
  // Tags por nome do evento GA4 e pelo evento do dataLayer que as aciona (de-para)
  const porEvento = new Map<string, GtmTag[]>();
  const porDataLayer = new Map<string, GtmTag[]>();
  const junta = (m: Map<string, GtmTag[]>, k: string, t: GtmTag) => { const l = m.get(k) || []; if (!l.includes(t)) l.push(t); m.set(k, l); };
  for (const t of ctx.tags) {
    if (!t.ga4Evento) continue;
    if (!t.eventoDinamico && t.nomeEvento) junta(porEvento, chaveEvento(t.nomeEvento), t);
    for (const a of t.acionadoresDetalhe || []) if (a.eventoDataLayer?.valor) junta(porDataLayer, chaveEvento(a.eventoDataLayer.valor), t);
  }
  const recebidos = dados.eventos.filter((e) => e.total > 0);
  const nomesRecebidos = new Set(recebidos.map((e) => chaveEvento(e.nome)));
  const out: LinhaRecebida[] = recebidos.map((e) => {
    const mapas = vincularEventoGa4(e.nome, ctx);
    const variacao = variacaoSemanal(e.serie);
    const k = chaveEvento(e.nome);
    let situacao: LinhaRecebida['situacao'];
    if (parouDeChegar(e.serie)) situacao = { tipo: 'alerta', texto: 'Parou de chegar', aba: 'queda' };
    else if (variacao !== null && variacao <= -50) situacao = { tipo: 'alerta', texto: `Caiu ${Math.abs(variacao)}%`, aba: 'queda' };
    else if (mapas.length) situacao = { tipo: 'ok', texto: 'Documentado', aba: null };
    else if (EVENTOS_AUTOMATICOS.has(k)) situacao = { tipo: 'neutro', texto: 'Coletado pelo GA4', aba: null };
    else situacao = { tipo: 'candidato', texto: 'Fora do mapa', aba: 'fora' };
    return { nome: e.nome, total: e.total, serie: e.serie, variacao, mapas, tags: porEvento.get(k) || [], padrao: EVENTOS_AUTOMATICOS.has(k), recebido: true, conversao: Boolean(e.conversao), situacao };
  });

  // O que os mapas (GA4) documentam e não chegou com esse nome. Conta como chegando quando
  // uma tag GA4 acionada por esse evento do dataLayer envia um evento que chegou.
  const cobertos = eventosCobertos(nomesRecebidos, ctx.tags);
  // O mesmo evento do mapa entra no índice pelo nome cru e pelo normalizado: uma tela já
  // coberta por um deles não volta como "sem disparo" pelo outro.
  const telasCobertas = new Set<string>();
  ctx.indice.forEach((todos, k) => { if (cobertos.has(k)) todos.forEach((o) => telasCobertas.add(`${o.mapa.id}:${o.telaIndice}`)); });
  ctx.indice.forEach((todos, k) => {
    if (cobertos.has(k)) return;
    const lista = todos.filter((o) => (o.mapa.measurement_class === 'GA4' || o.mapa.measurement_class === 'HIBRIDO') && !telasCobertas.has(`${o.mapa.id}:${o.telaIndice}`));
    if (!lista.length) return;
    // Nome como está escrito no código do mapa
    const tela = (lista[0].mapa.screens || []).find((t) => t.screen_index === lista[0].telaIndice);
    const nome = (tela?.snippets || []).map((s) => s.event_raw).find((e) => e && chaveEvento(e) === k);
    out.push({
      nome: String(nome || k), total: 0, serie: new Array(dados.dias).fill(0), variacao: null, mapas: lista, tags: porDataLayer.get(k) || porEvento.get(k) || [], padrao: false, recebido: false, conversao: false,
      situacao: { tipo: 'neutro', texto: 'No mapa, sem disparo', aba: 'sem_disparo' },
    });
  });

  const peso = (l: LinhaRecebida) => (l.situacao.aba === 'queda' ? 0 : l.situacao.aba === 'fora' ? 1 : l.recebido ? 2 : 3);
  return out.sort((a, b) => peso(a) - peso(b) || b.total - a.total || a.nome.localeCompare(b.nome));
}

/** Nomes de evento (normalizados) que estão chegando: pelo nome ou pela tag que o evento do dataLayer aciona. */
export function eventosCobertos(nomesRecebidos: Set<string>, tags: GtmTag[]): Set<string> {
  const cobertos = new Set(nomesRecebidos);
  for (const t of tags) {
    if (!t.ga4Evento || t.pausada) continue;
    const chega = t.eventoDinamico || nomesRecebidos.has(chaveEvento(t.nomeEvento));
    if (!chega) continue;
    for (const a of t.acionadoresDetalhe || []) if (a.eventoDataLayer) cobertos.add(chaveEvento(a.eventoDataLayer.valor));
  }
  return cobertos;
}

/* ---------------- Tags (Tag Manager) ---------------- */

export interface ClasseTag {
  /** Acionada por evento do dataLayer (Custom Event): é a que precisa ter mapa */
  customEvent: boolean;
  /** Eventos do dataLayer dos acionadores (o de-para com o código do mapa) */
  eventosDataLayer: string[];
  mapas: OndeNoMapa[];
  situacao: { tipo: TipoSituacaoGov; texto: string };
}

/** Pelo acionador (evento do dataLayer que está no mapa) e, depois, pelo nome do evento. */
export function classificarTag(tag: GtmTag, indice: Map<string, OndeNoMapa[]>): ClasseTag {
  const eventosDataLayer = (tag.acionadoresDetalhe || []).map((a) => a.eventoDataLayer?.valor || '').filter(Boolean);
  const customEvent = tag.ga4Evento && eventosDataLayer.length > 0;
  const mapas: OndeNoMapa[] = [];
  if (tag.ga4Evento) {
    const vistos = new Set<string>();
    const porNome = tag.eventoDinamico ? [] : (indice.get(chaveEvento(tag.nomeEvento)) || []).map((o) => ({ ...o, via: 'nome' as const, detalhe: 'o mesmo nome aparece no código de disparo' }));
    for (const o of [...mapasPeloAcionador(tag, indice), ...porNome]) {
      if (vistos.has(o.mapa.id)) continue;
      vistos.add(o.mapa.id);
      mapas.push(o);
    }
  }
  let situacao: ClasseTag['situacao'];
  if (tag.acionadores.length === 0) situacao = { tipo: 'alerta', texto: 'Sem acionador' };
  else if (tag.pausada) situacao = { tipo: 'neutro', texto: 'Pausada' };
  else if (!tag.ga4Evento) situacao = { tipo: 'neutro', texto: 'Fora do escopo de mapas' };
  else if (mapas.length) situacao = { tipo: 'ok', texto: 'Documentada' };
  else if (customEvent) situacao = { tipo: 'alerta', texto: 'Custom Event sem mapa' };
  else if (tag.eventoDinamico) situacao = { tipo: 'neutro', texto: 'Nome de evento dinâmico' };
  else situacao = { tipo: 'neutro', texto: 'Gatilho padrão' };
  return { customEvent, eventosDataLayer, mapas, situacao };
}

/** Governança das tags ativas: Custom Event com mapa sobre o total de Custom Event (null sem nenhuma). */
export function resumoDasTags(tags: GtmTag[], indice: Map<string, OndeNoMapa[]>) {
  const ativas = tags.filter((t) => !t.pausada).map((t) => ({ tag: t, ...classificarTag(t, indice) }));
  const custom = ativas.filter((l) => l.customEvent);
  const comMapa = custom.filter((l) => l.mapas.length > 0).length;
  return {
    ativas: ativas.length,
    custom: custom.length,
    comMapa,
    semMapa: custom.filter((l) => l.mapas.length === 0).map((l) => l.tag),
    governada: custom.length ? Math.round((comMapa / custom.length) * 100) : null,
  };
}
