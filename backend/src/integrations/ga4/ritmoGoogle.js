/**
 * Ritmo das chamadas ao Google (GA4 Admin, GA4 Data, Tag Manager).
 *
 * O Google limita quantas leituras cada usuário faz por minuto (ex.: o Tag Manager
 * aceita ~15 por minuto). Antes, a sincronização disparava tudo junto e, ao passar do
 * limite, a leitura falhava ("Quota exceeded … queries per minute per user").
 * Agora:
 * - cada API tem um intervalo mínimo entre chamadas (fila por API, fatiada no tempo);
 * - se mesmo assim o Google disser que passou do limite (429, RESOURCE_EXHAUSTED,
 *   rateLimitExceeded), o OMNI espera e tenta de novo, sem contar como falha;
 * - os intervalos podem ser ajustados por variável de ambiente.
 */

const num = (v, padrao) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : padrao;
};

/** Intervalo mínimo entre duas chamadas à mesma API, em ms. */
export function intervaloDe(host, env = process.env) {
  if (/tagmanager\.googleapis\.com/.test(host)) return num(env.OMNI_GTM_INTERVALO_MS, 4200); // ~14 por minuto
  if (/analyticsdata\.googleapis\.com/.test(host)) return num(env.OMNI_GA4_DATA_INTERVALO_MS, 1100); // ~55 por minuto
  if (/analyticsadmin\.googleapis\.com/.test(host)) return num(env.OMNI_GA4_ADMIN_INTERVALO_MS, 350); // ~170 por minuto
  return 0;
}

export const MAX_TENTATIVAS = 6;

/** O Google disse que passou do limite (por minuto, por usuário ou do projeto)? */
export function ehLimite(status, motivo = '', mensagem = '') {
  if (status === 429) return true;
  const t = `${motivo} ${mensagem}`;
  if (/RESOURCE_EXHAUSTED|rateLimitExceeded|userRateLimitExceeded|quota exceeded|Quota exceeded/i.test(t)) return true;
  return status === 503;
}

/**
 * Quanto esperar antes da tentativa n (1 = primeira repetição): o que o Google pedir
 * (Retry-After) ou um recuo que dobra a cada vez, até pouco mais de um minuto
 * (a janela do limite é de 1 minuto).
 */
export function esperaAntesDe(tentativa, retryAfterSeg, { base = 8000, teto = 65000, sorte = Math.random } = {}) {
  const pedido = Number(retryAfterSeg) > 0 ? Number(retryAfterSeg) * 1000 : 0;
  const recuo = Math.min(teto, base * 2 ** Math.max(0, tentativa - 1));
  return Math.round(Math.max(pedido, recuo) + sorte() * 1000);
}

/** Fila por API: cada chamada espera a sua vez, respeitando o intervalo mínimo. */
export function criarRitmo({ agora = () => Date.now(), dormir = (ms) => new Promise((r) => setTimeout(r, ms)), intervalo = intervaloDe } = {}) {
  const proxima = new Map(); // host -> quando pode a próxima
  const atrasos = new Map(); // host -> pausa extra depois de um "passou do limite"
  return {
    async vez(host) {
      const minimo = intervalo(host) + (atrasos.get(host) || 0);
      const quando = Math.max(agora(), proxima.get(host) || 0);
      proxima.set(host, quando + minimo);
      const falta = quando - agora();
      if (falta > 0) await dormir(falta);
    },
    /** Depois de um limite, desacelera aquela API por um tempo (e volta ao normal aos poucos). */
    desacelerar(host, ms) {
      atrasos.set(host, Math.min(15000, (atrasos.get(host) || 0) + 1500));
      proxima.set(host, Math.max(proxima.get(host) || 0, agora() + ms));
    },
    acelerar(host) {
      const a = atrasos.get(host) || 0;
      if (a > 0) atrasos.set(host, Math.max(0, a - 250));
    },
  };
}
