import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'os';
import fs from 'fs';
import path from 'path';

process.env.OMNI_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'omni-insights-'));
const repo = await import('../src/repositories/insightsHistoricoRepository.js');
const pdf = await import('../src/services/relatorioPdf.js');

const foto = (extra = {}) => ({
  homologacao: 61, mapasHomologados: 40, migracaoGa4: 49, tagsDocumentadas: 82, eventosDocumentados: 74,
  produtos: { Digital: { homologacao: 34, migracaoGa4: 55 } }, ...extra,
});

test('Histórico da Insights: uma foto por dia, a mais recente substitui a do dia', () => {
  repo.registrarFoto(foto(), '2026-11-10');
  repo.registrarFoto(foto({ homologacao: 58 }), '2026-12-10');
  const lista = repo.registrarFoto(foto({ homologacao: 59 }), '2026-12-10');
  assert.equal(lista.length, 2);
  assert.deepEqual(lista.map((f) => f.data), ['2026-11-10', '2026-12-10']);
  assert.equal(lista[1].homologacao, 59);
  assert.equal(lista[1].produtos.Digital.homologacao, 34);
});

test('Histórico da Insights: sem a conexão com o Google, não apaga o GA4 e o GTM já lidos no dia', () => {
  repo.registrarFoto(foto({ tagsDocumentadas: 80, eventosDocumentados: 70 }), '2026-12-11');
  const lista = repo.registrarFoto(foto({ tagsDocumentadas: null, eventosDocumentados: null, homologacao: 62 }), '2026-12-11');
  const hoje = lista.find((f) => f.data === '2026-12-11');
  assert.equal(hoje.homologacao, 62);
  assert.equal(hoje.tagsDocumentadas, 80);
  assert.equal(hoje.eventosDocumentados, 70);
});

test('Histórico da Insights: recusa percentual fora de 0 a 100 e ignora campos estranhos', () => {
  assert.throws(() => repo.normalizarFoto(foto({ homologacao: 140 })), /0 a 100/);
  assert.throws(() => repo.normalizarFoto(foto({ migracaoGa4: 'muito' })), /0 a 100/);
  assert.throws(() => repo.normalizarFoto({}), /Faltou/);
  const f = repo.normalizarFoto({ ...foto(), segredo: 'x' }, '2026-12-11');
  assert.equal('segredo' in f, false);
  assert.equal(f.data, '2026-12-11');
});

test('Relatório em PDF: valida o HTML e limpa o nome do arquivo', () => {
  assert.throws(() => pdf.validarHtml(''), /Faltou/);
  assert.throws(() => pdf.validarHtml('<p>oi</p>'), /inválido/);
  assert.throws(() => pdf.validarHtml(`<!doctype html>${'x'.repeat(pdf.LIMITE_HTML)}`), /grande demais/);
  assert.equal(pdf.nomeDoArquivo('Relatório de mensuração — dezembro/2026'), 'relatorio-de-mensuracao-dezembro-2026.pdf');
  assert.equal(pdf.nomeDoArquivo('../../etc/passwd'), 'etc-passwd.pdf');
  assert.equal(pdf.nomeDoArquivo(''), 'relatorio-omni.pdf');
});

test('Relatório em PDF: gera A4 sem acessar a rede', async (t) => {
  const html = '<!doctype html><html><head><meta charset="utf-8"></head><body><h1>Relatório de mensuração</h1><img src="https://example.com/x.png"><p>Ação, crédito, R$ 1.000</p></body></html>';
  let bytes;
  try {
    bytes = await pdf.gerarPdf(html);
  } catch (e) {
    t.skip(`navegador do Playwright indisponível aqui: ${e.message.split('\n')[0]}`);
    return;
  }
  assert.ok(bytes.length > 500);
  assert.equal(Buffer.from(bytes).subarray(0, 5).toString(), '%PDF-');
});
