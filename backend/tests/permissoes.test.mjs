import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'os';
import fs from 'fs';
import path from 'path';

const { AccessRepository, nivelDo } = await import('../src/auth/accessRepository.js');

test('Papéis: novo e-mail entra como leitor; admin pode trocar o papel', () => {
  const arq = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'omni-papel-')), 'acessos.json');
  const repo = new AccessRepository(arq);
  repo.add({ email: 'carol@bradesco.com.br', nome: 'Carol' });
  assert.equal(repo.papelDe('carol@bradesco.com.br'), 'leitor');
  repo.definirPapel('carol@bradesco.com.br', 'editor');
  assert.equal(repo.papelDe('CAROL@bradesco.com.br'), 'editor');
  assert.equal(repo.papelDe('outro@bradesco.com.br'), 'leitor');
  assert.throws(() => repo.definirPapel('carol@bradesco.com.br', 'dono'));
  assert.ok(nivelDo('admin') > nivelDo('editor') && nivelDo('editor') > nivelDo('leitor'));
});
