import React from 'react';
import { PageHeader } from './PageHeader';

/** Bloco cinza com brilho que ocupa o lugar do conteúdo enquanto ele carrega. */
export const Skeleton: React.FC<{ className?: string; style?: React.CSSProperties }> = ({ className = '', style }) => (
  <span aria-hidden="true" className={`omni-skeleton block rounded-md ${className}`} style={style} />
);

/** Moldura branca igual aos painéis do OMNI, para o esqueleto ficar no mesmo lugar do conteúdo. */
const Panel: React.FC<{ className?: string; children?: React.ReactNode }> = ({ className = '', children }) => (
  <div className={`bg-white border border-omni-line rounded-xl ${className}`}>{children}</div>
);

const range = (n: number) => Array.from({ length: n }, (_, i) => i);

/** Lista de cards, no formato da tela de Cards (sem cabeçalho). */
export const CardListSkeleton: React.FC<{ count?: number }> = ({ count = 5 }) => (
  <div className="flex flex-col gap-3">
    {range(count).map((i) => (
      <Panel key={i} className="p-5 space-y-3">
        <Skeleton className="h-3 w-20" />
        <Skeleton className="h-4" style={{ width: `${42 - (i % 3) * 6}%` }} />
        <div className="flex gap-2 pt-1">
          <Skeleton className="h-5 w-12 rounded-full" />
          <Skeleton className="h-5 w-24 rounded-full" />
        </div>
        <Skeleton className="h-3 w-24" />
      </Panel>
    ))}
  </div>
);

/** Tabela do Inventário: cabeçalho fixo e linhas. */
const TableSkeleton: React.FC = () => (
  <Panel className="overflow-hidden">
    <div className="grid grid-cols-7 gap-4 px-4 py-3 border-b border-omni-line bg-omni-mist/60">
      {range(7).map((i) => <Skeleton key={i} className="h-3 w-16" />)}
    </div>
    {range(12).map((r) => (
      <div key={r} className="grid grid-cols-7 gap-4 px-4 py-3.5 border-b border-omni-line/60 last:border-0 items-center">
        <Skeleton className="h-3.5 w-full" />
        <Skeleton className="h-5 w-20 rounded-full" />
        <Skeleton className="h-5 w-24 rounded-full" />
        <Skeleton className="h-3.5 w-20" />
        <Skeleton className="h-3.5 w-8" />
        <Skeleton className="h-3.5 w-16" />
        <Skeleton className="h-3.5 w-28" />
      </div>
    ))}
  </Panel>
);

/** Insights: quatro números, dois painéis, a faixa de status e os alertas. */
const InsightsSkeleton: React.FC = () => (
  <div className="space-y-6">
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
      {range(4).map((i) => (
        <Panel key={i} className="p-4 space-y-3"><Skeleton className="h-3 w-16" /><Skeleton className="h-7 w-20" /><Skeleton className="h-3 w-32" /></Panel>
      ))}
    </div>
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {range(2).map((i) => (
        <Panel key={i} className="p-5 space-y-4"><Skeleton className="h-4 w-40" /><Skeleton className="h-3 w-full rounded-full" /><Skeleton className="h-3 w-2/3" /><Skeleton className="h-3 w-full rounded-full" /><Skeleton className="h-3 w-1/2" /></Panel>
      ))}
    </div>
    <Panel className="p-5 space-y-4">
      <Skeleton className="h-4 w-32" />
      <div className="grid grid-cols-5 gap-3">{range(5).map((i) => <Skeleton key={i} className="h-14 rounded-lg" />)}</div>
    </Panel>
    <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
      {range(5).map((i) => <Panel key={i} className="p-4 space-y-2"><Skeleton className="h-6 w-12" /><Skeleton className="h-3 w-24" /></Panel>)}
    </div>
  </div>
);

/** Lista à esquerda e detalhe à direita (Por produto e Por parâmetro). */
const ListDetailSkeleton: React.FC<{ rows: number; rowHeight: string; leftCols: string }> = ({ rows, rowHeight, leftCols }) => (
  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
    <div className={`${leftCols} flex flex-col gap-3`}>
      {range(rows).map((i) => (
        <Panel key={i} className={`p-4 space-y-2 ${rowHeight}`}><Skeleton className="h-3.5 w-28" /><Skeleton className="h-3 w-40" /></Panel>
      ))}
    </div>
    <Panel className="lg:col-span-7 p-6 space-y-5">
      <Skeleton className="h-3 w-24" />
      <Skeleton className="h-6 w-44" />
      <div className="grid grid-cols-3 gap-3">{range(3).map((i) => <Skeleton key={i} className="h-16 rounded-lg" />)}</div>
      <Skeleton className="h-3 w-full rounded-full" />
      {range(3).map((i) => <Skeleton key={i} className="h-12 w-full rounded-lg" />)}
    </Panel>
  </div>
);

