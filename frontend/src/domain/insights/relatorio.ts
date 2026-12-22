/**
 * Números do relatório de mensuração (PR 80), calculados uma vez a partir dos mapas.
 * Agrupa por produto (todos ou alguns produtos) ou por subproduto (um produto só).
 * Os mesmos critérios do Painel: telas pelo status oficial, GA4 pela classe de mensuração,
 * eventos = códigos de disparo documentados, CTAs = ocorrências do element_name.
 */
import type { Artifact } from '../../types';
import { isMap } from '../artifacts/artifactSelectors';
import { resolveMeasurementClass } from '../measurement/measurementResolver';
import { normalizarStatus, type OfficialStatus } from '../../utils/statusUtils';
import type { OcorrenciaValor } from '../parametros/valores';

export const STATUS_RELATORIO: OfficialStatus[] = ['VALIDADO', 'CORREÇÃO', 'NOVO', 'EXCLUIR', 'DESCONTINUAR'];

export interface GrupoRelatorio {
  nome: string;
  /** Subprodutos do produto (quando o relatório agrupa por produto) */
  subgrupos?: GrupoRelatorio[];
  mapas: number;
  telas: number;
  status: Record<OfficialStatus, number>;
  eventos: number;
  ctas: number;
  /** Mapas só em GA4 e mapas com mensuração reconhecida (GA4 + Universal Analytics + híbridos) */
  mapasGa4: number;
  mapasClassificados: number;
  mapasLegado: number;
  /** PR 85: eventos (disparos documentados) por status da tela em que estão */
  eventosStatus: Record<OfficialStatus, number>;
  /** PR 85: mapas com todos os eventos validados (100% homologados) */
  mapasHomologados: number;
}

export interface TotaisRelatorio extends GrupoRelatorio {
  grupos: GrupoRelatorio[];
  /** Subprodutos diferentes no recorte */
  subprodutos: number;
}

const vazio = (nome: string): GrupoRelatorio => ({
  nome, mapas: 0, telas: 0, status: { VALIDADO: 0, 'CORREÇÃO': 0, NOVO: 0, EXCLUIR: 0, DESCONTINUAR: 0 },
  eventos: 0, ctas: 0, mapasGa4: 0, mapasClassificados: 0, mapasLegado: 0,
  eventosStatus: { VALIDADO: 0, 'CORREÇÃO': 0, NOVO: 0, EXCLUIR: 0, DESCONTINUAR: 0 }, mapasHomologados: 0,
});

function somar(alvo: GrupoRelatorio, art: Artifact) {
  alvo.mapas += 1;
  const classe = resolveMeasurementClass(art);
  if (classe === 'GA4') { alvo.mapasGa4 += 1; alvo.mapasClassificados += 1; }
  if (classe === 'GA3' || classe === 'HIBRIDO') { alvo.mapasLegado += 1; alvo.mapasClassificados += 1; }
  let telasDoMapa = 0, validadas = 0;
  for (const tela of art.screens || []) {
    const st = normalizarStatus(tela.status);
    const n = (tela.snippets || []).length;
    if (st) { alvo.status[st] += 1; alvo.telas += 1; alvo.eventosStatus[st] += n; telasDoMapa += 1; if (st === 'VALIDADO') validadas += 1; }
    alvo.eventos += n;
  }
  if (telasDoMapa > 0 && validadas === telasDoMapa) alvo.mapasHomologados += 1;
}

const nomeProduto = (a: Artifact) => String(a.produto || '').trim() || 'Sem produto';
const nomeSub = (a: Artifact) => String(a.subproduto || '').trim() || 'Sem subproduto';

/**
 * @param mapas os mapas do recorte (já filtrados pelos produtos escolhidos)
 * @param por produto (vários produtos) ou subproduto (um produto)
 * @param ctas ocorrências de CTA do levantamento (do mesmo recorte); sem element_name, CTAs ficam 0
 */
export function totaisDoRelatorio(mapas: Artifact[], por: 'produto' | 'subproduto', ctas: OcorrenciaValor[] = []): TotaisRelatorio {
  const lista = mapas.filter((a) => isMap(a) && a.artifact_type === 'MAPA');
  const total = vazio('Total');
  const grupos = new Map<string, GrupoRelatorio>();
  const subs = new Set<string>();
  const chave = por === 'produto' ? nomeProduto : nomeSub;
  // Por produto, cada produto guarda também os seus subprodutos (o relatório mostra os dois níveis)
  const subsDe = new Map<string, Map<string, GrupoRelatorio>>();
  for (const art of lista) {
    const k = chave(art);
    const g = grupos.get(k) || vazio(k);
    somar(g, art);
    somar(total, art);
    grupos.set(k, g);
    subs.add(`${nomeProduto(art)}/${nomeSub(art)}`);
    if (por === 'produto') {
      const m = subsDe.get(k) || new Map<string, GrupoRelatorio>();
      const sg = m.get(nomeSub(art)) || vazio(nomeSub(art));
      somar(sg, art);
      m.set(nomeSub(art), sg);
      subsDe.set(k, m);
    }
  }
  for (const o of ctas) {
    total.ctas += 1;
    const k = por === 'produto' ? (o.produto || 'Sem produto') : (o.sub || 'Sem subproduto');
    const g = grupos.get(k);
    if (g) g.ctas += 1;
    const sg = por === 'produto' ? subsDe.get(k)?.get(o.sub || 'Sem subproduto') : undefined;
    if (sg) sg.ctas += 1;
  }
  for (const [k, m] of subsDe) {
    const g = grupos.get(k);
    if (g) g.subgrupos = [...m.values()].sort((a, b) => b.mapas - a.mapas);
  }
  return { ...total, grupos: [...grupos.values()].sort((a, b) => b.mapas - a.mapas), subprodutos: subs.size };
}

