/**
 * Controle de documentos (Governar). Todos consultam; cadastrar, editar,
 * marcar revisão e excluir só na máquina onde o OMNI está instalado.
 */
import { Router } from 'express';
// @ts-ignore - repositório em JavaScript
import { DocumentsRepository, DOC_AREAS, DOC_TYPES, DOC_PRIORITIES } from '../repositories/documentsRepository.js';
// @ts-ignore - middleware em JavaScript
import { localOnly, isLocalRequest } from '../middleware/localOnly.js';

const router = Router();
const repo = new DocumentsRepository();

router.get('/', (req, res) => {
  try {
    res.json({
      documentos: repo.list(),
      podeEditar: isLocalRequest(req),
      opcoes: { areas: DOC_AREAS, tipos: DOC_TYPES, prioridades: DOC_PRIORITIES },
    });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/', localOnly, (req, res) => {
  try {
    const doc = repo.create(req.body || {});
    console.log(`[Documentos] Cadastrado: "${doc.titulo}".`);
    res.status(201).json({ documento: doc });
  } catch (e: any) {
    res.status(400).json({ error: e.message });
  }
});

router.put('/:id', localOnly, (req, res) => {
  try {
    const doc = repo.update(String(req.params.id), req.body || {});
    console.log(`[Documentos] Editado: "${doc.titulo}".`);
    res.json({ documento: doc });
  } catch (e: any) {
    res.status(e.message === 'Documento não encontrado.' ? 404 : 400).json({ error: e.message });
  }
});

router.post('/:id/revisao', localOnly, (req, res) => {
  try {
    const doc = repo.review(String(req.params.id), req.body || {});
    console.log(`[Documentos] Revisado: "${doc.titulo}" por ${doc.revisado_por}.`);
    res.json({ documento: doc });
  } catch (e: any) {
    res.status(e.message === 'Documento não encontrado.' ? 404 : 400).json({ error: e.message });
  }
});

router.delete('/:id', localOnly, (req, res) => {
  try {
    repo.remove(String(req.params.id));
    res.json({ ok: true });
  } catch (e: any) {
    res.status(404).json({ error: e.message });
  }
});

export default router;
