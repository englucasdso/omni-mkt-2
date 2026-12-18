/**
 * Valores de um parâmetro nos códigos de disparo (Parâmetros › Por valor).
 * A chave element_name é tratada como "CTAs". Mesma regra na tela e no relatório.
 */
import type { Artifact } from '../../types';
import { isMap } from '../artifacts';
import { findValueIssuesByParameter, type ValueIssue } from '../quality/valueQuality';

export type SituacaoValor = 'padrao' | 'parecido' | 'fora' | 'dinamico';

export const ROTULO_SITUACAO_VALOR: Record<SituacaoValor, string> = {
  padrao: 'Padrão',
  parecido: 'Parecido',
  fora: 'Fora do padrão',
  dinamico: 'Dinâmico',
};

export const ehCta = (chave: string) => /(^|\.)element_name$/i.test(chave);
export const SEM_PRODUTO = 'Sem produto';
export const SEM_SUBPRODUTO = 'Sem subproduto';

export interface OcorrenciaValor {
  valor: string;
  tipo: string;
  mapa: Artifact;
  /** "mapaId:indiceDaTela" */
  tela: string;
  telaIndice: number;
  /** Seção (etapa) do mapa em que a tela aparece, quando o mapa tem */
  secao?: string;
  produto: string;
  sub: string;
  /** Evento que vai junto no mesmo disparo */
  junto: string;
}

/** Uma tela onde o valor aparece, para abrir o mapa direto nela. */
export interface TelaDoValor {
  indice: number;
  secao?: string;
}

export interface LinhaValor {
  valor: string;
  mapas: Artifact[];
  /** Telas de cada mapa onde o valor aparece, na ordem do mapa (chave: id do mapa) */
  telasPorMapa: Map<string, TelaDoValor[]>;
  telas: number;
  eventoJunto: string;
  situacao: SituacaoValor;
  parecidoCom?: string;
}

