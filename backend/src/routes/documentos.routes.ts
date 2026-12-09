/**
 * Controle de documentos (Governar). Todos consultam; cadastrar, editar,
 * marcar revisão e excluir só na máquina onde o OMNI está instalado.
 */
import { Router } from 'express';
// @ts-ignore - repositório em JavaScript
import { DocumentsRepository, DOC_AREAS, DOC_TYPES, DOC_PRIORITIES } from '../repositories/documentsRepository.js';
// @ts-ignore - middleware em JavaScript
import { localOnly, isLocalRequest } from '../middleware/localOnly.js';
// @ts-ignore - middleware em JavaScript
import { exigirPapel, temPapel, papelDaRequisicao } from '../middleware/permissoes.js';

// @ts-ignore - repositório em JavaScript
import { StandardsRepository } from '../repositories/standardsRepository.js';
// @ts-ignore - serviço em JavaScript
import { DocumentLibrary } from '../services/documentLibrary.js';

const router = Router();
const repo = new DocumentsRepository();
const library = new DocumentLibrary(repo, new StandardsRepository());

// Conteúdos importados pela antiga Base de padrões ganham cadastro no controle
try {
  const criados = library.ensureFromStandards();
  if (criados > 0) console.log(`[Documentos] ${criados} documento(s) da Base de padrões entraram no controle.`);
} catch (e: any) {
  console.error('[Documentos] Não foi possível juntar a Base de padrões ao controle:', e.message);
}

router.get('/', (req, res) => {
  try {
    res.json({
      documentos: repo.list(),
      podeEditar: temPapel(req, 'editor'),
      opcoes: { areas: DOC_AREAS, tipos: DOC_TYPES, prioridades: DOC_PRIORITIES },
    });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/', exigirPapel('editor'), (req, res) => {
  try {
    const doc = repo.create(req.body || {});
    console.log(`[Documentos] Cadastrado: "${doc.titulo}".`);
    res.status(201).json({ documento: doc });
  } catch (e: any) {
    res.status(400).json({ error: e.message });
  }
});

router.put('/:id', exigirPapel('editor'), (req, res) => {
  try {
    const doc = repo.update(String(req.params.id), req.body || {});
    console.log(`[Documentos] Editado: "${doc.titulo}".`);
    res.json({ documento: doc });
  } catch (e: any) {
    res.status(e.message === 'Documento não encontrado.' ? 404 : 400).json({ error: e.message });
  }
});

/**
 * Importa arquivos do extrator do Confluence. Reconhece o documento pelo link:
 * atualiza o cadastro existente ou cria um novo. `alvo` = só aquele documento;
 * `simular` = mostra o que faria, sem gravar.
 */
router.post('/importar', exigirPapel('editor'), (req, res) => {
  try {
    const body = req.body || {};
    const raws = Array.isArray(body.arquivos) ? body.arquivos : [];
    if (raws.length === 0) return res.status(400).json({ error: 'Escolha ao menos um arquivo do extrator.' });
    const r = library.importar({ raws, alvo: String(body.alvo || ''), simular: Boolean(body.simular) });
    if (!body.simular) {
      const ok = r.plano.filter((p: any) => p.acao !== 'erro').length;
      console.log(`[Documentos] Importação: ${ok} de ${r.plano.length} arquivo(s).`);
    }
    res.json(r);
  } catch (e: any) {
    res.status(e.message === 'Documento não encontrado.' ? 404 : 400).json({ error: e.message });
  }
});

router.post('/:id/revisao', exigirPapel('editor'), (req, res) => {
  try {
    const doc = repo.review(String(req.params.id), req.body || {});
    console.log(`[Documentos] Revisado: "${doc.titulo}" por ${doc.revisado_por}.`);
    res.json({ documento: doc });
  } catch (e: any) {
    res.status(e.message === 'Documento não encontrado.' ? 404 : 400).json({ error: e.message });
  }
});

router.delete('/:id', exigirPapel('editor'), (req, res) => {
  try {
    library.remove(String(req.params.id));
    res.json({ ok: true });
  } catch (e: any) {
    res.status(404).json({ error: e.message });
  }
});

export default router;
