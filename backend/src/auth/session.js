import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

/**
 * Sessão do OMNI: um cookie assinado (HMAC) com o e-mail e a validade.
 * A chave de assinatura é gerada uma vez e fica em backend/data/sessao.key, fora do Git.
 * Sobrevive a reinícios do servidor. Trocar a chave derruba todas as sessões.
 */
export const COOKIE_NAME = 'omni_sessao';
const KEY_PATH = path.resolve(process.cwd(), 'backend/data/sessao.key');

export function sessionHours() {
  const h = Number(process.env.OMNI_SESSAO_HORAS || 10);
  return Number.isFinite(h) && h > 0 && h <= 72 ? h : 10;
}

let cachedKey = null;
function key() {
  if (cachedKey) return cachedKey;
  if (fs.existsSync(KEY_PATH)) {
    cachedKey = fs.readFileSync(KEY_PATH, 'utf-8').trim();
  } else {
    fs.mkdirSync(path.dirname(KEY_PATH), { recursive: true });
    cachedKey = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(KEY_PATH, cachedKey, { encoding: 'utf-8', mode: 0o600 });
  }
  return cachedKey;
}

const sign = (payload) => crypto.createHmac('sha256', key()).update(payload).digest('base64url');

export function createToken(email, now = Date.now()) {
  const payload = Buffer.from(JSON.stringify({ e: email, x: now + sessionHours() * 3600_000 })).toString('base64url');
  return `${payload}.${sign(payload)}`;
}

/** Devolve o e-mail se o token for válido e não vencido; senão null. */
export function readToken(token, now = Date.now()) {
  if (typeof token !== 'string' || !token.includes('.')) return null;
  const [payload, mac] = token.split('.');
  const expected = sign(payload);
  const a = Buffer.from(mac || '');
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const { e, x } = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8'));
    if (typeof e !== 'string' || typeof x !== 'number' || x < now) return null;
    return e;
  } catch {
    return null;
  }
}

export function readCookie(req, name = COOKIE_NAME) {
  const header = req?.headers?.cookie || '';
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return null;
}

export function cookieHeader(token) {
  return `${COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${Math.round(sessionHours() * 3600)}`;
}

export const clearCookieHeader = () => `${COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`;
