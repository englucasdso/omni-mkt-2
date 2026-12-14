/**
 * Prints das telas guardados no próprio OMNI.
 *
 * O navegador não manda o login do Confluence quando a imagem é pedida de dentro
 * do OMNI (outro site), então o print não carrega na visão do mapa. A saída é a
 * mesma do extrator do Ed: pedir a imagem de dentro do Confluence. A sincronização
 * já roda num Chrome logado, na página do Confluence; ali ela baixa cada print,
 * reduz para no máximo 400 px de largura (WebP) e grava em backend/data/prints.
 *
 * O nome do arquivo vem do caminho do print, que inclui a versão do anexo: print
 * alterado no Confluence = caminho novo = baixa de novo. Print que já existe não
 * é baixado outra vez.
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

export const PRINTS_DIR = path.resolve(process.cwd(), 'backend/data/prints');
const MAX_WIDTH = 400;
const BATCH = 6;

/** Só caminhos de anexo do Confluence (relativos ou absolutos do mesmo servidor). */
export function normalizePrintPath(value) {
  const v = String(value || '').trim().replace(/&amp;/g, '&');
  if (!v) return '';
  let p = v;
  const abs = v.match(/^https?:\/\/[^/]+(\/.*)$/i);
  if (abs) p = abs[1];
  if (!/^\/download\/(attachments|thumbnails)\//i.test(p)) return '';
  return p;
}

export function printFileName(value) {
  const p = normalizePrintPath(value);
  if (!p) return '';
  return `${crypto.createHash('sha256').update(p).digest('hex').slice(0, 24)}.webp`;
}

export function printFilePath(value, dir = PRINTS_DIR) {
  const name = printFileName(value);
  return name ? path.join(dir, name) : '';
}

/** Caminhos de imagem únicos de uma lista de mapas: o print da tela e a evidência da homologação. */
export function collectPrintPaths(rows) {
  const set = new Set();
  for (const row of rows || []) {
    for (const s of row?.screens || []) {
      for (const img of [s?.image_name, s?.evidence_image]) {
        const p = normalizePrintPath(img);
        if (p) set.add(p);
      }
    }
  }
  return Array.from(set);
}

/**
 * Baixa os prints que faltam, de dentro da página do Confluence (com o login dela).
 * Nunca derruba a sincronização: falhas viram contagem e amostra no log.
 */
export async function downloadPrints(page, paths, { dir = PRINTS_DIR, isCancelled = () => false, onProgress = () => {} } = {}) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const pending = paths.filter((p) => !fs.existsSync(printFilePath(p, dir)));
  const result = { total: paths.length, existing: paths.length - pending.length, downloaded: 0, failed: 0, failures: [] };
  if (!page || pending.length === 0) return result;

  for (let i = 0; i < pending.length; i += BATCH) {
    if (isCancelled() || page.isClosed()) break;
    const chunk = pending.slice(i, i + BATCH);
    let answers = [];
    try {
      answers = await page.evaluate(async ({ urls, maxWidth }) => {
        const base = `${window.location.protocol}//${window.location.host}`;
        const toBase64 = (blob) => new Promise((resolve, reject) => {
          const r = new FileReader();
          r.onload = () => resolve(String(r.result).split(',')[1] || '');
          r.onerror = () => reject(new Error('leitura da imagem falhou'));
          r.readAsDataURL(blob);
        });
        return Promise.all(urls.map(async (u) => {
          try {
            const res = await fetch(base + u, { credentials: 'include' });
            if (!res.ok) return { url: u, error: `HTTP ${res.status}` };
            const type = res.headers.get('content-type') || '';
            if (!type.startsWith('image/')) return { url: u, error: `não é imagem (${type || 'sem tipo'}); sessão pode ter expirado` };
            const bmp = await createImageBitmap(await res.blob());
            const scale = Math.min(1, maxWidth / bmp.width);
            const w = Math.max(1, Math.round(bmp.width * scale));
            const h = Math.max(1, Math.round(bmp.height * scale));
            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            canvas.getContext('2d').drawImage(bmp, 0, 0, w, h);
            const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.82));
            if (!blob) return { url: u, error: 'conversão para WebP falhou' };
            return { url: u, data: await toBase64(blob) };
          } catch (e) {
            return { url: u, error: String((e && e.message) || e) };
          }
        }));
      }, { urls: chunk, maxWidth: MAX_WIDTH });
    } catch (e) {
      answers = chunk.map((u) => ({ url: u, error: String((e && e.message) || e) }));
    }

    for (const a of answers) {
      if (a.data) {
        const file = printFilePath(a.url, dir);
        const tmp = `${file}.tmp.${process.pid}`;
        fs.writeFileSync(tmp, Buffer.from(a.data, 'base64'));
        fs.renameSync(tmp, file);
        result.downloaded++;
      } else {
        result.failed++;
        if (result.failures.length < 10) result.failures.push(`${a.url} → ${a.error}`);
      }
    }
    onProgress({ done: Math.min(i + BATCH, pending.length), pending: pending.length, ...result });
  }
  return result;
}

/**
 * Caminhos de print usados em todos os inventários salvos (Salla, BE...).
 * Os espaços dividem a mesma pasta de prints, então a limpeza olha todos.
 */
export function printPathsInSavedInventories(dataDir = path.dirname(PRINTS_DIR)) {
  const paths = new Set();
  let files = [];
  try {
    files = fs.readdirSync(dataDir).filter((f) => /^inventario(-[\w-]+)?\.json$/i.test(f));
  } catch {
    return null;
  }
  for (const f of files) {
    try {
      const rows = JSON.parse(fs.readFileSync(path.join(dataDir, f), 'utf-8'));
      for (const p of collectPrintPaths(Array.isArray(rows) ? rows : [])) paths.add(p);
    } catch {
      return null; // inventário ilegível: não arrisca apagar print de ninguém
    }
  }
  return Array.from(paths);
}

/** Apaga os prints que nenhum mapa usa mais (imagem trocada ou tela removida). Sem histórico. */
export function cleanupPrints(keepPaths, dir = PRINTS_DIR) {
  if (!fs.existsSync(dir)) return 0;
  const keep = new Set(keepPaths.map((p) => printFileName(p)).filter(Boolean));
  let removed = 0;
  for (const f of fs.readdirSync(dir)) {
    const isPrint = /^[a-f0-9]{24}\.webp$/.test(f);
    const isLeftover = /\.tmp\.\d+$/.test(f);
    if ((isPrint && !keep.has(f)) || isLeftover) {
      try { fs.unlinkSync(path.join(dir, f)); removed++; } catch { /* segue */ }
    }
  }
  return removed;
}
