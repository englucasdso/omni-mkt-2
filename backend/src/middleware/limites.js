/**
 * Limite de pedidos por pessoa (PR 68), pensando em 300 ou mais pessoas no mesmo servidor.
 * Cada pessoa (o e-mail do login; sem login, o endereço de rede) tem um "balde" por tipo de ação,
 * que enche de novo aos poucos. Passou do limite: 429, com o tempo de espera (Retry-After)
 * e uma frase que a tela mostra. A máquina do servidor (quem administra) não tem limite.
 *
 * Os números podem ser ajustados sem mexer no código: OMNI_LIMITE_GERAL, OMNI_LIMITE_PESADO
 * e OMNI_LIMITE_SINCRONIZAR (pedidos por minuto).
 */
import { isLocalRequest } from './localOnly.js';
import { readCookie, readToken } from '../auth/session.js';

const porMinuto = (env, padrao) => {
  const n = Number(process.env[env]);
  return Number.isFinite(n) && n > 0 ? n : padrao;
};

/** Ações pesadas: relatórios em PDF e perguntas. */
const PESADAS = [/^\/insights\/relatorio/, /^\/search\/question/, /\.pdf$/i];
/** Disparos de sincronização (além da trava de uma por vez). */
const SINCRONIZAR = [/^\/update-inventory/, /^\/governanca\/sincronizar/];

export const TIPOS = {
  geral: { rotulo: 'pedidos', porMinuto: () => porMinuto('OMNI_LIMITE_GERAL', 600) },
  pesado: { rotulo: 'relatórios, exportações e perguntas', porMinuto: () => porMinuto('OMNI_LIMITE_PESADO', 20) },
  sincronizar: { rotulo: 'pedidos de sincronização', porMinuto: () => porMinuto('OMNI_LIMITE_SINCRONIZAR', 4) },
};

export function tipoDoPedido(caminho) {
  if (SINCRONIZAR.some((r) => r.test(caminho))) return 'sincronizar';
  if (PESADAS.some((r) => r.test(caminho))) return 'pesado';
  return 'geral';
}

/** Balde de fichas: capacidade = limite por minuto; repõe limite/60 fichas por segundo. */
export function criarLimitador({ agora = () => Date.now() } = {}) {
  const baldes = new Map();
  let limpeza = agora();
  return {
    tentar(quem, tipo) {
      const cap = TIPOS[tipo].porMinuto();
      const chave = `${tipo}|${quem}`;
      const t = agora();
      let b = baldes.get(chave);
      if (!b) { b = { fichas: cap, em: t }; baldes.set(chave, b); }
      b.fichas = Math.min(cap, b.fichas + ((t - b.em) / 60000) * cap);
      b.em = t;
      // De vez em quando, esquece quem está parado há mais de 10 minutos
      if (t - limpeza > 600000) {
        limpeza = t;
        for (const [k, v] of baldes) if (t - v.em > 600000) baldes.delete(k);
      }
      if (b.fichas >= 1) { b.fichas -= 1; return { ok: true }; }
      return { ok: false, esperarSeg: Math.max(1, Math.ceil(((1 - b.fichas) / cap) * 60)) };
    },
  };
}

export function limitarPedidos(limitador = criarLimitador()) {
  return (req, res, next) => {
    if (isLocalRequest(req)) return next();
    // Prints são arquivos já prontos e baratos; uma jornada pede um por tela
    if (/^\/prints(\/|$)/.test(req.path)) return next();
    const quem = req.omniUser || readToken(readCookie(req)) || req.ip || 'desconhecido';
    const tipo = tipoDoPedido(req.path);
    const r = limitador.tentar(quem, tipo);
    if (r.ok) return next();
    res.setHeader('Retry-After', String(r.esperarSeg));
    res.status(429).json({
      error: `Muitos ${TIPOS[tipo].rotulo} em pouco tempo. Tente de novo em ${r.esperarSeg} s.`,
      code: 'LIMITE',
      esperarSeg: r.esperarSeg,
    });
  };
}
