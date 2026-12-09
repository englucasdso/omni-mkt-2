/**
 * Governança com GA4 e Tag Manager: leitura para todos que entram no OMNI.
 * O login do Google e o proxy são configurados só na máquina do servidor
 * (tela de teste do GA4); aqui só se consulta, com resposta guardada por 30 min.
 * Forçar a atualização (?atualizar=1) só vale na máquina do servidor.
 */
import { Router, Request, Response } from 'express';
// @ts-ignore - módulo em JavaScript
import { isLocalRequest } from '../middleware/localOnly.js';
// @ts-ignore - módulo em JavaScript
import * as gov from '../integrations/ga4/governanca.js';
// @ts-ignore - módulo em JavaScript
import * as depara from '../repositories/deparaRepository.js';

const router = Router();

const opcoes = (req: Request) => ({ atualizar: req.query.atualizar === '1' && isLocalRequest(req) });

async function responder(res: Response, rotulo: string, fn: () => Promise<unknown>) {
  try {
    res.json(await fn());
  } catch (e: any) {
    console.error(`[Governança] ${rotulo}: ${e.message}`);
    const status = e.status === 400 ? 400 : 503;
    res.status(status).json({ error: e.message, etapa: e.etapa || null });
  }
}

router.get('/ga4/propriedades', (req, res) => responder(res, 'propriedades do GA4', () => gov.propriedadesGa4(opcoes(req))));
router.get('/ga4/eventos', (req, res) => responder(res, 'eventos do GA4', () => gov.eventosGa4(req.query.propriedade, opcoes(req))));
router.get('/ga4/regras', (req, res) => responder(res, 'regras de criar evento do GA4', () => gov.regrasGa4(req.query.propriedade, opcoes(req))));
router.get('/ga4/dimensoes', (req, res) => responder(res, 'dimensões do GA4', () => gov.dimensoesGa4(req.query.propriedade, opcoes(req))));

// De-para manual evento → mapa: todos leem; só a máquina do servidor altera
router.get('/depara', (req, res) => responder(res, 'de-para', async () => ({ vinculos: depara.listar(req.query.propriedade) })));
router.put('/depara', (req, res) => {
  if (!isLocalRequest(req)) return res.status(403).json({ error: 'O de-para só pode ser alterado na máquina do servidor.' });
  const { propriedade, evento, mapaId, tela, ligar } = req.body || {};
  return responder(res, 'de-para', async () => ({ vinculos: depara.definir(propriedade, evento, mapaId, tela, Boolean(ligar)) }));
});

router.get('/gtm/conteineres', (req, res) => responder(res, 'contêineres do Tag Manager', () => gov.conteineresGtm(opcoes(req))));
router.get('/gtm/tags', (req, res) => responder(res, 'tags do Tag Manager', () => gov.tagsGtm(req.query.conta, req.query.conteiner, opcoes(req))));

export default router;