/** % arredondado; 0 quando não há base */
export const parte = (n: number, de: number) => (de > 0 ? Math.round((n / de) * 100) : 0);
export const homologacaoDe = (g: GrupoRelatorio) => parte(g.status.VALIDADO, g.telas);
/** PR 85: total de eventos com status (base das % por status) */
export const eventosComStatus = (g: GrupoRelatorio) => Object.values(g.eventosStatus).reduce((a, b) => a + b, 0);
/** PR 85: % dos eventos com status Validado */
export const validadosDe = (g: GrupoRelatorio) => parte(g.eventosStatus.VALIDADO, eventosComStatus(g));
export const ga4De = (g: GrupoRelatorio) => parte(g.mapasGa4, g.mapasClassificados);

/** Média por dia dos últimos 7 dias de uma série diária */
export function mediaDiaria(serie: number[]): number {
  const ult = serie.slice(-7);
  return ult.length ? Math.round(ult.reduce((a, b) => a + b, 0) / ult.length) : 0;
}

/**
 * Eventos que o GA4 já traz prontos (coletados sozinhos ou recomendados pelo Google, como
 * view_promotion, purchase, view_item). O relatório mostra só os eventos personalizados do banco.
 */
const EVENTOS_DO_GA4 = new Set([
  'page_view', 'session_start', 'first_visit', 'first_open', 'user_engagement', 'scroll', 'click', 'screen_view',
  'view_search_results', 'file_download', 'form_start', 'form_submit', 'video_start', 'video_progress', 'video_complete',
  'app_remove', 'os_update', 'app_update', 'app_clear_data', 'app_exception', 'error', 'notification_receive',
  'notification_open', 'notification_dismiss', 'notification_foreground', 'in_app_purchase', 'app_store_subscription_convert',
  'add_payment_info', 'add_shipping_info', 'add_to_cart', 'add_to_wishlist', 'begin_checkout', 'purchase', 'refund',
  'remove_from_cart', 'select_item', 'select_promotion', 'view_cart', 'view_item', 'view_item_list', 'view_promotion',
  'generate_lead', 'qualify_lead', 'disqualify_lead', 'working_lead', 'close_convert_lead', 'close_unconvert_lead',
  'login', 'sign_up', 'search', 'share', 'select_content', 'tutorial_begin', 'tutorial_complete', 'join_group',
  'earn_virtual_currency', 'spend_virtual_currency', 'level_start', 'level_end', 'level_up', 'post_score', 'unlock_achievement',
  'ad_impression', 'ad_click', 'ad_exposure', 'ad_query', 'ad_reward', 'dynamic_link_first_open', 'dynamic_link_app_open',
]);
export const ehEventoDoGa4 = (nome: string) => EVENTOS_DO_GA4.has(String(nome || '').trim().toLowerCase());

/** Páginas do relatório; a principal sempre vai */
export type PaginaRelatorio = 'principal' | 'conversoes' | 'ctas' | 'ga4' | 'agir' | 'calor';
export const PAGINAS_RELATORIO: { id: PaginaRelatorio; titulo: string; texto: string; soVarios?: boolean }[] = [
  { id: 'principal', titulo: 'Principal', texto: 'Resumo, números da base e a tabela por produto (ou subproduto)' },
  { id: 'calor', titulo: 'Mapa de calor', texto: 'Destaques e os status de cada produto lado a lado', soVarios: true },
  { id: 'conversoes', titulo: 'Conversões', texto: 'Key events do GA4, média por dia e o que caiu' },
  { id: 'ctas', titulo: 'CTAs', texto: 'Por produto, os mais usados e os escritos de jeitos diferentes' },
  { id: 'ga4', titulo: 'GA4 e Tag Manager', texto: 'O que o mapa promete × o que chega, eventos e tags sem mapa' },
  { id: 'agir', titulo: 'Onde agir e saúde', texto: 'Ações, fila de revisão e quem precisa agir' },
];
