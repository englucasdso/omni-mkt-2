/**
 * PR 84: quais propriedades do GA4 valem para um mapa, pelo produto e subproduto dele.
 * Ordem: apontamento do subproduto › do produto › padrão do time ([APP BETA]) › cabeçalho do mapa.
 * A conferência olha em todas as propriedades e fica com a que acha a tela.
 */
export type Ambiente = 'producao' | 'homologacao';
export interface PropriedadeApontada { id: string; ambiente: Ambiente }
export interface ApontamentoProduto { propriedades: PropriedadeApontada[]; subprodutos: Record<string, PropriedadeApontada[]> }
export interface Apontamentos {
  produtos: Record<string, ApontamentoProduto>;
  /** Padrão do time, por nome normalizado do produto */
  padrao?: Record<string, PropriedadeApontada[]>;
  atualizadoEm?: string;
  atualizadoPor?: string;
}
export type OrigemPropriedade = 'subproduto' | 'produto' | 'padrao' | 'cabecalho';
export interface Candidata extends PropriedadeApontada { origem: OrigemPropriedade }

export const ROTULO_AMBIENTE: Record<Ambiente, string> = { producao: 'produção', homologacao: 'homologação' };

/** Chave de comparação do nome (sem acento, colchete, caixa e espaço sobrando) */
export const chaveNome = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[[\]()]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();

/** As propriedades apontadas para o produto/subproduto (sem o cabeçalho). */
export function propriedadesDoProduto(apont: Apontamentos | null, produto: string, subproduto: string): { origem: OrigemPropriedade | null; lista: PropriedadeApontada[] } {
  const porChave = new Map(Object.entries(apont?.produtos || {}).map(([n, v]) => [chaveNome(n), v]));
  const p = porChave.get(chaveNome(produto));
  if (p) {
    const subs = new Map(Object.entries(p.subprodutos || {}).map(([n, v]) => [chaveNome(n), v]));
    const s = subs.get(chaveNome(subproduto));
    if (s?.length) return { origem: 'subproduto', lista: s };
    if (p.propriedades?.length) return { origem: 'produto', lista: p.propriedades };
  }
  const padrao = apont?.padrao?.[chaveNome(produto)];
  if (padrao?.length) return { origem: 'padrao', lista: padrao };
  return { origem: null, lista: [] };
}

/** Candidatas na ordem de preferência: apontadas, depois a do cabeçalho (sem repetir). */
export function candidatasDoMapa(apont: Apontamentos | null, produto: string, subproduto: string, doCabecalho: string | null): Candidata[] {
  const { origem, lista } = propriedadesDoProduto(apont, produto, subproduto);
  const out: Candidata[] = lista.map((x) => ({ ...x, origem: origem! }));
  if (doCabecalho && !out.some((x) => x.id === doCabecalho)) out.push({ id: doCabecalho, ambiente: 'producao', origem: 'cabecalho' });
  return out.slice(0, 6);
}
