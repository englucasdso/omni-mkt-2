/**
 * Governança com GA4 e Tag Manager: leitura para todos que entram no OMNI.
 * O login do Google e o proxy são configurados só na máquina do servidor
 * (tela de teste do GA4); aqui só se consulta a base local, que a sincronização
 * (manual ou a cada poucas horas) mantém em dia. Forçar (?atualizar=1) e
 * sincronizar só valem na máquina do servidor.
 */
import { Router, Request, Response } from 'express';
// @ts-ignore - módulo em JavaScript
// @ts-ignore - middleware em JavaScript
import { exigirPapel, temPapel, papelDaRequisicao } from '../middleware/permissoes.js';
// @ts-ignore - módulo em JavaScript
import * as gov from '../integrations/ga4/governanca.js';
// @ts-ignore - módulo em JavaScript
import * as depara from '../repositories/deparaRepository.js';
// @ts-ignore - módulo em JavaScript
import * as historicoGa4 from '../repositories/historicoGa4Repository.js';
// @ts-ignore - módulo em JavaScript
import * as sinc from '../integrations/ga4/sincronizacaoGoogle.js';

const router = Router();

// Sincronização do GA4 e do Tag Manager com a base local: todos veem a situação; só o admin dispara
router.get('/sincronizacao', (_req, res) => res.json(sinc.situacao()));
router.post('/sincronizar', (req, res) => {
  if (!temPapel(req, 'admin')) return res.status(403).json({ error: 'Só a máquina do servidor sincroniza o GA4 e o Tag Manager.' });
  const r = sinc.sincronizar('manual');
  res.status(r.iniciada ? 202 : 409).json({ ...r, situacao: sinc.situacao() });
});

const opcoes = (req: Request) => ({ atualizar: req.query.atualizar === '1' && temPapel(req, 'admin') });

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

// Histórico do GA4: o que foi guardado na última sincronização; sem nada guardado, lê agora.
router.get('/ga4/historico', (req, res) => responder(res, 'histórico do GA4', async () => {
  const pid = String(req.query.propriedade || '').replace(/\D/g, '');
  const guardado = historicoGa4.obter(pid);
  if (pid && guardado && !opcoes(req).atualizar) return { propriedade: pid, ...semFoto(guardado) };
  const salvo = await sinc.atualizarHistoricoGa4(pid);
  return { propriedade: pid, ...semFoto(salvo), regrasLidas: salvo.regrasLidas };
}));
function semFoto(h: any) {
  const conversoes = (h.foto || []).filter((i: any) => i.tipo === 'conversao' && i.criadoEm).map((i: any) => ({ nome: i.nome, criadoEm: i.criadoEm }));
  const total = (t: string) => (h.foto || []).filter((i: any) => i.tipo === t).length;
  return { desde: h.desde, lidoEm: h.lidoEm, mudancas: h.mudancas || [], conversoes, totais: { conversao: total('conversao'), dimensao: total('dimensao'), metrica: total('metrica'), regra: total('regra') } };
}

// De-para manual evento → mapa: todos leem; só a máquina do servidor altera
router.get('/depara', (req, res) => responder(res, 'de-para', async () => ({ vinculos: depara.listar(req.query.propriedade) })));
router.put('/depara', (req, res) => {
  if (!temPapel(req, 'admin')) return res.status(403).json({ error: 'Só o admin do OMNI pode alterar o de-para.' });
  const { propriedade, evento, mapaId, tela, ligar } = req.body || {};
  return responder(res, 'de-para', async () => ({ vinculos: depara.definir(propriedade, evento, mapaId, tela, Boolean(ligar)) }));
});

router.get('/gtm/conteineres', (req, res) => responder(res, 'contêineres do Tag Manager', () => gov.conteineresGtm(opcoes(req))));
// Relação GA4 ↔ GTM pelos mapas: o corpo leva o cabeçalho de cada mapa ({ id, ga4, gtm })
router.post('/relacao', (req, res) => responder(res, 'relação GA4 e GTM', () => gov.relacaoMapas(req.body?.mapas, opcoes(req))));
// Fontes de um mapa: o GA4 e o GTM que o cabeçalho do mapa aponta
router.get('/mapa/fontes', (req, res) => responder(res, 'fontes do mapa', () => gov.fontesDoMapa(req.query.ga4, req.query.gtm, opcoes(req))));
router.get('/gtm/historico', (req, res) => responder(res, 'histórico do Tag Manager', () => gov.historicoGtm(req.query.conta, req.query.conteiner, opcoes(req))));
router.get('/gtm/tags', (req, res) => responder(res, 'tags do Tag Manager', () => gov.tagsGtm(req.query.conta, req.query.conteiner, opcoes(req))));

export default router;
