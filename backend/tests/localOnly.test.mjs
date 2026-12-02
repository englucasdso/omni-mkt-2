// Regressão: atualizar/cancelar a sincronização só na máquina do servidor.
// Rodar com: node --test backend/tests/localOnly.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { isLocalRequest, localOnly } from '../src/middleware/localOnly.js';

const req = (address, extra = {}) => ({ socket: { remoteAddress: address }, method: 'POST', originalUrl: '/api/update-inventory', ...extra });

function run(address, extra) {
  let nextCalled = false; let status = null; let body = null;
  const res = { status(c) { status = c; return this; }, json(b) { body = b; return this; } };
  localOnly(req(address, extra), res, () => { nextCalled = true; });
  return { nextCalled, status, body };
}

test('aceita pedidos da própria máquina (IPv4, IPv6 e IPv4 mapeado)', () => {
  for (const a of ['127.0.0.1', '::1', '::ffff:127.0.0.1']) {
    assert.equal(isLocalRequest(req(a)), true, a);
    assert.equal(run(a).nextCalled, true, a);
  }
});

test('recusa pedidos da rede com 403 e código próprio', () => {
  const r = run('10.212.47.15');
  assert.equal(r.nextCalled, false);
  assert.equal(r.status, 403);
  assert.equal(r.body.code, 'SYNC_LOCAL_ONLY');
});

test('ignora cabeçalho X-Forwarded-For forjado', () => {
  const r = run('10.212.47.15', { headers: { 'x-forwarded-for': '127.0.0.1' } });
  assert.equal(r.nextCalled, false);
  assert.equal(r.status, 403);
});

test('sem endereço conhecido, recusa', () => {
  assert.equal(isLocalRequest({}), false);
  assert.equal(isLocalRequest(undefined), false);
});
