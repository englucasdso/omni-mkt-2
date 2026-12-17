import { useEffect, useRef, useState } from 'react';

/**
 * Lista longa desenhada aos poucos (PR 69): começa com `passo` linhas e acrescenta mais
 * quando a pessoa rola perto do fim. Uma tabela com mil linhas prendia o navegador ao abrir;
 * assim ela abre com as primeiras e o resto entra conforme a rolagem.
 * `reiniciar` volta ao começo (ex.: mudou o filtro ou a ordem).
 */
export function useProgressivo(total: number, passo = 60, reiniciar?: unknown) {
  const [limite, setLimite] = useState(passo);
  const sentinela = useRef<HTMLElement | null>(null);
  useEffect(() => { setLimite(passo); }, [reiniciar, passo]);
  useEffect(() => {
    const el = sentinela.current;
    if (!el || limite >= total || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver((entradas) => {
      if (entradas.some((e) => e.isIntersecting)) setLimite((l) => Math.min(total, l + passo));
    }, { rootMargin: '600px' });
    obs.observe(el);
    return () => obs.disconnect();
  }, [limite, total, passo]);
  return { limite: Math.min(limite, total), resta: Math.max(0, total - limite), sentinela };
}
