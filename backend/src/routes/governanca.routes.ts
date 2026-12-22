/**
 * Governança com GA4 e Tag Manager: leitura para todos que entram no OMNI.
 * O login do Google e o proxy são configurados só na máquina do servidor
 * (tela de teste do GA4); aqui só se consulta a base local, que a sincronização
 * (automática uma vez por dia, ou manual dentro da cota do time) mantém em dia. Forçar (?atualizar=1) e
 * sincronizar só valem na máquina do servidor.
 */
import { Router, Request, Response } from 'express';
// @ts-ignore - módulo em JavaScript
// @ts-ignore - middleware em JavaScript
import { exigirPapel, temPapel, papelDaRequisicao, emailDaRequisicao } from '../middleware/permissoes.js';
// @ts-ignore - módulo em JavaScript
import * as gov from '../integrations/ga4/governanca.js';
// @ts-ignore - módulo em JavaScript
import * as depara from '../repositories/deparaRepository.js';
// @ts-ignore - módulo em JavaScript
import * as googleBase from '../repositories/googleBaseRepository.js';
// @ts-ignore - módulo em JavaScript
import * as historicoGa4 from '../repositories/historicoGa4Repository.js';
// @ts-ignore - módulo em JavaScript
import * as sinc from '../integrations/ga4/sincronizacaoGoogle.js';
// @ts-ignore - módulo em JavaScript
import * as time from '../repositories/googleTimeRepository.js';
// @ts-ignore - módulo em JavaScript
import { ApontamentosRepository, PADRAO as PADRAO_APONTAMENTO } from '../services/apontamentos.js';

const apontamentos = new ApontamentosRepository();

const router = Router();

// Sincronização do GA4 e do Tag Manager com a base local: todos veem a situação; só o admin
// dispara na mão (PR 79), sem cota. As automáticas rodam a cada 2 horas nos dias úteis.
router.get('/sincronizacao', (_req, res) => res.json(sinc.situacao()));
router.post('/sincronizar', exigirPapel('admin'), (req, res) => {
  const r = sinc.sincronizar('manual', { quem: emailDaRequisicao(req) || 'máquina do servidor', semCota: true });
  const status = r.iniciada ? 202 : r.codigo === 'cota' ? 429 : 409;
  res.status(status).json({ iniciada: r.iniciada, motivo: r.motivo, codigo: r.codigo, situacao: sinc.situacao() });
});

// Fonte do time: a propriedade e os contêineres que as telas usam para todo mundo; só o admin troca
router.get('/fonte', (_req, res) => res.json({ fonte: time.lerFonte() }));
router.put('/fonte', (req, res) => {
  if (!temPapel(req, 'admin')) return res.status(403).json({ error: 'Só o admin do OMNI troca a fonte do time.' });
  try {
    res.json({ fonte: time.gravarFonte(req.body?.propriedade, req.body?.conteineres, emailDaRequisicao(req)) });
  } catch (e: any) {
    res.status(e.status === 400 ? 400 : 500).json({ error: e.message });
  }
});

// Tudo o que a base tem (todas as propriedades e contêineres), só da base, para a Insights
// A base completa é montada uma vez e reaproveitada até a base local ou o de-para mudarem (PR 68)
let baseGuardada: { chave: string; resposta: any } | null = null;
router.get('/base-completa', (_req, res) => responder(res, 'base completa', async () => {
  const pids: string[] = (googleBase.ler('ga4:propriedades')?.dados?.itens || []).map((p: any) => String(p.id));
  const deparas = Object.fromEntries(pids.map((pid) => [pid, depara.listar(pid)]));
  const ultimaOk = sinc.situacao().ultimaOk;
  const chave = `${googleBase.versao()}|${ultimaOk}|${JSON.stringify(deparas)}`;
  if (baseGuardada?.chave === chave) return baseGuardada.resposta;
  const resposta = { ...gov.baseCompleta((pid: string) => deparas[pid] || {}), sincronizadoEm: ultimaOk };
  baseGuardada = { chave, resposta };
  return resposta;
}));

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
router.get('/ga4/combinacoes', (req, res) => responder(res, 'combinações das telas no GA4', () => gov.combinacoesGa4(req.query.propriedade, opcoes(req))));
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
// PR 84: propriedades do GA4 por produto (todos leem; só o admin muda)
router.get('/apontamentos', (_req, res) => res.json({ ...apontamentos.ler(), padrao: PADRAO_APONTAMENTO }));
router.put('/apontamentos', exigirPapel('admin'), (req, res) => {
  try {
    res.json({ ...apontamentos.salvar(req.body, emailDaRequisicao(req)), padrao: PADRAO_APONTAMENTO });
  } catch (e: any) {
    res.status(500).json({ error: `Não foi possível salvar os apontamentos: ${e?.message || e}` });
  }
});
router.get('/mapa/fontes', (req, res) => responder(res, 'fontes do mapa', () => gov.fontesDoMapa(req.query.ga4, req.query.gtm, opcoes(req))));
router.get('/gtm/historico', (req, res) => responder(res, 'histórico do Tag Manager', () => gov.historicoGtm(req.query.conta, req.query.conteiner, opcoes(req))));
router.get('/gtm/tags', (req, res) => responder(res, 'tags do Tag Manager', () => gov.tagsGtm(req.query.conta, req.query.conteiner, opcoes(req))));

export default router;
