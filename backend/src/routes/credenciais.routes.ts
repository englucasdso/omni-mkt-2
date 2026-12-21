/**
 * PR 79: credenciais informadas pelo admin de qualquer computador (sem entrar na VDI).
 * - GET  /api/credenciais/pendencias       o que está parado por falta de acesso (só admin)
 * - POST /api/credenciais/confluence       usuário e senha da Microsoft para o Chrome da VDI
 * - POST /api/credenciais/confluence/codigo   código do autenticador, quando a Microsoft pede
 * - POST /api/credenciais/confluence/aguardar espera a aprovação no celular
 * - POST /api/credenciais/proxy            usuário e senha do proxy (GA4 e GTM)
 * A senha nunca vai para o log nem para disco. Depois de entrar, a atualização que ficou para trás roda na hora.
 */
import { Router } from 'express';
// @ts-ignore - middleware em JavaScript
import { exigirPapel, emailDaRequisicao } from '../middleware/permissoes.js';
// @ts-ignore - módulo em JavaScript
import * as pendentes from '../services/credenciaisPendentes.js';
// @ts-ignore - módulo em JavaScript
import * as login from '../integrations/confluence/loginRemoto.js';
// @ts-ignore - módulo em JavaScript
import { status as statusGoogle, setCredencialProxy } from '../integrations/ga4/ga4Client.js';
// @ts-ignore - módulo em JavaScript
import { sincronizarSeAtrasada } from '../integrations/ga4/sincronizacaoGoogle.js';
// @ts-ignore - módulo em JavaScript
import { rodarSeAtrasada as confluenceSeAtrasado } from '../services/confluenceAutomatico.js';

const router = Router();
router.use(exigirPapel('admin'));

const texto = (v: unknown, max = 200) => (typeof v === 'string' ? v.slice(0, max) : '');

router.get('/pendencias', (_req, res) => {
  const g = statusGoogle();
  res.json({
    confluence: pendentes.situacaoConfluence(),
    proxy: { falta: Boolean(g.clienteEncontrado && g.conectado && g.proxyPedeCredencial), usuario: pendentes.usuarioProxy() },
  });
});

// Depois de entrar, a atualização perdida roda na hora (em segundo plano)
const depoisDeEntrar = (r: { ok: boolean }) => {
  if (r.ok) setTimeout(() => { confluenceSeAtrasado(); }, 1000);
  return r;
};

router.post('/confluence', async (req, res) => {
  const usuario = texto(req.body?.usuario).trim();
  const senha = texto(req.body?.senha, 500);
  if (!usuario || !senha) return res.status(400).json({ ok: false, mensagem: 'Informe o usuário e a senha.' });
  console.log(`[Login remoto] Pedido de ${emailDaRequisicao(req) || 'admin'}.`);
  res.json(depoisDeEntrar(await login.entrar(usuario, senha)));
});

router.post('/confluence/codigo', async (req, res) => {
  const codigo = texto(req.body?.codigo, 20).trim();
  if (!codigo) return res.status(400).json({ ok: false, mensagem: 'Informe o código.' });
  res.json(depoisDeEntrar(await login.enviarCodigo(codigo)));
});

router.post('/confluence/aguardar', async (_req, res) => {
  res.json(depoisDeEntrar(await login.aguardarAprovacao()));
});

router.post('/proxy', (req, res) => {
  const usuario = texto(req.body?.usuario).trim();
  const senha = texto(req.body?.senha, 500);
  if (!usuario || !senha) return res.status(400).json({ ok: false, mensagem: 'Informe o usuário e a senha.' });
  setCredencialProxy(usuario, senha);
  pendentes.guardarUsuarioProxy(usuario);
  console.log(`[Proxy] Usuário e senha informados por ${emailDaRequisicao(req) || 'admin'} (ficam só em memória).`);
  sincronizarSeAtrasada();
  res.json({ ok: true });
});

export default router;
