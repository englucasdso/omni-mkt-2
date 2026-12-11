import React, { useMemo, useState } from 'react';
import { ChevronsUpDown, ChevronUp, ChevronDown } from 'lucide-react';

/**
 * Ordenação por coluna, igual em todas as tabelas do OMNI:
 * 1º clique ordena A→Z (ou menor→maior), 2º inverte, 3º volta à ordem original.
 */
export type Direcao = 'asc' | 'desc';
export type ValorOrdem = string | number | null | undefined | Date;

const comparar = (a: ValorOrdem, b: ValorOrdem): number => {
  const vazio = (v: ValorOrdem) => v === null || v === undefined || v === '' || (typeof v === 'number' && Number.isNaN(v));
  if (vazio(a) && vazio(b)) return 0;
  if (vazio(a)) return 1; // vazios sempre no fim
  if (vazio(b)) return -1;
  if (a instanceof Date || b instanceof Date) return new Date(a as Date).getTime() - new Date(b as Date).getTime();
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b), 'pt-BR', { sensitivity: 'base', numeric: true });
};

export function useOrdenacao<T, C extends string>(lista: T[], valores: Record<C, (item: T) => ValorOrdem>) {
  const [coluna, setColuna] = useState<C | null>(null);
  const [direcao, setDirecao] = useState<Direcao>('asc');

  const ordenada = useMemo(() => {
    if (!coluna) return lista;
    const get = valores[coluna];
    // Estável: empate mantém a ordem original
    return lista
      .map((item, i) => ({ item, i }))
      .sort((x, y) => {
        const va = get(x.item);
        const vb = get(y.item);
        const vazioA = va === null || va === undefined || va === '';
        const vazioB = vb === null || vb === undefined || vb === '';
        if (vazioA !== vazioB) return vazioA ? 1 : -1;
        const r = comparar(va, vb);
        return (direcao === 'asc' ? r : -r) || x.i - y.i;
      })
      .map((x) => x.item);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lista, coluna, direcao]);

  const alternar = (c: C) => {
    if (coluna !== c) { setColuna(c); setDirecao('asc'); return; }
    if (direcao === 'asc') { setDirecao('desc'); return; }
    setColuna(null); setDirecao('asc');
  };

  return { ordenada, coluna, direcao, alternar };
}

/** Título de coluna clicável, com a seta de ordenação */
export const TituloOrdenavel: React.FC<{
  rotulo: React.ReactNode;
  ativo: boolean;
  direcao: Direcao;
  onClick: () => void;
  direita?: boolean;
  className?: string;
}> = ({ rotulo, ativo, direcao, onClick, direita, className = '' }) => (
  <th className={className} aria-sort={ativo ? (direcao === 'asc' ? 'ascending' : 'descending') : 'none'}>
    <button type="button" onClick={onClick} title="Ordenar por esta coluna"
      className={`inline-flex items-center gap-1 cursor-pointer select-none hover:text-omni-ink ${direita ? 'flex-row-reverse' : ''} ${ativo ? 'text-[#A3122E] font-bold' : ''}`}>
      <span>{rotulo}</span>
      {ativo ? (direcao === 'asc' ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />)
        : <ChevronsUpDown className="w-3 h-3 opacity-40" />}
    </button>
  </th>
);

/** Atalho: liga o título ao estado do useOrdenacao */
export function tituloDe<C extends string>(o: { coluna: C | null; direcao: Direcao; alternar: (c: C) => void }) {
  return (c: C, rotulo: React.ReactNode, props: { direita?: boolean; className?: string } = {}) => (
    <TituloOrdenavel key={c} rotulo={rotulo} ativo={o.coluna === c} direcao={o.direcao} onClick={() => o.alternar(c)} {...props} />
  );
}
