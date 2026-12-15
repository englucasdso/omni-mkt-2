/**
 * Atividade de rede do OMNI para a barra de carregamento do topo.
 * Regra: a barra só aparece quando o usuário está de fato esperando um dado novo.
 * - Consulta (GET) que já carregou uma vez nesta sessão não conta de novo: a tela
 *   abre com o que já tem e atualiza em silêncio.
 * - Ações (salvar, importar, atualizar) sempre contam.
 * - Acompanhamento da atualização e prints ficam de fora.
 */
import { comLeiturasGuardadas } from './cacheLeituras';

type Listener = (pending: number) => void;

const IGNORAR = ['/api/sync-status', '/api/prints', '/api/auth/me', '/api/governanca/sincronizacao'];
const jaCarregados = new Set<string>();
let pending = 0;
const listeners = new Set<Listener>();
const notify = () => listeners.forEach((l) => l(pending));

export function subscribeActivity(l: Listener): () => void {
  listeners.add(l);
  l(pending);
  return () => listeners.delete(l);
}

let installed = false;
/** Envolve o fetch uma vez só. Chamado no início do app. */
export function installActivityTracker() {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  const original = window.fetch.bind(window);
  const contado = (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const method = (init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const isApi = url.includes('/api/') && !IGNORAR.some((p) => url.includes(p));
    const consultaRepetida = method === 'GET' && jaCarregados.has(url);
    if (!isApi || consultaRepetida) return original(input, init);
    pending += 1;
    notify();
    return original(input, init)
      .then((res) => {
        if (method === 'GET' && res.ok) jaCarregados.add(url);
        return res;
      })
      .finally(() => {
        pending = Math.max(0, pending - 1);
        notify();
      });
  };
  // Por cima da contagem: leitura já guardada volta na hora, sem barra e sem servidor
  window.fetch = comLeiturasGuardadas(contado);
}
