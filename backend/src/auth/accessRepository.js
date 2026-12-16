import fs from 'fs';
import path from 'path';

/**
 * Lista de acessos do OMNI: e-mails liberados e registro de entradas.
 * Fica em backend/data/acessos.json, fora do Git.
 *
 * Enquanto a lista estiver vazia, o login não é exigido (comportamento de hoje).
 * Ao cadastrar o primeiro e-mail, quem acessa pela rede passa a precisar do código.
 */
const DATA_DIR = path.resolve(process.cwd(), 'backend/data');
const ACCESS_PATH = path.resolve(DATA_DIR, 'acessos.json');
const MAX_LOG = 500;

/** Domínios aceitos (separados por vírgula). O código nunca vai para e-mail de fora do banco. */
export function allowedDomains() {
  return String(process.env.OMNI_EMAIL_DOMINIOS || 'bradesco.com.br')
    .split(',')
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean);
}

export function normalizeEmail(value) {
  return String(value ?? '').trim().toLowerCase();
}

export function validateEmail(value) {
  const email = normalizeEmail(value);
  if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email)) throw new Error('Informe um e-mail válido.');
  const domain = email.split('@')[1];
  const domains = allowedDomains();
  if (!domains.some((d) => domain === d || domain.endsWith(`.${d}`))) {
    throw new Error(`Só e-mails corporativos (${domains.map((d) => `@${d}`).join(', ')}).`);
  }
  return email;
}

/** Papéis: leitor (padrão), editor (trilhas e documentos) e admin (tudo). */
export const PAPEIS = ['leitor', 'editor', 'admin'];
export const nivelDo = (papel) => Math.max(0, PAPEIS.indexOf(papel));

export class AccessRepository {
  constructor(filePath = ACCESS_PATH) {
    this.filePath = filePath;
  }

  read() {
    if (!fs.existsSync(this.filePath)) return { emails: [], registro: [] };
    try {
      const data = JSON.parse(fs.readFileSync(this.filePath, 'utf-8'));
      return {
        emails: Array.isArray(data?.emails) ? data.emails : [],
        registro: Array.isArray(data?.registro) ? data.registro : [],
      };
    } catch (e) {
      console.error('[Acessos] Falha ao ler acessos.json:', e.message);
      // Arquivo ilegível: fecha o acesso pela rede em vez de abrir para todos
      return { emails: [{ email: '__arquivo_invalido__', nome: '' }], registro: [] };
    }
  }

  list() {
    return this.read().emails;
  }

  loginRequired() {
    return this.list().length > 0;
  }

  isAllowed(email) {
    const e = normalizeEmail(email);
    return this.list().some((x) => x.email === e);
  }

  /** Papel de um e-mail liberado; quem não está na lista é leitor. */
  papelDe(email) {
    const e = normalizeEmail(email);
    const x = this.list().find((y) => y.email === e);
    return x && PAPEIS.includes(x.papel) ? x.papel : 'leitor';
  }

  /** Nome cadastrado de um e-mail liberado (para a saudação); vazio se não tiver. */
  nomeDe(email) {
    const e = normalizeEmail(email);
    const x = this.list().find((y) => y.email === e);
    return x && x.nome ? String(x.nome) : '';
  }

  definirPapel(email, papel) {
    if (!PAPEIS.includes(papel)) throw new Error('Papel inválido.');
    const data = this.read();
    const clean = normalizeEmail(email);
    const x = data.emails.find((y) => y.email === clean);
    if (!x) throw new Error('E-mail não encontrado na lista.');
    x.papel = papel;
    this.save(data);
    return x;
  }

  add({ email, nome, papel }) {
    const data = this.read();
    const clean = validateEmail(email);
    if (data.emails.some((x) => x.email === clean)) throw new Error('Esse e-mail já está liberado.');
    const entry = {
      email: clean,
      nome: String(nome ?? '').replace(/\s+/g, ' ').trim().slice(0, 80),
      papel: PAPEIS.includes(papel) ? papel : 'leitor',
      incluido_em: new Date().toISOString(),
    };
    data.emails.push(entry);
    this.save(data);
    return entry;
  }

  remove(email) {
    const data = this.read();
    const clean = normalizeEmail(email);
    const next = data.emails.filter((x) => x.email !== clean);
    if (next.length === data.emails.length) throw new Error('E-mail não encontrado na lista.');
    data.emails = next;
    this.save(data);
  }

  log(email, evento) {
    const data = this.read();
    data.registro = [{ email: normalizeEmail(email), evento, em: new Date().toISOString() }, ...data.registro].slice(0, MAX_LOG);
    this.save(data);
  }

  recent(limit = 50) {
    return this.read().registro.slice(0, limit);
  }

  save(data) {
    if (!fs.existsSync(path.dirname(this.filePath))) fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    const tmp = `${this.filePath}.tmp.${process.pid}.${Date.now()}`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf-8');
    fs.renameSync(tmp, this.filePath);
  }
}
