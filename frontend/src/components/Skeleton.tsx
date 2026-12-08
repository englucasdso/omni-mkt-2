import React from 'react';

/** Bloco cinza com brilho que ocupa o lugar do conteúdo enquanto ele carrega. */
export const Skeleton: React.FC<{ className?: string; style?: React.CSSProperties }> = ({ className = '', style }) => (
  <span aria-hidden="true" className={`omni-skeleton block rounded-md ${className}`} style={style} />
);

/** Lista de cards em esqueleto, no formato da tela de Cards. */
export const CardListSkeleton: React.FC<{ count?: number }> = ({ count = 5 }) => (
  <div role="status" aria-live="polite" className="space-y-3">
    <span className="sr-only">Carregando os artefatos…</span>
    <Skeleton className="h-6 w-48 mb-5" />
    {Array.from({ length: count }).map((_, i) => (
      <div key={i} className="bg-white border border-omni-line rounded-xl p-5 space-y-3">
        <Skeleton className="h-4" style={{ width: `${58 - (i % 3) * 8}%` }} />
        <Skeleton className="h-3 w-1/3" />
        <div className="flex gap-2 pt-1">
          <Skeleton className="h-5 w-14 rounded-full" />
          <Skeleton className="h-5 w-12 rounded-full" />
        </div>
      </div>
    ))}
  </div>
);
