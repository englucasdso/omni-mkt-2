import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.OMNI_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'omni-cred-'));
const { proximaVez, fimDeSemana } = await import('../src/services/agendaDiaria.js');
const pend = await import('../src/services/credenciaisPendentes.js');

// Sexta, 18/12/2026, 17:00 de Brasília (20:00 UTC)
const sexta17h = Date.UTC(2026, 11, 18, 20, 0);

test('Agenda: depois das 16h de sexta, a próxima rodada de dia útil é segunda às 8h', () => {
  const p = proximaVez('08:00', sexta17h, true);
  assert.equal(new Date(p).toISOString(), '2026-12-21T11:00:00.000Z');
  assert.equal(fimDeSemana(p), false);
});

test('Agenda: sem "só dias úteis", a próxima é sábado', () => {
  assert.equal(new Date(proximaVez('08:00', sexta17h)).toISOString(), '2026-12-19T11:00:00.000Z');
});

test('Credenciais: pedido de login do Confluence fica gravado, guarda o usuário e nunca a senha', () => {
  assert.equal(pend.situacaoConfluence().pedeLogin, false);
  pend.confluencePediuLogin(new Date('2026-12-18T10:00:00Z'));
  assert.deepEqual(pend.situacaoConfluence(), { pedeLogin: true, desde: '2026-12-18T10:00:00.000Z', usuario: null });
  pend.confluenceEntrou('lucas@bradesco.com.br');
  assert.equal(pend.situacaoConfluence().pedeLogin, false);
  assert.equal(pend.situacaoConfluence().usuario, 'lucas@bradesco.com.br');
  const gravado = fs.readFileSync(path.join(process.env.OMNI_DATA_DIR, 'credenciais-pendentes.json'), 'utf8');
  assert.doesNotMatch(gravado, /senha|pass/i);
});

test('Credenciais: sessão validada por qualquer caminho tira a pendência', () => {
  pend.confluencePediuLogin();
  pend.confluenceOk();
  assert.equal(pend.situacaoConfluence().pedeLogin, false);
});
