/**
 * Login por código enviado no e-mail, e a lista de acessos (Governar › Acessos).
 */
import { Router } from 'express';
// @ts-ignore - módulos em JavaScript
import { AccessRepository, normalizeEmail, allowedDomains } from '../auth/accessRepository.js';
// @ts-ignore
import { CodeStore } from '../auth/codes.js';
// @ts-ignore
import { sendCode, resolveSending, validateSending } from '../auth/mailer.js';
// @ts-ignore
import { createToken, readToken, readCookie, cookieHeader, clearCookieHeader, sessionHours } from '../auth/session.js';
// @ts-ignore
import { localOnly, isLocalRequest } from '../middleware/localOnly.js';

export const accessRepo = new AccessRepository();
const codes = new CodeStore();

export const authRouter = Router();

/** Quem está usando: diz se o login é exigido e se já entrou. */
authRouter.get('/me', (req, res) => {
  const local = isLocalRequest(req);
  const loginObrigatorio = accessRepo.loginRequired();
  const email = readToken(readCookie(req));
  const autenticado = local || !loginObrigatorio || Boolean(email && accessRepo.isAllowed(email));
  res.json({ autenticado, local, loginObrigatorio, email: email || null, dominios: allowedDomains() });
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
    await sendCode(email, code, accessRepo.getSending());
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

/* ---------- Lista de acessos: só na máquina do servidor ---------- */
export const accessRouter = Router();

accessRouter.get('/', localOnly, (_req, res) => {
  res.json({
    emails: accessRepo.list(),
    registro: accessRepo.recent(50),
    envio: resolveSending(accessRepo.getSending()),
    dominios: allowedDomains(),
    sessaoHoras: sessionHours(),
  });
});

/** Salva como o código é enviado. */
accessRouter.put('/envio', localOnly, (req, res) => {
  try {
    const envio = accessRepo.setSending(validateSending(req.body || {}));
    console.log(`[Acessos] Envio do código: ${envio.modo}.`);
    res.json({ envio: resolveSending(envio) });
  } catch (e: any) {
    res.status(400).json({ error: e.message });
  }
});

/** Manda um e-mail de teste para conferir o envio antes de ligar o login. */
accessRouter.post('/envio/teste', localOnly, async (req, res) => {
  try {
    const envio = validateSending(req.body || {});
    const para = String(req.body?.para || '').trim().toLowerCase() || (envio.modo === 'terminal' ? 'teste@omni' : '');
    if (envio.modo !== 'terminal' && !/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(para)) throw new Error('Informe para qual e-mail mandar o teste.');
    await sendCode(para, '123456', envio);
    res.json({ ok: true, modo: envio.modo });
  } catch (e: any) {
    res.status(400).json({ error: e.message });
  }
});

accessRouter.post('/', localOnly, (req, res) => {
  try {
    const entry = accessRepo.add(req.body || {});
    console.log(`[Acessos] Liberado: ${entry.email}.`);
    res.status(201).json({ email: entry });
  } catch (e: any) {
    res.status(400).json({ error: e.message });
  }
});

accessRouter.delete('/:email', localOnly, (req, res) => {
  try {
    accessRepo.remove(String(req.params.email));
    console.log(`[Acessos] Removido: ${normalizeEmail(req.params.email)}.`);
    res.json({ ok: true });
  } catch (e: any) {
    res.status(404).json({ error: e.message });
  }
});
