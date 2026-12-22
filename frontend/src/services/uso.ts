/**
 * PR 82: uso do OMNI. Anota o que a pessoa abre (telas, mapas, buscas, exportações) e manda
 * para o servidor em lotes (a cada 5 s e ao fechar a aba). Nada de clique por clique.
 * O servidor guarda por 90 dias; só o admin vê, em Configurações › Uso.
 */
export type TipoDeUso = 'tela' | 'mapa' | 'busca' | 'exportar';
export interface EventoDeUso { tipo: TipoDeUso; alvo: string; detalhe?: string; em: string }

let fila: EventoDeUso[] = [];
let ultimo = '';
let timer: ReturnType<typeof setTimeout> | null = null;

function enviar(saindo = false) {
  if (timer) { clearTimeout(timer); timer = null; }
  if (!fila.length) return;
  const corpo = JSON.stringify({ eventos: fila.splice(0, 50) });
  try {
    // keepalive: o envio continua mesmo se a aba estiver fechando
    void fetch('/api/uso', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: corpo, keepalive: saindo, credentials: 'same-origin' }).catch(() => {});
  } catch { /* uso é melhor esforço: nunca atrapalha a tela */ }
  if (fila.length) agendar();
}
function agendar() { if (!timer) timer = setTimeout(() => enviar(), 5000); }

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => enviar(true));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') enviar(true); });
}

export function registrarUso(tipo: TipoDeUso, alvo: string, detalhe = '') {
  const a = String(alvo || '').trim();
  if (!a) return;
  const chave = `${tipo}|${a}|${detalhe}`;
  if (chave === ultimo) return; // a mesma coisa duas vezes seguidas conta uma
  ultimo = chave;
  fila.push({ tipo, alvo: a.slice(0, 160), detalhe: String(detalhe || '').slice(0, 160), em: new Date().toISOString() });
  if (fila.length >= 20) enviar(); else agendar();
}

export interface SessaoDeUso { inicio: string; minutos: number; eventos: { em: string; tipo: TipoDeUso | 'entrou'; alvo: string; detalhe: string }[] }
export interface PessoaDeUso { email: string; nome: string; papel: string; ultima: string | null; sessoes30: number; maisVisto: string[]; sessoes: SessaoDeUso[] }
export interface ResumoDeUso {
  pessoas: PessoaDeUso[];
  totais: { pessoas30: number; sessoes30: number; hoje: number; telaMaisVista: string | null; segundaTela: string | null };
}

export async function fetchUso(): Promise<ResumoDeUso> {
  const r = await fetch('/api/uso', { credentials: 'same-origin' });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(body?.error || `Não foi possível ler o uso (${r.status}).`);
  return body as ResumoDeUso;
}
