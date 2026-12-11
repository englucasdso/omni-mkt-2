/**
 * Relatórios em PDF: o navegador monta o HTML do relatório (o mesmo da prévia)
 * e o servidor imprime com o Playwright, que já é usado na sincronização.
 *
 * O HTML é tratado como não confiável: sem JavaScript e sem acesso à rede
 * (só dados embutidos no próprio documento), com tamanho limitado.
 */
import { chromium } from 'playwright';

export const LIMITE_HTML = 3 * 1024 * 1024;

const erro = (msg, status = 400) => Object.assign(new Error(msg), { status });

/** Nome de arquivo seguro: só letras, números e hífen; termina em .pdf. */
export function nomeDoArquivo(nome) {
  const base = String(nome || 'relatorio-omni')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/\.pdf$/, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
    .slice(0, 80) || 'relatorio-omni';
  return `${base}.pdf`;
}

export function validarHtml(html) {
  if (typeof html !== 'string' || !html.trim()) throw erro('Faltou o conteúdo do relatório.');
  if (Buffer.byteLength(html, 'utf8') > LIMITE_HTML) throw erro('O relatório ficou grande demais para gerar o PDF.');
  if (!/^\s*<!doctype html>/i.test(html)) throw erro('Conteúdo do relatório inválido.');
  return html;
}

/** O navegador só imprime: sem sincronizar conta, atualizar componentes ou falar com o Google. */
const ARGS = ['--disable-background-networking', '--disable-component-update', '--disable-sync', '--no-first-run', '--disable-default-apps'];

async function abrirNavegador() {
  // Primeiro o Chromium do Playwright (não fala com o Google ao abrir); sem ele, o Chrome instalado (VDI).
  try {
    return await chromium.launch({ headless: true, args: ARGS });
  } catch {
    return await chromium.launch({ channel: 'chrome', headless: true, args: ARGS });
  }
}

/** Gera o PDF (A4, com o fundo das cores) e devolve os bytes. */
export async function gerarPdf(html) {
  validarHtml(html);
  const navegador = await abrirNavegador();
  try {
    const contexto = await navegador.newContext({ javaScriptEnabled: false, offline: true });
    const pagina = await contexto.newPage();
    // Nada sai para a rede: só o que está embutido no documento (data:)
    await pagina.route('**/*', (rota) => (rota.request().url().startsWith('data:') ? rota.continue() : rota.abort()));
    await pagina.setContent(html, { waitUntil: 'load', timeout: 20_000 });
    return await pagina.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true, margin: { top: '0', right: '0', bottom: '0', left: '0' } });
  } finally {
    await navegador.close().catch(() => {});
  }
}
