/**
 * Papéis no OMNI: leitor (padrão), editor e admin.
 * - Na máquina do servidor, sempre admin (para nunca ficar trancado para fora).
 * - Pela rede, o papel vem do e-mail do login (lista de Acessos).
 * - Sem login (lista vazia) ou sem e-mail, leitor.
 */
import { AccessRepository, nivelDo } from '../auth/accessRepository.js';
import { readCookie, readToken } from '../auth/session.js';
import { isLocalRequest } from './localOnly.js';

const acessos = new AccessRepository();

export function papelDaRequisicao(req) {
  if (isLocalRequest(req)) return 'admin';
  const email = req.omniUser || readToken(readCookie(req));
  if (!email || !acessos.isAllowed(email)) return 'leitor';
  return acessos.papelDe(email);
}

/** E-mail de quem fez o pedido (vazio se não entrou com e-mail). */
export const emailDaRequisicao = (req) => req.omniUser || readToken(readCookie(req)) || '';

export const temPapel = (req, papel) => nivelDo(papelDaRequisicao(req)) >= nivelDo(papel);

const MENSAGEM = {
  editor: 'Só quem é editor ou admin do OMNI pode fazer isso.',
  admin: 'Só o admin do OMNI pode fazer isso.',
};

/** Middleware: deixa passar só quem tem o papel (ou um acima). */
export function exigirPapel(papel) {
  return (req, res, next) => {
    if (temPapel(req, papel)) return next();
    console.warn(`[API] ${req.method} ${req.originalUrl} recusado: precisa de ${papel}.`);
    res.status(403).json({ error: MENSAGEM[papel] || 'Sem permissão.', code: 'SEM_PERMISSAO' });
  };
}
