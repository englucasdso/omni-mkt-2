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
  mapas: number;
  telas: number;
  status: Record<OfficialStatus, number>;
  eventos: number;
  ctas: number;
  /** Mapas só em GA4 e mapas com mensuração reconhecida (GA4 + Universal Analytics + híbridos) */
  mapasGa4: number;
  mapasClassificados: number;
  mapasLegado: number;
}

export interface TotaisRelatorio extends GrupoRelatorio {
  grupos: GrupoRelatorio[];
  /** Subprodutos diferentes no recorte */
  subprodutos: number;
}

const vazio = (nome: string): GrupoRelatorio => ({
  nome, mapas: 0, telas: 0, status: { VALIDADO: 0, 'CORREÇÃO': 0, NOVO: 0, EXCLUIR: 0, DESCONTINUAR: 0 },
  eventos: 0, ctas: 0, mapasGa4: 0, mapasClassificados: 0, mapasLegado: 0,
});

function somar(alvo: GrupoRelatorio, art: Artifact) {
  alvo.mapas += 1;
  const classe = resolveMeasurementClass(art);
  if (classe === 'GA4') { alvo.mapasGa4 += 1; alvo.mapasClassificados += 1; }
  if (classe === 'GA3' || classe === 'HIBRIDO') { alvo.mapasLegado += 1; alvo.mapasClassificados += 1; }
  for (const tela of art.screens || []) {
    const st = normalizarStatus(tela.status);
    if (st) { alvo.status[st] += 1; alvo.telas += 1; }
    alvo.eventos += (tela.snippets || []).length;
  }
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
  for (const art of lista) {
    const k = chave(art);
    const g = grupos.get(k) || vazio(k);
    somar(g, art);
    somar(total, art);
    grupos.set(k, g);
    subs.add(`${nomeProduto(art)}/${nomeSub(art)}`);
  }
  for (const o of ctas) {
    total.ctas += 1;
    const k = por === 'produto' ? (o.produto || 'Sem produto') : (o.sub || 'Sem subproduto');
    const g = grupos.get(k);
    if (g) g.ctas += 1;
  }
  return { ...total, grupos: [...grupos.values()].sort((a, b) => b.mapas - a.mapas), subprodutos: subs.size };
}

/** % arredondado; 0 quando não há base */
export const parte = (n: number, de: number) => (de > 0 ? Math.round((n / de) * 100) : 0);
export const homologacaoDe = (g: GrupoRelatorio) => parte(g.status.VALIDADO, g.telas);
export const ga4De = (g: GrupoRelatorio) => parte(g.mapasGa4, g.mapasClassificados);

/** Média por dia dos últimos 7 dias de uma série diária */
export function mediaDiaria(serie: number[]): number {
  const ult = serie.slice(-7);
  return ult.length ? Math.round(ult.reduce((a, b) => a + b, 0) / ult.length) : 0;
}

/** Páginas do relatório; a principal sempre vai */
export type PaginaRelatorio = 'principal' | 'conversoes' | 'ctas' | 'ga4' | 'agir' | 'calor';
export const PAGINAS_RELATORIO: { id: PaginaRelatorio; titulo: string; texto: string; soVarios?: boolean }[] = [
  { id: 'principal', titulo: 'Principal', texto: 'Resumo, números da base e a tabela por produto (ou subproduto)' },
  { id: 'conversoes', titulo: 'Conversões', texto: 'Key events do GA4, média por dia e o que caiu' },
  { id: 'ctas', titulo: 'CTAs', texto: 'Por produto, os mais usados e os escritos de jeitos diferentes' },
  { id: 'ga4', titulo: 'GA4 e Tag Manager', texto: 'O que o mapa promete × o que chega, eventos e tags sem mapa' },
  { id: 'agir', titulo: 'Onde agir e saúde', texto: 'Ações, fila de revisão e quem precisa agir' },
  { id: 'calor', titulo: 'Mapa de calor', texto: 'Destaques e os status de cada produto lado a lado', soVarios: true },
];
