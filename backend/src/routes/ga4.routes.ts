/**
 * Teste da API do GA4: só na máquina do servidor (localhost).
 * Nada daqui é exposto para quem acessa o OMNI pelo IP.
 */
import { Router } from 'express';
// @ts-ignore - módulo em JavaScript
import { localOnly } from '../middleware/localOnly.js';
// @ts-ignore - módulo em JavaScript
import * as ga4 from '../integrations/ga4/ga4Client.js';
// @ts-ignore - módulo em JavaScript
import { sincronizarSeAtrasada } from '../integrations/ga4/sincronizacaoGoogle.js';

const router = Router();
router.use(localOnly);

router.get('/status', (_req, res) => res.json(ga4.status()));

router.post('/proxy', (req, res) => {
  ga4.setProxy(req.body || {});
  // Com a senha informada, a base do GA4/GTM atrasada já começa a sincronizar
  if (req.body?.user) sincronizarSeAtrasada();
  res.json(ga4.status());
});

router.get('/conectar', (req, res) => {
  try {
    const port = req.socket.localPort || 3000;
    res.redirect(ga4.authUrl(`http://127.0.0.1:${port}/api/ga4/retorno`));
  } catch (e: any) {
    res.redirect(`/integracoes/ga4?erro=${encodeURIComponent(e.message)}`);
  }
});

router.get('/retorno', async (req, res) => {
  const { code, state, error } = req.query as Record<string, string>;
  // Volta sempre para localhost, onde a tela do OMNI está aberta
  const back = (q: string) => res.redirect(`http://localhost:${req.socket.localPort || 3000}/integracoes/ga4?${q}`);
  if (error) return back(`erro=${encodeURIComponent(`O Google recusou o login: ${error}`)}`);
  try {
    await ga4.finishAuth(code, state);
    console.log('[GA4] Conectado com o Google.');
    back('conectado=1');
  } catch (e: any) {
    console.error(`[GA4] Falha ao conectar: ${e.message}`);
    back(`erro=${encodeURIComponent(e.message)}`);
  }
});

router.post('/testar', async (req, res) => {
  try {
    const out = await ga4.runTest(req.body?.propriedade);
    console.log(`[GA4] Teste: contas ${out.contas.status}${out.eventos ? `, key events ${out.eventos.status}` : ''} (${out.duracaoMs} ms).`);
    res.json(out);
  } catch (e: any) {
    console.error(`[GA4] Teste falhou na etapa ${e.etapa || '?'}: ${e.message}`);
    res.status(502).json({ error: e.message, etapa: e.etapa || null, status: e.status || null });
  }
});

router.post('/desconectar', (_req, res) => {
  ga4.disconnect();
  res.json(ga4.status());
});

export default router;
