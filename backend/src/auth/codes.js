import crypto from 'crypto';

/**
 * Códigos de acesso de 6 dígitos, guardados só em memória e com hash.
 * Valem 10 minutos e aceitam até 5 tentativas. Limites de envio por e-mail.
 */
const TTL_MS = 10 * 60_000;
const MAX_ATTEMPTS = 5;
const RESEND_MS = 60_000;
const MAX_SENDS_PER_HOUR = 5;

const hash = (code) => crypto.createHash('sha256').update(code).digest('hex');

export class CodeStore {
  constructor() {
    this.codes = new Map(); // email -> { hash, expires, attempts }
    this.sends = new Map(); // email -> [timestamps]
  }

  /** Gera um código novo, ou lança erro se o limite de envios foi atingido. */
  issue(email, now = Date.now()) {
    const recent = (this.sends.get(email) || []).filter((t) => now - t < 3600_000);
    if (recent.length && now - recent[recent.length - 1] < RESEND_MS) {
      const wait = Math.ceil((RESEND_MS - (now - recent[recent.length - 1])) / 1000);
      throw Object.assign(new Error(`Aguarde ${wait}s para pedir outro código.`), { status: 429 });
    }
    if (recent.length >= MAX_SENDS_PER_HOUR) {
      throw Object.assign(new Error('Muitos códigos pedidos na última hora. Tente mais tarde.'), { status: 429 });
    }
    const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
    this.codes.set(email, { hash: hash(code), expires: now + TTL_MS, attempts: 0 });
    this.sends.set(email, [...recent, now]);
    return code;
  }

  /** true se o código confere; consome o código. Lança erro com o motivo quando não confere. */
  verify(email, code, now = Date.now()) {
    const entry = this.codes.get(email);
    if (!entry || entry.expires < now) {
      this.codes.delete(email);
      throw Object.assign(new Error('Código vencido ou não pedido. Peça um novo.'), { status: 400 });
    }
    entry.attempts += 1;
    const given = String(code ?? '').replace(/\D/g, '');
    const a = Buffer.from(hash(given));
    const b = Buffer.from(entry.hash);
    if (given.length === 6 && crypto.timingSafeEqual(a, b)) {
      this.codes.delete(email);
      return true;
    }
    if (entry.attempts >= MAX_ATTEMPTS) {
      this.codes.delete(email);
      throw Object.assign(new Error('Código incorreto. Tentativas esgotadas: peça um novo código.'), { status: 400 });
    }
    throw Object.assign(new Error(`Código incorreto. Restam ${MAX_ATTEMPTS - entry.attempts} tentativas.`), { status: 400 });
  }
}
