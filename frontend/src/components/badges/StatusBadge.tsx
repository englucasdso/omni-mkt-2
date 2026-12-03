import React from 'react';
import { getStatusStyle } from '../../domain/status';

interface StatusBadgeProps {
  status?: string | null;
  className?: string;
}

/** Selo padrão do status de uma tela (Validado, Correção, Novo, Excluir, Descontinuar). */
export const StatusBadge: React.FC<StatusBadgeProps> = ({ status, className = '' }) => {
  const s = getStatusStyle(status);
  return (
    <span className={`inline-flex items-center px-2 py-0.5 text-[11px] font-semibold rounded-md border shrink-0 ${s.bg} ${s.text} ${s.border} ${className}`}>
      {s.label}
    </span>
  );
};

interface OsStatusProps {
  byOs?: { android?: string | null; ios?: string | null } | null;
  className?: string;
}

const OS_ORDER: { key: 'android' | 'ios'; label: string }[] = [
  { key: 'android', label: 'Android' },
  { key: 'ios', label: 'iOS' },
];

/** Status por sistema (padrão novo de mapa): um bloco por sistema, com o nome e o status. */
export const OsStatus: React.FC<OsStatusProps> = ({ byOs, className = '' }) => {
  if (!byOs) return null;
  const items = OS_ORDER.filter(({ key }) => byOs[key]);
  if (items.length === 0) return null;
  return (
    <span className={`inline-flex items-stretch rounded-md border border-gray-200 dark:border-slate-700 overflow-hidden shrink-0 ${className}`}>
      {items.map(({ key, label }, i) => {
        const s = getStatusStyle(byOs[key]);
        return (
          <span
            key={key}
            title={`${label}: ${s.label}`}
            className={`inline-flex items-center gap-1.5 px-2 py-0.5 text-[11px] ${i > 0 ? 'border-l border-gray-200 dark:border-slate-700' : ''}`}
          >
            <span className="font-medium text-gray-500 dark:text-slate-400">{label}</span>
            <span className={`font-semibold px-1.5 rounded ${s.bg} ${s.text}`}>{s.label}</span>
          </span>
        );
      })}
    </span>
  );
};
