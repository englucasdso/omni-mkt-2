// Regressão: documentos entram pelo arquivo do extrator, são reconhecidos pelo link
// e atualizam o controle sem voltar a data de revisão para trás.
// Rodar com: node --test backend/tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { DocumentsRepository } from '../src/repositories/documentsRepository.js';
import { StandardsRepository } from '../src/repositories/standardsRepository.js';
import { DocumentLibrary, pageKey, parseMetaDate, cleanPeople, guessType } from '../src/services/documentLibrary.js';

const setup = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'omni-lib-'));
  const docs = new DocumentsRepository(path.join(dir, 'documentos.json'));
  const standards = new StandardsRepository(path.join(dir, 'padroes.json'));
  return { docs, standards, lib: new DocumentLibrary(docs, standards) };
};
const URL_A = 'https://confluence.bradesco.com.br:8443/pages/viewpage.action?pageId=111';
const raw = (over = {}) => ({
  source: 'confluence', version: 1,
  title: '[Padrões & Taxonomia] - APP Nativo', url: URL_A,
  meta: { 'Data da Revisão': '16 de mar. de 2026', 'Revisado por': '@KEVIN TESTE', 'Status do Documento': 'CONCLUÍDO' },
  blocks: [{ type: 'paragraph', text: 'Conteúdo com acentuação: contratação.' }],
  ...over,
});

test('chave da página pelo pageId, em qualquer formato de link', () => {
  assert.equal(pageKey(URL_A), 'page:111');
  assert.equal(pageKey('https://confluence.x/spaces/M/pages/111/Titulo'), 'page:111');
  assert.equal(pageKey('file:///tmp/a.html'), '');
});

test('datas e nomes do quadro do Confluence', () => {
  assert.equal(parseMetaDate('16 de mar. de 2026'), '2026-03-16');
  assert.equal(parseMetaDate('03/12/2025'), '2025-12-03');
  assert.equal(parseMetaDate('31 de dez. de 2999'), '', 'futuro não vale');
  assert.equal(parseMetaDate(''), '');
  assert.equal(cleanPeople('@KEVIN TESTE @CAROLINE TESTE'), 'Kevin Teste, Caroline Teste');
  assert.equal(guessType('[Padrões & Taxonomia] - Web'), 'Padrão');
  assert.equal(guessType('Processo de homologação'), 'Processo');
});

test('arquivo novo cria o cadastro já preenchido e guarda o conteúdo', () => {
  const { docs, standards, lib } = setup();
  const sim = lib.importar({ raws: [raw()], simular: true });
  assert.equal(sim.plano[0].acao, 'criar');
  assert.equal(docs.list().length, 0, 'simular não grava');

  lib.importar({ raws: [raw()] });
  const [d] = docs.list();
  assert.equal(d.titulo, '[Padrões & Taxonomia] - APP Nativo');
  assert.equal(d.tipo, 'Padrão');
  assert.equal(d.ultima_revisao, '2026-03-16');
  assert.equal(d.revisado_por, 'Kevin Teste');
  assert.equal(d.status_confluence, 'CONCLUÍDO');
  assert.equal(d.link, URL_A);
  assert.equal(standards.list().length, 1);
  assert.equal(d.conteudo_id, standards.list()[0].id);
  assert.match(standards.list()[0].blocks[0].text, /contratação/);
});

test('mesmo link atualiza o cadastro existente; revisão nunca volta para trás', () => {
  const { docs, lib } = setup();
  const d = docs.create({ titulo: 'APP Nativo (nome no OMNI)', link: URL_A, dono: 'Lucas', ultima_revisao: '2026-09-01', revisado_por: 'Lucas', trilha: 'Tagueamento', posicao: 2 });
  const r = lib.importar({ raws: [raw()] });
  assert.equal(r.plano[0].acao, 'atualizar');
  const [u] = docs.list();
  assert.equal(u.id, d.id);
  assert.equal(u.titulo, 'APP Nativo (nome no OMNI)', 'nome do cadastro fica');
  assert.equal(u.ultima_revisao, '2026-09-01', 'Confluence mais antigo não volta a data');
  assert.equal(u.revisado_por, 'Lucas');
  assert.equal(u.trilha, 'Tagueamento');
  assert.equal(u.posicao, 2);
  assert.ok(u.conteudo_id);

  lib.importar({ raws: [raw({ meta: { 'Data da Revisão': '20/11/2026', 'Revisado por': '@ANA' } })] });
  const [v] = docs.list();
  assert.equal(v.ultima_revisao, '2026-11-20');
  assert.equal(v.revisado_por, 'Ana');
  assert.equal(v.historico[0].data, '2026-11-20');
});

test('Subir num documento recusa arquivo de outra página', () => {
  const { docs, lib } = setup();
  const a = docs.create({ titulo: 'A', link: URL_A });
  docs.create({ titulo: 'B', link: 'https://confluence.x/pages/viewpage.action?pageId=222' });
  const r = lib.importar({ raws: [raw({ url: 'https://confluence.x/pages/viewpage.action?pageId=222' })], alvo: a.id });
  assert.equal(r.plano[0].acao, 'erro');
  assert.match(r.plano[0].motivo, /outro documento/);
  assert.equal(docs.list().find((d) => d.id === a.id).conteudo_id, '');
});

test('Subir em documento sem link liga o arquivo e preenche o link', () => {
  const { docs, lib } = setup();
  const a = docs.create({ titulo: 'Processo de homologação' });
  lib.importar({ raws: [raw({ title: 'Processo de homologação' })], alvo: a.id });
  const [u] = docs.list();
  assert.equal(u.link, URL_A);
  assert.ok(u.conteudo_id);
});

test('conteúdo da antiga Base de padrões ganha cadastro uma vez só', () => {
  const { docs, standards, lib } = setup();
  standards.upsert([standards.normalize(raw())]);
  assert.equal(lib.ensureFromStandards(), 1);
  assert.equal(lib.ensureFromStandards(), 0);
  assert.equal(docs.list().length, 1);
  assert.equal(docs.list()[0].conteudo_id, standards.list()[0].id);
});

test('excluir o documento apaga o conteúdo dele', () => {
  const { docs, standards, lib } = setup();
  lib.importar({ raws: [raw()] });
  lib.remove(docs.list()[0].id);
  assert.equal(docs.list().length, 0);
  assert.equal(standards.list().length, 0);
});
