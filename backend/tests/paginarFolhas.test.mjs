// PR 88: a cópia do servidor (JavaScript puro) é igual à do frontend (paginar.ts)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { transformSync } from 'esbuild';
import { paginarDocumento } from '../src/services/paginarFolhas.js';

const corpo = (src) => {
  const i = src.indexOf('function paginarDocumento(');
  let d = 0, j = src.indexOf('{', src.indexOf(')', i));
  for (let k = j; k < src.length; k += 1) {
    if (src[k] === '{') d += 1;
    if (src[k] === '}') { d -= 1; if (d === 0) return src.slice(i, k + 1); }
  }
  return '';
};

test('paginarFolhas.js tem a mesma função de frontend/src/components/insights/paginar.ts', () => {
  const ts = fs.readFileSync(new URL('../../frontend/src/components/insights/paginar.ts', import.meta.url), 'utf8');
  const doFrontend = transformSync(corpo(ts), { loader: 'ts', format: 'esm', target: 'es2020' }).code;
  const doServidor = transformSync(paginarDocumento.toString(), { loader: 'js', format: 'esm', target: 'es2020' }).code;
  assert.equal(doServidor.trim(), doFrontend.trim());
});

test('a função não depende de nada de fora (o servidor a manda como texto para a página do PDF)', () => {
  const f = new Function(`return (${paginarDocumento.toString()})`)();
  const doc = { querySelectorAll: () => [] };
  assert.equal(f(doc), 0);
});
