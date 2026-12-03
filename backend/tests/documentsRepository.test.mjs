// Regressão: controle de documentos (cadastro, validação, revisão com histórico, exclusão).
// Rodar com: node --test backend/tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { DocumentsRepository } from '../src/repositories/documentsRepository.js';

const tmpRepo = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'omni-docs-'));
  return new DocumentsRepository(path.join(dir, 'documentos.json'));
};

test('cadastra com padrões e acentuação preservada', () => {
  const repo = tmpRepo();
  const doc = repo.create({ titulo: 'Padronizações & Taxonomia', link: 'https://confluence.exemplo/x', dono: 'João Conceição', ultima_revisao: '2026-06-12' });
  assert.equal(doc.titulo, 'Padronizações & Taxonomia');
  assert.equal(doc.dono, 'João Conceição');
  assert.equal(doc.area, 'MarTech');
  assert.equal(doc.tipo, 'Guia');
  assert.equal(doc.prioridade, 'Normal');
  assert.equal(doc.ciclo_dias, 90);
  assert.equal(repo.list().length, 1);
});

test('recusa dados inválidos com motivo claro', () => {
  const repo = tmpRepo();
  assert.throws(() => repo.create({ titulo: '' }), /nome do documento/);
  assert.throws(() => repo.create({ titulo: 'X', link: 'confluence/x' }), /http/);
  assert.throws(() => repo.create({ titulo: 'X', tipo: 'Outro' }), /Tipo/);
  assert.throws(() => repo.create({ titulo: 'X', ciclo_dias: 3 }), /Ciclo/);
  assert.throws(() => repo.create({ titulo: 'X', ultima_revisao: '2999-01-01' }), /futuro/);
  assert.equal(repo.list().length, 0);
});

test('revisão grava quem e quando, e guarda histórico', () => {
  const repo = tmpRepo();
  const doc = repo.create({ titulo: 'Guia', ultima_revisao: '2026-01-10', revisado_por: 'Ana' });
  const r1 = repo.review(doc.id, { por: 'Lucas', data: '2026-03-01' });
  assert.equal(r1.ultima_revisao, '2026-03-01');
  assert.equal(r1.revisado_por, 'Lucas');
  assert.deepEqual(r1.historico.map((h) => h.por), ['Lucas', 'Ana']);
  assert.throws(() => repo.review(doc.id, { por: '' }), /quem revisou/);
});

test('edição mantém id, criação e histórico', () => {
  const repo = tmpRepo();
  const doc = repo.create({ titulo: 'Antigo', revisado_por: 'Ana', ultima_revisao: '2026-01-10' });
  const upd = repo.update(doc.id, { titulo: 'Novo nome', prioridade: 'Alta' });
  assert.equal(upd.id, doc.id);
  assert.equal(upd.criado_em, doc.criado_em);
  assert.equal(upd.titulo, 'Novo nome');
  assert.equal(upd.ultima_revisao, '2026-01-10');
  assert.equal(upd.historico.length, 1);
});

test('exclusão remove só o documento pedido', () => {
  const repo = tmpRepo();
  const a = repo.create({ titulo: 'A' });
  repo.create({ titulo: 'B' });
  repo.remove(a.id);
  assert.deepEqual(repo.list().map((d) => d.titulo), ['B']);
  assert.throws(() => repo.remove('nao-existe'), /não encontrado/);
});
