import React from 'react';
import { getStatusStyle, rotuloContagemStatus, STATUS_CONTAGEM_ORDEM } from '../../utils/statusUtils';

/**
 * Contagem de telas por status, escrita por extenso: "3 validadas · 1 em correção · 2 novas".
 * A cor é só apoio (bolinha); o texto sempre diz o status.
 */
export const StatusCounts: React.FC<{
  status: Record<string, number>;
  className?: string;
  size?: 'sm' | 'xs';
}> = ({ status, className = '', size = 'xs' }) => {
  const partes = STATUS_CONTAGEM_ORDEM.filter((k) => status[k]);
  if (!partes.length) return null;
  return (
    <span className={`inline-flex flex-wrap items-center gap-x-2.5 gap-y-0.5 ${size === 'sm' ? 'text-[12px]' : 'text-[11px]'} ${className}`}>
      {partes.map((k) => {
        const cor = k === 'SEM STATUS' ? '#94A3B8' : getStatusStyle(k).hex;
        return (
          <span key={k} className="inline-flex items-center gap-1 whitespace-nowrap text-omni-ink-secondary tabular-nums">
            <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: cor }} />
            {rotuloContagemStatus(k, status[k])}
          </span>
        );
      })}
    </span>
  );
};
