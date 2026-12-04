/**
 * Prints das telas guardados pelo OMNI (baixados na sincronização).
 * GET /api/prints?caminho=/download/attachments/... → a imagem, ou 404 se ainda não foi baixada.
 */
import { Router } from 'express';
import fs from 'fs';
// @ts-ignore - módulo em JavaScript
import { printFilePath } from '../integrations/confluence/printStore.js';

const router = Router();

router.get('/', (req, res) => {
  const file = printFilePath(String(req.query.caminho || ''));
  if (!file) return res.status(400).json({ error: 'Caminho de print inválido.' });
  if (!fs.existsSync(file)) return res.status(404).json({ error: 'Print ainda não baixado. Rode a atualização do Confluence.' });
  res.setHeader('Content-Type', 'image/webp');
  res.setHeader('Cache-Control', 'private, max-age=604800, immutable');
  fs.createReadStream(file).pipe(res);
});

export default router;
