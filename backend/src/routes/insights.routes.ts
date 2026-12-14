/**
 * Insights: histórico diário dos indicadores e relatórios em PDF
 * (os da Insights e o PDF do mapa, que usa o mesmo gerador).
 * Todos que entram no OMNI leem e exportam; a foto do dia é a mesma para todos.
 */
import { Router } from 'express';
// @ts-ignore - repositório em JavaScript
import { listarFotos, registrarFoto } from '../repositories/insightsHistoricoRepository.js';
// @ts-ignore - serviço em JavaScript
import { gerarPdf, nomeDoArquivo } from '../services/relatorioPdf.js';

const router = Router();

router.get('/historico', (_req, res) => {
  res.json({ fotos: listarFotos() });
});

router.put('/historico', (req, res) => {
  try {
    res.json({ fotos: registrarFoto(req.body || {}) });
  } catch (e: any) {
    res.status(e.status || 400).json({ error: e.message });
  }
});

/** Um relatório por vez: o PDF abre um navegador e não deve empilhar. */
let gerando = false;

router.post('/relatorio.pdf', async (req, res) => {
  if (gerando) return res.status(429).json({ error: 'Já tem um relatório sendo gerado. Tente de novo em alguns segundos.' });
  gerando = true;
  const inicio = Date.now();
  try {
    const { html, nome, rodape } = req.body || {};
    const pdf = await gerarPdf(html, { rodape: typeof rodape === 'string' ? rodape : '' });
    const arquivo = nomeDoArquivo(nome);
    console.log(`[Relatórios] ${arquivo} gerado em ${Date.now() - inicio} ms.`);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${arquivo}"`);
    res.send(Buffer.from(pdf));
  } catch (e: any) {
    const status = e.status || 500;
    if (status >= 500) console.error('[Relatórios] Falha ao gerar o PDF:', e?.message || e);
    res.status(status).json({ error: status >= 500 ? 'Não foi possível gerar o PDF no servidor.' : e.message });
  } finally {
    gerando = false;
  }
});

export default router;
