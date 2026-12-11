import React from 'react';
import { CONTRIBUIDORES } from '../content/contribuidores';
import { PageHeader } from './PageHeader';

/** Contribuidores: quem construiu e mantém o OMNI. Página simples, aberta pelo rodapé. */
export const ContributorsView: React.FC = () => (
  <div className="pb-20 max-w-[640px]">
    <PageHeader title="Contribuidores" caminho={['Sobre o OMNI', 'Contribuidores']} subtitle="Quem construiu e mantém o OMNI, e quem ajudou a chegar até aqui." />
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
