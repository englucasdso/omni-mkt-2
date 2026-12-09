import React from 'react';
import { CONTRIBUIDORES } from '../content/contribuidores';

/** Contribuidores: quem construiu e mantém o OMNI. Página simples, aberta pelo rodapé. */
export const ContributorsView: React.FC = () => (
  <div className="pt-10 pb-20 max-w-[640px]">
    <p className="text-xs text-omni-muted">Sobre o OMNI</p>
    <h1 className="text-[28px] font-heading font-bold text-omni-ink mt-1.5">Contribuidores</h1>
    <p className="text-[14.5px] text-omni-ink-secondary mt-2 leading-relaxed">Quem construiu e mantém o OMNI, e quem ajudou a chegar até aqui.</p>
    <ul className="mt-7">
      {CONTRIBUIDORES.map((c) => (
        <li key={c.nome} className="flex items-baseline justify-between gap-6 py-3.5 border-b border-omni-line text-[14.5px]">
          <span className="font-semibold text-omni-ink">{c.nome}</span>
          <span className="text-omni-muted text-right">{c.papel}</span>
        </li>
      ))}
    </ul>
  </div>
);