/** Saúde dos mapas: três situações, dois painéis e a lista para revisar. */
const SaudeSkeleton: React.FC = () => (
  <div className="space-y-6">
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      {range(3).map((i) => <Panel key={i} className="p-4 space-y-3"><Skeleton className="h-3 w-20" /><Skeleton className="h-7 w-24" /><Skeleton className="h-3 w-full" /></Panel>)}
    </div>
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {range(2).map((i) => (
        <Panel key={i} className="p-5 space-y-3"><Skeleton className="h-4 w-36" />{range(4).map((r) => <Skeleton key={r} className="h-3 w-full" />)}</Panel>
      ))}
    </div>
    <Panel className="p-5 space-y-3"><Skeleton className="h-4 w-32" />{range(6).map((r) => <Skeleton key={r} className="h-3.5 w-full" />)}</Panel>
  </div>
);

/** Conexões: a área do desenho da árvore. */
const ConexoesSkeleton: React.FC = () => (
  <Panel className="h-[60vh] p-6 flex items-center justify-center">
    <div className="flex items-center gap-10">
      <Skeleton className="h-10 w-24 rounded-lg" />
      <div className="flex flex-col gap-4">{range(4).map((i) => <Skeleton key={i} className="h-8 w-28 rounded-lg" />)}</div>
    </div>
  </Panel>
);

export type ViewSkeletonKind = 'cards' | 'inventario' | 'insights' | 'produto' | 'parametro' | 'saude' | 'conexoes';

const HEADERS: Record<ViewSkeletonKind, { title: string; subtitle: string }> = {
  cards: { title: 'Artefatos', subtitle: 'Todos os artefatos sincronizados. Use Nova busca para encontrar por nome, parâmetro ou pergunta.' },
  inventario: { title: 'Inventário', subtitle: 'A base completa em formato de tabela, com classificação, produto, responsável e data de atualização.' },
  insights: { title: 'Insights', subtitle: 'Tamanho do inventário, homologação, o que ainda é Universal Analytics e onde agir primeiro. Clique em um número para abrir os artefatos.' },
  produto: { title: 'Por produto', subtitle: 'Maturidade da mensuração de cada produto e subproduto: telas, homologação e padrão GA4.' },
  parametro: { title: 'Por parâmetro', subtitle: 'Onde cada parâmetro aparece, com quais valores e em quantos mapas.' },
  saude: { title: 'Saúde dos mapas', subtitle: 'Mapas que pararam no meio do caminho: sem atualização há muito tempo e com telas que ainda não foram validadas.' },
  conexoes: { title: 'Conexões', subtitle: 'A árvore do Confluence como ela é: produtos, subprodutos e os mapas dentro de cada um. Clique no número de um nó para abrir os filhos.' },
};

/**
 * Esqueleto de cada tela, no formato e na posição do conteúdo real.
 * O título e o texto da tela aparecem na hora; só a área dos dados fica carregando.
 * Usado quando os dados da tela ainda não chegaram (a abertura do OMNI usa a tela de espera).
 */
export const ViewSkeleton: React.FC<{ kind: ViewSkeletonKind; showHeader?: boolean }> = ({ kind, showHeader = true }) => {
  const h = HEADERS[kind];
  return (
    <div role="status" aria-live="polite" className="pb-20">
      <span className="sr-only">Carregando {h.title.toLowerCase()}…</span>
      {showHeader && kind !== 'saude' && <PageHeader title={h.title} subtitle={h.subtitle} />}
      {showHeader && kind === 'saude' && (
        <div className="max-w-3xl mb-6">
          <h2 className="text-xl font-heading font-bold text-omni-ink">{h.title}</h2>
          <p className="text-sm text-omni-ink-secondary mt-1 leading-relaxed">{h.subtitle}</p>
        </div>
      )}
      {kind === 'cards' && <CardListSkeleton />}
      {kind === 'inventario' && <TableSkeleton />}
      {kind === 'insights' && <InsightsSkeleton />}
      {kind === 'produto' && <ListDetailSkeleton rows={4} rowHeight="min-h-[120px]" leftCols="lg:col-span-5" />}
      {kind === 'parametro' && <ListDetailSkeleton rows={8} rowHeight="" leftCols="lg:col-span-5" />}
      {kind === 'saude' && <SaudeSkeleton />}
      {kind === 'conexoes' && <ConexoesSkeleton />}
    </div>
  );
};
