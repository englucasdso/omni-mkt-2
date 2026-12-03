import { isLocalRequest } from '../middleware/localOnly.js';
import { readCookie, readToken } from './session.js';

/**
 * Exige login nas rotas da API quando há e-mails cadastrados na lista de acessos.
 * - Na máquina do servidor (localhost), passa direto.
 * - Rotas /api/auth/* ficam livres (é por elas que se entra).
 * - Lista vazia: ninguém precisa de login (como antes).
 */
export function requireLogin(accessRepo) {
  return (req, res, next) => {
    if (req.path.startsWith('/auth/') || req.path === '/auth') return next();
    if (isLocalRequest(req)) return next();
    if (!accessRepo.loginRequired()) return next();
    const email = readToken(readCookie(req));
    if (email && accessRepo.isAllowed(email)) {
      req.omniUser = email;
      return next();
    }
    res.status(401).json({ error: 'Entre com o seu e-mail para usar o OMNI.', code: 'LOGIN_REQUIRED' });
  };
}
