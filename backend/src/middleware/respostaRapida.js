/**
 * Respostas da API mais leves (PR 68), sem dependência nova (usa o zlib do Node):
 * - Compacta o JSON (brotli ou gzip, o que o navegador aceitar) a partir de 2 KB:
 *   o inventário de ~9 MB vira perto de 1 MB.
 * - ETag: se nada mudou desde a última vez, responde 304 e o navegador usa o que já tem.
 * - A mesma resposta (o mesmo objeto, como o inventário guardado em memória) não é
 *   transformada em texto nem compactada de novo: fica guardada junto do objeto.
 * A compactação é assíncrona (não trava o servidor para os outros pedidos).
 */
import crypto from 'crypto';
import zlib from 'zlib';
import { promisify } from 'util';

const brotli = promisify(zlib.brotliCompress);
const gzip = promisify(zlib.gzip);
const MINIMO = 2048;
const pronto = new WeakMap();

function escolher(aceita = '') {
  const a = String(aceita).toLowerCase();
  if (/\bbr\b/.test(a)) return 'br';
  if (/\bgzip\b/.test(a)) return 'gzip';
  return null;
}

async function compactar(texto, tipo) {
  if (tipo === 'br') {
    return brotli(Buffer.from(texto), {
      params: {
        [zlib.constants.BROTLI_PARAM_QUALITY]: 5,
        [zlib.constants.BROTLI_PARAM_SIZE_HINT]: Buffer.byteLength(texto),
      },
    });
  }
  return gzip(Buffer.from(texto), { level: 6 });
}

export function respostaRapida() {
  return (req, res, next) => {
    const original = res.json.bind(res);
    res.json = (corpo) => {
      // Erros e respostas pequenas seguem o caminho normal do Express
      if (res.statusCode >= 300 || corpo === null || typeof corpo !== 'object') return original(corpo);
      let guardado = pronto.get(corpo);
      if (!guardado) {
        const texto = JSON.stringify(corpo);
        guardado = { texto, etag: `W/"${crypto.createHash('sha1').update(texto).digest('base64').slice(0, 27)}"`, br: null, gzip: null };
        try { pronto.set(corpo, guardado); } catch { /* objeto que não aceita guardar: segue sem reaproveitar */ }
      }
      res.setHeader('ETag', guardado.etag);
      res.setHeader('Vary', 'Accept-Encoding');
      if (!res.getHeader('Cache-Control')) res.setHeader('Cache-Control', 'no-cache');
      if (req.method === 'GET' && req.headers['if-none-match'] === guardado.etag) {
        res.status(304).end();
        return res;
      }
      res.type('application/json; charset=utf-8');
      const tipo = Buffer.byteLength(guardado.texto) >= MINIMO ? escolher(req.headers['accept-encoding']) : null;
      if (!tipo) {
        res.end(guardado.texto);
        return res;
      }
      const g = guardado;
      const pronta = g[tipo] || (g[tipo] = compactar(g.texto, tipo));
      pronta.then((buf) => {
        if (res.headersSent) return;
        res.setHeader('Content-Encoding', tipo);
        res.setHeader('Content-Length', buf.length);
        res.end(buf);
      }).catch(() => {
        g[tipo] = null;
        if (!res.headersSent) res.end(g.texto);
      });
      return res;
    };
    next();
  };
}
