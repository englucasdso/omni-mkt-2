/**
 * Relatórios em PDF: o navegador monta o HTML do relatório (o mesmo da prévia)
 * e o servidor imprime com o Playwright, que já é usado na sincronização.
 *
 * O HTML é tratado como não confiável: sem JavaScript e sem acesso à rede
 * (só dados embutidos no próprio documento), com tamanho limitado.
 */
import fs from 'fs';
import { chromium } from 'playwright';
import { printFilePath, PRINTS_DIR } from '../integrations/confluence/printStore.js';
import { paginarDocumento } from '../../../frontend/src/components/insights/paginar.ts';

/**
 * Prints das telas: o HTML aponta para https://omni.local/api/prints?caminho=...
 * e o servidor entrega o arquivo guardado na sincronização (nada sai para a rede).
 */
export const HOST_PRINTS = 'https://omni.local/api/prints';
const SEM_PRINT = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="420" viewBox="0 0 240 420"><rect width="240" height="420" rx="18" fill="#F1F3F6"/><text x="120" y="205" font-family="Arial" font-size="13" fill="#9AA1AD" text-anchor="middle">Print ainda não baixado</text><text x="120" y="225" font-family="Arial" font-size="11" fill="#B4BAC4" text-anchor="middle">chega na próxima atualização</text></svg>`;

export function arquivoDoPrint(url, dir = PRINTS_DIR) {
  let u;
  try { u = new URL(url); } catch { return null; }
  if (u.origin !== 'https://omni.local' || u.pathname !== '/api/prints') return null;
  const arquivo = printFilePath(u.searchParams.get('caminho') || '', dir);
  return arquivo && fs.existsSync(arquivo) ? arquivo : '';
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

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

/**
 * Gera o PDF (A4, com o fundo das cores) e devolve os bytes.
 * Com `rodape`, cada página ganha o texto à esquerda e "Página N de T" à direita
 * (as margens de cima e de baixo vêm do @page do próprio documento).
 */
export async function gerarPdf(html, { rodape = '', dirPrints = PRINTS_DIR } = {}) {
  validarHtml(html);
  const navegador = await abrirNavegador();
  try {
    const contexto = await navegador.newContext({ javaScriptEnabled: false, offline: true });
    const pagina = await contexto.newPage();
    // Nada sai para a rede: só o que está embutido (data:) e os prints guardados no OMNI
    await pagina.route('**/*', (rota) => {
      const url = rota.request().url();
      if (url.startsWith('data:')) return rota.continue();
      const arquivo = arquivoDoPrint(url, dirPrints);
      if (arquivo) return rota.fulfill({ status: 200, contentType: 'image/webp', body: fs.readFileSync(arquivo) });
      if (arquivo === '') return rota.fulfill({ status: 200, contentType: 'image/svg+xml', body: SEM_PRINT });
      return rota.abort();
    });
    await pagina.setContent(html, { waitUntil: 'load', timeout: 30_000 });
    // PR 87: relatório em folhas (section.folha): divide de novo aqui, medindo com as fontes do PDF.
    // É código do OMNI (não do HTML recebido, que continua sem JavaScript). O __name cobre o que o tsx
    // acrescenta ao transformar a função em texto.
    if (/<section class="folha">/.test(html)) {
      await pagina.evaluate(`(() => { const __name = (f) => f; return (${paginarDocumento.toString()})(document); })()`).catch((e) => console.warn(`[PDF] Não deu para dividir as folhas: ${e?.message || e}`));
    }
    const texto = esc(String(rodape).slice(0, 160));
    return await pagina.pdf({
      format: 'A4', printBackground: true, preferCSSPageSize: true,
      ...(rodape ? {
        displayHeaderFooter: true,
        headerTemplate: '<span></span>',
        footerTemplate: `<div style="width:100%;padding:0 15mm;display:flex;justify-content:space-between;font-family:Arial,sans-serif;font-size:7.5px;color:#9AA1AD"><span>${texto}</span><span>Página <span class="pageNumber"></span> de <span class="totalPages"></span></span></div>`,
      } : { margin: { top: '0', right: '0', bottom: '0', left: '0' } }),
    });
  } finally {
    await navegador.close().catch(() => {});
  }
}
