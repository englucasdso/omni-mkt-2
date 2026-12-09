import { Router } from 'express';
// @ts-ignore - repositório em JavaScript
import { StandardsRepository } from '../repositories/standardsRepository.js';
// @ts-ignore - middleware em JavaScript
import { localOnly, isLocalRequest } from '../middleware/localOnly.js';
// @ts-ignore - middleware em JavaScript
import { exigirPapel, temPapel, papelDaRequisicao } from '../middleware/permissoes.js';

const router = Router();
const repo = new StandardsRepository();

/** Lista os documentos de padrões importados */
router.get('/', (req, res) => {
  res.json({ documentos: repo.list(), podeEditar: temPapel(req, 'editor') });
});

/** Importa um ou mais documentos gerados pelo extrator. Mesma página substitui a anterior. */
router.post('/', exigirPapel('editor'), (req, res) => {
  const body = req.body;
  const raws = Array.isArray(body) ? body : Array.isArray(body?.documentos) ? body.documentos : [body];
  const ok: any[] = [];
  const errors: string[] = [];
  raws.forEach((raw: any, i: number) => {
    try {
      ok.push(repo.normalize(raw));
    } catch (e: any) {
      errors.push(`Arquivo ${i + 1}: ${e.message}`);
    }
  });
  if (ok.length === 0) {
    return res.status(400).json({ error: errors.join(' ') || 'Nenhum documento válido.' });
  }
  const documentos = repo.upsert(ok);
  console.log(`[Padroes] ${ok.length} documento(s) importado(s); total ${documentos.length}.`);
  res.json({ documentos, importados: ok.map((d) => d.title), erros: errors });
});

/** Substitui um documento por um arquivo novo (lápis na lista de documentos) */
router.put('/:id', exigirPapel('editor'), (req, res) => {
  try {
    const doc = repo.normalize(req.body);
    const documentos = repo.replace(String(req.params.id), doc);
    console.log(`[Padroes] Documento substituído por "${doc.title}".`);
    res.json({ documentos, importados: [doc.title], erros: [] });
  } catch (e: any) {
    res.status(400).json({ error: e.message });
  }
});

/** Remove um documento */
router.delete('/:id', exigirPapel('editor'), (req, res) => {
  res.json({ documentos: repo.remove(String(req.params.id)) });
});

export default router;
