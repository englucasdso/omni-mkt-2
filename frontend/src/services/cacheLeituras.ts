/**
 * Leituras guardadas nesta aba: a tela que já leu um dado abre de novo na hora, sem esqueleto,
 * sem a barra vermelha do topo e sem ir ao servidor ("voltar sem recarregar").
 *
 * Regras:
 * - Só GET das áreas abaixo, com resposta OK. Pedido com "atualizar=1" ("Ler de novo") sempre vai ao servidor.
 * - Leitura com mais de FRESCA_MS volta na hora e é relida em segundo plano para a próxima vez.
 * - Qualquer gravação (POST, PUT, DELETE) numa área apaga as leituras guardadas daquela área
 *   (menos os POST que só leem, como a relação GA4 ↔ GTM, que fica guardada pelo corpo do pedido).
 * - Quando uma sincronização termina, a tela chama esquecerLeituras('/api/governanca').
 * - Acompanhamentos (situação da sincronização, status, login) nunca ficam guardados.
 */
const AREAS = ['/api/governanca/', '/api/insights/', '/api/documentos', '/api/trilhas', '/api/padroes'];
const NUNCA = ['/api/governanca/sincronizacao', '/api/governanca/sincronizar', 'atualizar=1'];
const FRESCA_MS = 5 * 60_000;
/** POST que só lê (não grava nada): não apaga a área; o da relação GA4 ↔ GTM fica guardado pelo corpo do pedido. */
const POST_DE_LEITURA = ['/api/governanca/relacao', '/api/insights/relatorio.pdf'];
const POST_GUARDADO = ['/api/governanca/relacao'];

interface Guardada { em: number; status: number; tipo: string; corpo: string }
const guardadas = new Map<string, Guardada>();
const relendo = new Set<string>();

const caminho = (url: string) => {
  try { const u = new URL(url, window.location.origin); return u.pathname + u.search; } catch { return url; }
};
const areaDe = (p: string) => AREAS.find((a) => p.startsWith(a)) || null;
export const podeGuardar = (p: string) => Boolean(areaDe(p)) && !NUNCA.some((n) => p.includes(n));

/** Apaga as leituras guardadas que começam com o prefixo (sem prefixo: todas). */
export function esquecerLeituras(prefixo = '') {
  for (const k of [...guardadas.keys()]) if (k.startsWith(prefixo)) guardadas.delete(k);
}

/** Tem leitura guardada para este endereço? (para as telas decidirem não mostrar esqueleto) */
export const temLeitura = (url: string) => guardadas.has(caminho(url));

const resposta = (g: Guardada) => new Response(g.corpo, { status: g.status, headers: { 'Content-Type': g.tipo, 'X-Omni-Guardada': '1' } });

/**
 * Envolve um fetch: devolve a leitura guardada quando houver e guarda as novas.
 * `original` é o fetch de baixo (com a contagem da barra do topo).
 */
export function comLeiturasGuardadas(original: typeof window.fetch): typeof window.fetch {
  const guardar = async (p: string, res: Response) => {
    if (!res.ok) return;
    try {
      const corpo = await res.clone().text();
      guardadas.set(p, { em: Date.now(), status: res.status, tipo: res.headers.get('Content-Type') || 'application/json', corpo });
    } catch { /* corpo ilegível: não guarda */ }
  };
  return (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const p = caminho(url);
    const metodo = (init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
    let chave = p;
    if (metodo !== 'GET') {
      const corpo = typeof init?.body === 'string' ? init.body : null;
      if (metodo === 'POST' && corpo !== null && POST_GUARDADO.some((x) => p.startsWith(x))) {
        chave = `${p}#${corpo}`;
      } else {
        const area = areaDe(p);
        if (area && !POST_DE_LEITURA.some((x) => p.startsWith(x))) esquecerLeituras(area);
        return original(input, init);
      }
    } else if (!podeGuardar(p)) {
      return original(input, init);
    }
    const g = guardadas.get(chave);
    if (g) {
      // Velha: entrega a guardada agora e relê em segundo plano para a próxima vez
      if (Date.now() - g.em > FRESCA_MS && !relendo.has(chave)) {
        relendo.add(chave);
        original(input, init).then((res) => guardar(chave, res)).catch(() => {}).finally(() => relendo.delete(chave));
      }
      return Promise.resolve(resposta(g));
    }
    return original(input, init).then(async (res) => { await guardar(chave, res); return res; });
  };
}
