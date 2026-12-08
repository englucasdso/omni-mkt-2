/**
 * Atividade de rede do OMNI: conta as chamadas à API em andamento para a barra
 * de carregamento do topo. Consultas de acompanhamento (andamento da atualização)
 * ficam de fora, senão a barra não sairia da tela durante uma atualização.
 */
type Listener = (pending: number) => void;

const IGNORAR = ['/api/sync-status', '/api/prints'];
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
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const conta = url.includes('/api/') && !IGNORAR.some((p) => url.includes(p));
    if (!conta) return original(input, init);
    pending += 1;
    notify();
    return original(input, init).finally(() => {
      pending = Math.max(0, pending - 1);
      notify();
    });
  };
}
