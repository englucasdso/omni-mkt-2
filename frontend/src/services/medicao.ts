/**
 * Tempos do OMNI (PR 69): cada etapa pesada é medida e aparece no console do navegador
 * como "[OMNI tempo] …" (nível "Verbose"/debug), e também no painel Performance do DevTools
 * (performance.measure). Serve para comparar antes e depois e achar gargalos na VDI.
 * `window.__omniTempos` guarda as últimas 200 medições.
 */
export interface Tempo { etapa: string; ms: number; em: number }

const tempos: Tempo[] = [];
if (typeof window !== 'undefined') (window as any).__omniTempos = tempos;

export function registrar(etapa: string, ms: number) {
  tempos.push({ etapa, ms: Math.round(ms), em: Date.now() });
  if (tempos.length > 200) tempos.shift();
  const aviso = ms > 200 ? ' (acima de 200 ms)' : '';
  console.debug(`[OMNI tempo] ${etapa}: ${Math.round(ms)} ms${aviso}`);
}

/** Mede uma conta feita na hora. */
export function medir<T>(etapa: string, fn: () => T): T {
  const t0 = performance.now();
  try {
    return fn();
  } finally {
    const t1 = performance.now();
    registrar(etapa, t1 - t0);
    try { performance.measure(`OMNI · ${etapa}`, { start: t0, end: t1 }); } catch { /* navegador antigo */ }
  }
}

/** Tempo para uma tela aparecer: chame ao pedir a troca e de novo quando ela pintar. */
let trocaEm: { tela: string; t0: number } | null = null;
export function inicioDaTela(tela: string) {
  trocaEm = { tela, t0: performance.now() };
}
export function telaPronta(tela: string) {
  if (!trocaEm || trocaEm.tela !== tela) return;
  const { t0 } = trocaEm;
  trocaEm = null;
  // Espera o navegador pintar
  requestAnimationFrame(() => setTimeout(() => registrar(`abrir a tela ${tela}`, performance.now() - t0), 0));
}
