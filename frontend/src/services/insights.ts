import { registrarUso } from './uso';
/** Histórico da Insights e relatórios em PDF. */
import { safeFetch } from './api';
import type { FotoInsights } from '../domain/insights/painel';

async function json<T>(res: Response): Promise<T> {
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.error || `Falha ao consultar (${res.status}).`);
  return body as T;
}

export const fetchHistoricoInsights = async () =>
  (await json<{ fotos: FotoInsights[] }>(await safeFetch('/api/insights/historico'))).fotos;

export const registrarFotoInsights = async (foto: Omit<FotoInsights, 'data'>) =>
  (await json<{ fotos: FotoInsights[] }>(await safeFetch('/api/insights/historico', {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(foto),
  }))).fotos;

/** Baixa um arquivo gerado no navegador (CSV) ou devolvido pelo servidor (PDF). */
export function baixarArquivo(conteudo: Blob, nome: string) {
  registrarUso('exportar', nome);
  const url = URL.createObjectURL(conteudo);
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5_000);
}

/** Imprime o HTML num quadro escondido: a pessoa escolhe "Salvar como PDF". */
function imprimirNoNavegador(html: string) {
  registrarUso('exportar', 'Relatório (impressão)');
  const quadro = document.createElement('iframe');
  quadro.setAttribute('aria-hidden', 'true');
  quadro.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
  document.body.appendChild(quadro);
  const doc = quadro.contentDocument;
  if (!doc) { quadro.remove(); throw new Error('Não foi possível preparar a impressão.'); }
  doc.open(); doc.write(html); doc.close();
  setTimeout(() => {
    quadro.contentWindow?.focus();
    quadro.contentWindow?.print();
    setTimeout(() => quadro.remove(), 60_000);
  }, 300);
}

/**
 * Gera o PDF no servidor e baixa. Se o servidor não conseguir (navegador indisponível),
 * abre a impressão do próprio navegador com o mesmo relatório.
 * Devolve 'baixado' ou 'impressao'.
 */
export async function baixarRelatorioPdf(
  html: string,
  nome: string,
  opcoes: { rodape?: string; htmlImpressao?: string } = {},
): Promise<'baixado' | 'impressao'> {
  try {
    const res = await safeFetch('/api/insights/relatorio.pdf', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ html, nome, rodape: opcoes.rodape || '' }),
    });
    if (res.status === 400 || res.status === 413 || res.status === 429) await json(res);
    if (!res.ok) throw new Error('servidor');
    baixarArquivo(await res.blob(), `${nome}.pdf`);
    return 'baixado';
  } catch (e: any) {
    if (e?.message && e.message !== 'servidor' && !/não respondeu/.test(e.message)) throw e;
    imprimirNoNavegador(opcoes.htmlImpressao || html);
    return 'impressao';
  }
}
