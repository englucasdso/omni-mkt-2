/**
 * PR 82: uso do OMNI.
 * - POST /api/uso   o navegador manda o que a pessoa abriu (telas, mapas, buscas, exportações)
 * - GET  /api/uso   resumo por pessoa e sessões (só admin)
 */
import { Router } from 'express';
// @ts-ignore - módulo em JavaScript
import { exigirPapel, emailDaRequisicao } from '../middleware/permissoes.js';
// @ts-ignore - módulo em JavaScript
import { UsoRepository, limparEvento, resumirUso } from '../services/usoRepository.js';
import { accessRepo } from './auth.routes';

const router = Router();
export const usoRepo = new UsoRepository();
try { usoRepo.podar(); } catch (e: any) { console.warn('[Uso] Não deu para podar o registro antigo:', e?.message); }
setInterval(() => { try { usoRepo.podar(); } catch { /* tenta de novo amanhã */ } }, 24 * 60 * 60 * 1000).unref();

router.post('/', (req, res) => {
  const lista = Array.isArray(req.body?.eventos) ? req.body.eventos.slice(0, 50) : [];
  const email = emailDaRequisicao(req) || 'máquina do servidor';
  const eventos = lista.map((e: unknown) => limparEvento(e, email)).filter(Boolean);
  try {
    usoRepo.registrar(eventos);
  } catch (e: any) {
    console.warn('[Uso] Não gravou o uso:', e?.message);
  }
  res.status(204).end();
});

router.get('/', exigirPapel('admin'), (_req, res) => {
  const dados = accessRepo.read();
  const nomes: Record<string, { nome: string; papel: string }> = {};
  for (const x of dados.emails || []) nomes[x.email] = { nome: x.nome || '', papel: x.papel || 'leitor' };
  res.json(resumirUso(usoRepo.ler(), accessRepo.recent(500), nomes));
});

export default router;
