// PR 86: a árvore avisa quantas páginas já apareceram (o aviso do canto mostra enquanto o total não existe)
import test from 'node:test';
import assert from 'node:assert/strict';
import { TreeCrawler } from '../src/integrations/confluence/treeCrawler.js';

test('discover chama onEncontrada a cada página encontrada, com a contagem acumulada', async () => {
  const c = new TreeCrawler({}, 1, 'https://exemplo');
  c.crawl = async (_root, fn, _max, _opts) => { for (let i = 0; i < 25; i += 1) await fn({ id: String(i) }, true, 3, 'pai', []); };
  const vistos = [];
  const paginas = await c.discover('1', null, { onEncontrada: (n) => vistos.push(n) });
  assert.equal(paginas.length, 25);
  assert.deepEqual(vistos, Array.from({ length: 25 }, (_, i) => i + 1));
});

test('discover sem onEncontrada continua funcionando', async () => {
  const c = new TreeCrawler({}, 1, 'https://exemplo');
  c.crawl = async (_root, fn) => { await fn({ id: 'a' }, true, 3, 'pai', []); };
  assert.equal((await c.discover('1')).length, 1);
});
