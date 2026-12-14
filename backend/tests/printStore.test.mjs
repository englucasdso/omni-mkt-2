// Regressão: prints das telas baixados de dentro do Confluence e guardados no OMNI.
// Rodar com: node --test backend/tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { normalizePrintPath, printFileName, collectPrintPaths, downloadPrints, printFilePath } from '../src/integrations/confluence/printStore.js';

const P = '/download/attachments/3416786949/image-2026-10-23_15-29-30.png?version=1&modificationDate=1793035074000&api=v2';

test('aceita só anexos do Confluence; link absoluto e relativo dão o mesmo arquivo', () => {
  assert.equal(normalizePrintPath(P), P);
  assert.equal(normalizePrintPath(`https://confluence.bradesco.com.br:8443${P}`), P);
  assert.equal(normalizePrintPath(P.replace(/&/g, '&amp;')), P);
  assert.equal(normalizePrintPath('/images/icons/emoticons/15-24-7.png'), '');
  assert.equal(normalizePrintPath('../../etc/passwd'), '');
  assert.equal(printFileName(P), printFileName(`https://confluence.bradesco.com.br:8443${P}`));
  assert.match(printFileName(P), /^[a-f0-9]{24}\.webp$/);
  assert.notEqual(printFileName(P), printFileName(P.replace('version=1', 'version=2')), 'print alterado baixa de novo');
});

test('junta os prints dos mapas sem repetir', () => {
  const rows = [{ screens: [{ image_name: P }, { image_name: P }, { image_name: '' }] }, { screens: [{ image_name: '/download/attachments/1/b.png' }] }];
  assert.deepEqual(collectPrintPaths(rows), [P, '/download/attachments/1/b.png']);
});

test('baixa só o que falta e conta falhas sem quebrar', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'omni-prints-'));
  const ja = '/download/attachments/1/ja.png';
  fs.writeFileSync(printFilePath(ja, dir), 'x');
  const pedidos = [];
  const page = {
    isClosed: () => false,
    evaluate: async (_fn, { urls }) => {
      pedidos.push(...urls);
      return urls.map((u) => (u.includes('erro') ? { url: u, error: 'HTTP 404' } : { url: u, data: Buffer.from('webp').toString('base64') }));
    },
  };
  const r = await downloadPrints(page, [ja, P, '/download/attachments/1/erro.png'], { dir });
  assert.deepEqual(pedidos, [P, '/download/attachments/1/erro.png'], 'não pede de novo o que já tem');
  assert.equal(r.existing, 1);
  assert.equal(r.downloaded, 1);
  assert.equal(r.failed, 1);
  assert.equal(fs.readFileSync(printFilePath(P, dir), 'utf8'), 'webp');
});

test('limpeza apaga só prints sem uso e restos de gravação', async () => {
  const { cleanupPrints, printPathsInSavedInventories } = await import('../src/integrations/confluence/printStore.js');
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'omni-clean-'));
  const dir = path.join(base, 'prints');
  fs.mkdirSync(dir);
  const usado = '/download/attachments/1/usado.png?version=2';
  const doOutroEspaco = '/download/attachments/2/be.png?version=1';
  const antigo = '/download/attachments/1/usado.png?version=1';
  for (const p of [usado, doOutroEspaco, antigo]) fs.writeFileSync(printFilePath(p, dir), 'x');
  fs.writeFileSync(path.join(dir, 'abc.webp.tmp.123'), 'x');
  fs.writeFileSync(path.join(dir, 'leiame.txt'), 'não é print');
  fs.writeFileSync(path.join(base, 'inventario.json'), JSON.stringify([{ screens: [{ image_name: usado }] }]));
  fs.writeFileSync(path.join(base, 'inventario-be.json'), JSON.stringify([{ screens: [{ image_name: doOutroEspaco }] }]));

  const keep = printPathsInSavedInventories(base);
  assert.equal(keep.length, 2, 'olha Salla e BE');
  assert.equal(cleanupPrints(keep, dir), 2);
  assert.ok(fs.existsSync(printFilePath(usado, dir)));
  assert.ok(fs.existsSync(printFilePath(doOutroEspaco, dir)), 'print do outro espaço fica');
  assert.ok(!fs.existsSync(printFilePath(antigo, dir)), 'versão antiga sai');
  assert.ok(fs.existsSync(path.join(dir, 'leiame.txt')), 'arquivo que não é print fica');
});

test('inventário ilegível impede a limpeza', async () => {
  const { printPathsInSavedInventories } = await import('../src/integrations/confluence/printStore.js');
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'omni-clean-'));
  fs.writeFileSync(path.join(base, 'inventario.json'), '{quebrado');
  assert.equal(printPathsInSavedInventories(base), null);
});

test('A imagem da evidência da homologação também é baixada (junto com o print da tela)', async () => {
  const { collectPrintPaths } = await import('../src/integrations/confluence/printStore.js');
  const paths = collectPrintPaths([{ screens: [{ image_name: '/download/attachments/9/tela.png', evidence_image: '/download/attachments/9/evidencia.png' }] }]);
  assert.equal(paths.length, 2);
  assert.ok(paths.some((p) => p.includes('evidencia')));
});
