/**
 * Login por código enviado no e-mail, e a lista de acessos (Governar › Acessos).
 */
import { Router } from 'express';
// @ts-ignore - módulos em JavaScript
import { AccessRepository, normalizeEmail, allowedDomains } from '../auth/accessRepository.js';
// @ts-ignore
import { CodeStore } from '../auth/codes.js';
// @ts-ignore
import { sendCode } from '../auth/mailer.js';
// @ts-ignore
import { createToken, readToken, readCookie, cookieHeader, clearCookieHeader, sessionHours } from '../auth/session.js';
// @ts-ignore
import { isLocalRequest } from '../middleware/localOnly.js';
// @ts-ignore - middleware em JavaScript
import { exigirPapel, temPapel, papelDaRequisicao } from '../middleware/permissoes.js';

export const accessRepo = new AccessRepository();
const codes = new CodeStore();

export const authRouter = Router();

/** Quem está usando: diz se o login é exigido e se já entrou. */
/**
 * Nome para a saudação: o cadastrado em Acessos; sem cadastro, o primeiro nome do e-mail (até o ponto).
 * Na máquina do servidor não há login, então quem usa é o e-mail de OMNI_EMAIL_LOCAL
 * ou, sem ele, o único admin da lista de Acessos.
 */
const primeiroDoEmail = (email: string) => {
  const t = email.split('@')[0].split(/[._-]/)[0];
  return /^[a-zà-ú]{2,}$/i.test(t) ? t.charAt(0).toUpperCase() + t.slice(1).toLowerCase() : '';
};
const emailLocal = () => {
  const env = String(process.env.OMNI_EMAIL_LOCAL || '').trim().toLowerCase();
  if (env) return env;
  const admins = accessRepo.list().filter((x: any) => x.papel === 'admin');
  return admins.length === 1 ? String(admins[0].email) : '';
};
const nomeDe = (email: string) => (email ? (accessRepo.nomeDe(email).trim() || primeiroDoEmail(email)) : '');

authRouter.get('/me', (req, res) => {
  const local = isLocalRequest(req);
  const loginObrigatorio = accessRepo.loginRequired();
  const email = readToken(readCookie(req));
  const autenticado = local || !loginObrigatorio || Boolean(email && accessRepo.isAllowed(email));
  const quem = email || (local ? emailLocal() : '');
  res.json({ autenticado, local, loginObrigatorio, email: email || null, nome: nomeDe(quem), papel: autenticado ? papelDaRequisicao(req) : 'leitor', dominios: allowedDomains() });
});

/** Pede o código. */
authRouter.post('/codigo', async (req, res) => {
  const email = normalizeEmail(req.body?.email);
  if (!email) return res.status(400).json({ error: 'Informe o seu e-mail.' });
  if (!accessRepo.isAllowed(email)) {
    accessRepo.log(email, 'recusado');
    return res.status(403).json({ error: 'Esse e-mail não tem acesso ao OMNI. Fale com o responsável pela ferramenta.' });
  }
  try {
    const code = codes.issue(email);
    await sendCode(email, code);
    res.json({ ok: true, validadeMinutos: 10 });
  } catch (e: any) {
    res.status(e.status || 502).json({ error: e.message });
  }
});

/** Confere o código e abre a sessão. */
authRouter.post('/entrar', (req, res) => {
  const email = normalizeEmail(req.body?.email);
  if (!accessRepo.isAllowed(email)) {
    return res.status(403).json({ error: 'Esse e-mail não tem acesso ao OMNI.' });
  }
  try {
    codes.verify(email, req.body?.codigo);
    accessRepo.log(email, 'entrou');
    res.setHeader('Set-Cookie', cookieHeader(createToken(email)));
    res.json({ ok: true, email, horas: sessionHours() });
  } catch (e: any) {
    res.status(e.status || 400).json({ error: e.message });
  }
});

authRouter.post('/sair', (_req, res) => {
  res.setHeader('Set-Cookie', clearCookieHeader());
  res.json({ ok: true });
});

/* ---------- Lista de acessos e papéis: só o admin ---------- */
export const accessRouter = Router();

accessRouter.get('/', exigirPapel('admin'), (_req, res) => {
  res.json({
    emails: accessRepo.list(),
    registro: accessRepo.recent(50),
    dominios: allowedDomains(),
    sessaoHoras: sessionHours(),
  });
});

accessRouter.post('/', exigirPapel('admin'), (req, res) => {
  try {
    const entry = accessRepo.add(req.body || {});
    console.log(`[Acessos] Liberado: ${entry.email}.`);
    res.status(201).json({ email: entry });
  } catch (e: any) {
    res.status(400).json({ error: e.message });
  }
});

accessRouter.put('/:email/papel', exigirPapel('admin'), (req, res) => {
  try {
    const x = accessRepo.definirPapel(String(req.params.email), String(req.body?.papel || ''));
    console.log(`[Acessos] ${x.email} agora é ${x.papel}.`);
    res.json({ email: x });
  } catch (e: any) {
    res.status(400).json({ error: e.message });
  }
});

accessRouter.delete('/:email', exigirPapel('admin'), (req, res) => {
  try {
    accessRepo.remove(String(req.params.email));
    console.log(`[Acessos] Removido: ${normalizeEmail(req.params.email)}.`);
    res.json({ ok: true });
  } catch (e: any) {
    res.status(404).json({ error: e.message });
  }
});
