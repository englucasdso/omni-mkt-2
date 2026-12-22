/** PR 82: uso do OMNI (registro, sessões, logins antigos) e horário automático pulado. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { UsoRepository, limparEvento, resumirUso, PAUSA_SESSAO_MS } from '../src/services/usoRepository.js';
import { pularHorario } from '../src/integrations/ga4/sincronizacaoGoogle.js';

const T0 = Date.parse('2026-12-22T12:00:00Z');
const ev = (min, tipo, alvo, email = 'nori@bradesco.com.br') => ({ em: new Date(T0 + min * 60000).toISOString(), email, tipo, alvo, detalhe: '' });

test('evento do navegador: tipo conhecido, texto limpo, hora e e-mail do servidor', () => {
  assert.equal(limparEvento({ tipo: 'clique', alvo: 'x' }, 'a@b.com', T0), null);
  assert.equal(limparEvento({ tipo: 'tela', alvo: '  ' }, 'a@b.com', T0), null);
  const e = limparEvento({ tipo: 'tela', alvo: 'Painel\nVisão', detalhe: 'x'.repeat(500), em: '2020-01-01' }, 'A@B.com', T0);
  assert.equal(e.alvo, 'Painel Visão');
  assert.equal(e.detalhe.length, 160);
  assert.equal(e.email, 'a@b.com');
  assert.equal(e.em, new Date(T0).toISOString(), 'hora antiga demais vira a do servidor');
});

test('sessões: 30 min sem nada abre outra; login sempre abre; logins antigos entram', () => {
  const eventos = [ev(0, 'tela', 'Painel'), ev(2, 'mapa', 'Mapa X'), ev(5, 'tela', 'Painel'), ev(5 + 31, 'tela', 'Governança')];
  const logins = [{ email: 'nori@bradesco.com.br', evento: 'entrou', em: new Date(T0 - 60000).toISOString() },
    { email: 'nori@bradesco.com.br', evento: 'entrou', em: new Date(T0 - 5 * 86400000).toISOString() },
    { email: 'x@b.com', evento: 'recusado', em: new Date(T0).toISOString() }];
  const r = resumirUso(eventos, logins, { 'nori@bradesco.com.br': { nome: 'Nori', papel: 'leitor' } }, T0 + 3600000);
  assert.equal(r.pessoas.length, 1, 'recusado não conta');
  const p = r.pessoas[0];
  assert.equal(p.nome, 'Nori');
  assert.equal(p.sessoes.length, 3);
  assert.deepEqual(p.sessoes[1].eventos.map((e) => e.tipo), ['entrou', 'tela', 'mapa', 'tela']);
  assert.deepEqual(p.sessoes[2].eventos.map((e) => e.alvo), ['Entrou'], 'login de antes da PR aparece só como Entrou');
  assert.equal(p.maisVisto[0], 'Painel');
  assert.equal(r.totais.telaMaisVista, 'Painel');
  assert.ok(PAUSA_SESSAO_MS === 30 * 60000);
});

test('repositório: grava em linhas, ignora linha quebrada e poda o que passou de 90 dias', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'uso-'));
  const repo = new UsoRepository(path.join(dir, 'uso.jsonl'));
  repo.registrar([ev(0, 'tela', 'Painel'), { ...ev(0, 'tela', 'Velho'), em: new Date(T0 - 91 * 86400000).toISOString() }]);
  fs.appendFileSync(repo.arquivo, '{quebrada\n');
  assert.equal(repo.ler(T0).length, 1);
  assert.equal(repo.podar(T0), 1);
  assert.equal(fs.readFileSync(repo.arquivo, 'utf-8').trim().split('\n').length, 1);
});

test('horário automático é pulado com leitura completa há menos de 1 hora', () => {
  const agora = Date.parse('2026-12-22T17:00:00Z');
  assert.match(pularHorario(new Date(agora - 20 * 60000).toISOString(), agora, 3600000), /Horário pulado/);
  assert.equal(pularHorario(new Date(agora - 61 * 60000).toISOString(), agora, 3600000), null);
  assert.equal(pularHorario(null, agora, 3600000), null);
  assert.equal(pularHorario(new Date(agora - 60000).toISOString(), agora, 0), null, 'intervalo 0 desliga');
});