/** Chaves usadas nos códigos de disparo, da mais usada para a menos. */
export function chavesDosMapas(mapas: Artifact[]): string[] {
  const c = new Map<string, number>();
  for (const m of mapas) for (const t of m.screens || []) for (const s of t.snippets || []) for (const p of s.parameters || []) {
    const k = p.path || p.name;
    if (k) c.set(k, (c.get(k) || 0) + 1);
  }
  return [...c.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
}

/** Evento que acompanha: o action do ga_event para CTAs; nos outros, o nome do evento. */
export const chaveQueVaiJunto = (chave: string) => (chave.startsWith('ga_event.') && chave !== 'ga_event.action' ? 'ga_event.action' : 'event');

export function ocorrenciasDaChave(mapas: Artifact[], chave: string): OcorrenciaValor[] {
  const chaveJunto = chaveQueVaiJunto(chave);
  const out: OcorrenciaValor[] = [];
  for (const m of mapas) for (const t of m.screens || []) for (const s of t.snippets || []) {
    const ps = s.parameters || [];
    const junto = ps.find((p) => (p.path || p.name) === chaveJunto)?.normalized_value || '';
    for (const p of ps) {
      if ((p.path || p.name) !== chave) continue;
      const v = String(p.normalized_value ?? p.raw_value ?? '').trim();
      if (!v) continue;
      out.push({ valor: v, tipo: p.value_type, mapa: m, tela: `${m.id}:${t.screen_index}`, telaIndice: t.screen_index, secao: t.section || undefined, produto: m.produto || SEM_PRODUTO, sub: m.subproduto || SEM_SUBPRODUTO, junto });
    }
  }
  return out;
}

/** Mesmo valor escrito diferente: a mesma regra da aba Por chave (erro de digitação e grafia). */
export const parecidosDaChave = (mapas: Artifact[], chave: string): Map<string, ValueIssue> =>
  findValueIssuesByParameter(mapas).get(chave) || new Map();

export function situacaoDoValor(valor: string, tipo: string, parecidos: Map<string, ValueIssue>): { s: SituacaoValor; com?: string } {
  if (tipo === 'PLACEHOLDER' || /^\{\{.*\}\}$/.test(valor)) return { s: 'dinamico' };
  const issue = parecidos.get(valor);
  if (issue) return { s: 'parecido', com: issue.suggestion };
  if (/[A-Z\s]|[^\x00-\x7F]/.test(valor)) return { s: 'fora' };
  return { s: 'padrao' };
}

/** Agrupa as ocorrências por valor, do que aparece em mais mapas para o que aparece em menos. */
export function linhasPorValor(lista: OcorrenciaValor[], parecidos: Map<string, ValueIssue>): LinhaValor[] {
  const por = new Map<string, { mapas: Map<string, Artifact>; telas: Set<string>; telasPorMapa: Map<string, TelaDoValor[]>; juntos: Map<string, number>; tipo: string }>();
  for (const o of lista) {
    const e = por.get(o.valor) || { mapas: new Map(), telas: new Set(), telasPorMapa: new Map(), juntos: new Map(), tipo: o.tipo };
    e.mapas.set(o.mapa.id, o.mapa);
    if (!e.telas.has(o.tela)) {
      const doMapa = e.telasPorMapa.get(o.mapa.id) || [];
      doMapa.push({ indice: o.telaIndice, secao: o.secao });
      e.telasPorMapa.set(o.mapa.id, doMapa);
    }
    e.telas.add(o.tela);
    if (o.junto) e.juntos.set(o.junto, (e.juntos.get(o.junto) || 0) + 1);
    por.set(o.valor, e);
  }
  return [...por.entries()].map(([valor, e]) => {
    const sit = situacaoDoValor(valor, e.tipo, parecidos);
    return {
      valor, mapas: [...e.mapas.values()], telas: e.telas.size,
      telasPorMapa: new Map([...e.telasPorMapa.entries()].map(([id, ts]) => [id, ts.sort((a, b) => a.indice - b.indice)])),
      eventoJunto: [...e.juntos.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || '',
      situacao: sit.s, parecidoCom: sit.com,
    };
  }).sort((a, b) => b.mapas.length - a.mapas.length);
}

export interface LevantamentoCtas {
  chave: string;
  distintos: number;
  telasComCta: number;
  linhas: LinhaValor[];
  porProduto: { nome: string; distintos: number; maisUsado: string; telas: number; pctPadrao: number }[];
  /** Grafias diferentes do padrão, com o valor mais usado para cada uma */
  paraPadronizar: { valor: string; sugestao: string; telas: number; diferenca: string }[];
  ocorrencias: OcorrenciaValor[];
}

/** Por que um valor parece o mesmo que outro, em poucas palavras. */
function diferencaEntre(a: string, b: string): string {
  if (a.toLowerCase() === b.toLowerCase()) return 'maiúscula';
  const tira = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');
  if (tira(a).toLowerCase() === tira(b).toLowerCase()) return 'acento';
  const sep = (s: string) => tira(s).toLowerCase().replace(/[\s_\-./:]+/g, '');
  if (sep(a) === sep(b)) return 'separador diferente';
  return 'letras trocadas';
}

/** Levantamento dos CTAs (element_name) dos mapas, opcionalmente de um produto. */
export function levantamentoDeCtas(artifacts: Artifact[], produto = ''): LevantamentoCtas | null {
  const mapas = artifacts.filter((a) => isMap(a));
  const chave = chavesDosMapas(mapas).find(ehCta);
  if (!chave) return null;
  const parecidos = parecidosDaChave(mapas, chave);
  const todas = ocorrenciasDaChave(mapas, chave);
  const ocorrencias = produto ? todas.filter((o) => o.produto === produto) : todas;
  const linhas = linhasPorValor(ocorrencias, parecidos).sort((a, b) => b.telas - a.telas || b.mapas.length - a.mapas.length);
  const grupos = new Map<string, OcorrenciaValor[]>();
  for (const o of ocorrencias) grupos.set(o.produto, [...(grupos.get(o.produto) || []), o]);
  const porProduto = [...grupos.entries()].map(([nome, lista]) => {
    const ls = linhasPorValor(lista, parecidos).sort((a, b) => b.telas - a.telas);
    const ok = ls.filter((l) => l.situacao === 'padrao' || l.situacao === 'dinamico').length;
    return { nome, distintos: ls.length, maisUsado: ls[0]?.valor || '', telas: new Set(lista.map((o) => o.tela)).size, pctPadrao: ls.length ? Math.round((ok / ls.length) * 100) : 0 };
  }).sort((a, b) => b.telas - a.telas);
  const paraPadronizar = linhas
    .filter((l) => l.situacao === 'parecido' && l.parecidoCom)
    .map((l) => ({ valor: l.valor, sugestao: l.parecidoCom!, telas: l.telas, diferenca: diferencaEntre(l.valor, l.parecidoCom!) }))
    .sort((a, b) => b.telas - a.telas);
  return { chave, distintos: linhas.length, telasComCta: new Set(ocorrencias.map((o) => o.tela)).size, linhas, porProduto, paraPadronizar, ocorrencias };
}
