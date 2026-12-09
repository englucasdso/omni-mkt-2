/**
 * Trilhas de leitura. Todos leem e marcam o que já leram (cada um o seu);
 * montar e reorganizar as trilhas só na máquina do servidor.
 */
import { Router, Request } from 'express';
// @ts-ignore - middleware em JavaScript
import { localOnly, isLocalRequest } from '../middleware/localOnly.js';
// @ts-ignore - repositório em JavaScript
import * as trilhas from '../repositories/trilhasRepository.js';
// @ts-ignore - repositório em JavaScript
import { DocumentsRepository } from '../repositories/documentsRepository.js';

const router = Router();
const docs = new DocumentsRepository();

/** Quem está lendo: o e-mail do login; na máquina do servidor, "servidor". */
const usuario = (req: Request) => (req as any).omniUser || (isLocalRequest(req) ? 'servidor' : '');

router.get('/', (req, res) => {
  res.json({ trilhas: trilhas.listarTrilhas(), lidos: trilhas.lidosDe(usuario(req)), podeEditar: isLocalRequest(req) });
});

router.put('/progresso', (req, res) => {
  try {
    const { docId, lido } = req.body || {};
    res.json({ lidos: trilhas.marcarLido(usuario(req), docId, Boolean(lido)) });
  } catch (e: any) {
    res.status(e.status || 400).json({ error: e.message });
  }
});

router.put('/trilha', localOnly, (req, res) => {
  try {
    const { nome, descricao, ordem } = req.body || {};
    res.json({ trilhas: trilhas.definirTrilha(nome, { descricao, ordem }) });
  } catch (e: any) {
    res.status(e.status || 400).json({ error: e.message });
  }
});

router.put('/ordem', localOnly, (req, res) => {
  try {
    const { nome, ids } = req.body || {};
    const lista = docs.ordenarTrilha(nome, ids);
    console.log(`[Trilhas] "${nome}" reorganizada (${lista.length} documentos).`);
    res.json({ documentos: docs.list() });
  } catch (e: any) {
    res.status(400).json({ error: e.message });
  }
});

export default router;
