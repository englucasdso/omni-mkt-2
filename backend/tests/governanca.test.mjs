import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'os';
import fs from 'fs';
import path from 'path';

process.env.OMNI_SECRETS_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'omni-gov-'));
// A base local do Google grava em disco: nos testes, numa pasta temporária
process.env.OMNI_DATA_DIR = process.env.OMNI_DATA_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'omni-gov-dados-'));
const { montarEventos, diffVersoes, diffFotos, lerIdsDoCabecalho, acharPropriedade, montarRelacao, guardado, validadeDe, limparCache } = await import('../src/integrations/ga4/governanca.js');

const hoje = new Date(2026, 11, 8); // 08/12/2026: série vai de 08/11 a 07/12
const linha = (nome, data, n) => ({ dimensionValues: [{ value: nome }, { value: data }], metricValues: [{ value: String(n) }] });

test('Soma os disparos dos 30 dias e monta a série diária (última posição = ontem)', () => {
  const eventos = montarEventos(
    { keyEvents: [{ eventName: 'contratacao_sucesso' }] },
    { rows: [linha('contratacao_sucesso', '20261207', 10), linha('contratacao_sucesso', '20261108', 5), linha('page_view', '20261201', 99)] },
    hoje,
  );
  const c = eventos.find((e) => e.nome === 'contratacao_sucesso');
  assert.equal(c.total, 15);
  assert.equal(c.conversao, true);
  assert.equal(c.serie.length, 30);
  assert.equal(c.serie[29], 10);
  assert.equal(c.serie[0], 5);
});

test('Conversão sem nenhum disparo aparece com total zero', () => {
  const eventos = montarEventos({ keyEvents: [{ eventName: 'aplicacao_concluida' }] }, { rows: [] }, hoje);
  assert.deepEqual(eventos.map((e) => [e.nome, e.total, e.conversao]), [['aplicacao_concluida', 0, true]]);
});

test('Conversões primeiro; dentro de cada grupo, do maior volume para o menor', () => {
  const eventos = montarEventos(
    { keyEvents: [{ eventName: 'b' }, { eventName: 'a' }] },
    { rows: [linha('a', '20261201', 1), linha('b', '20261201', 9), linha('x', '20261201', 500)] },
    hoje,
  );
  assert.deepEqual(eventos.map((e) => e.nome), ['b', 'a', 'x']);
});

test('De-para manual: liga, não duplica e desliga o vínculo evento → mapa', async () => {
  process.env.OMNI_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'omni-depara-'));
  const depara = await import('../src/repositories/deparaRepository.js');
  depara.definir('216010412', 'ga4_consorcio_sucesso', 'M1', 4, true);
  depara.definir('216010412', 'ga4_consorcio_sucesso', 'M1', 5, true);
  assert.deepEqual(depara.listar('216010412').ga4_consorcio_sucesso.map((v) => [v.mapaId, v.tela]), [['M1', 5]]);
  depara.definir('216010412', 'ga4_consorcio_sucesso', 'M1', null, false);
  assert.equal(depara.listar('216010412').ga4_consorcio_sucesso, undefined);
  assert.throws(() => depara.definir('', 'x', 'M1', null, true), /Faltou/);
});

test('Histórico do Tag Manager: tag criada, alterada e removida entre duas versões', () => {
  const v1 = { tag: [{ tagId: '1', name: 'GA4 - A', fingerprint: '100' }, { tagId: '2', name: 'GA4 - B', fingerprint: '100' }], trigger: [{ triggerId: '9', name: 'CE - x', fingerprint: '1' }] };
  const v2 = { tag: [{ tagId: '1', name: 'GA4 - A', fingerprint: '200' }, { tagId: '3', name: 'GA4 - C', fingerprint: '200' }], trigger: [{ triggerId: '9', name: 'CE - x', fingerprint: '1' }] };
  const m = diffVersoes(v1, v2);
  assert.deepEqual(m.map((x) => `${x.acao}:${x.tipo}:${x.nome}`).sort(), ['alterado:tag:GA4 - A', 'criado:tag:GA4 - C', 'removido:tag:GA4 - B']);
});

test('Histórico do GA4: compara as fotos e não acusa remoção de regra quando ela não foi lida', () => {
  const antes = [{ tipo: 'conversao', chave: 'a', nome: 'a', valor: 'ONCE_PER_EVENT' }, { tipo: 'regra', chave: 'r', nome: 'ev', valor: 'x' }];
  const agora = [{ tipo: 'conversao', chave: 'a', nome: 'a', valor: 'ONCE_PER_SESSION' }, { tipo: 'conversao', chave: 'b', nome: 'b', valor: '' }];
  const m = diffFotos(antes, agora, { compararRegras: false });
  assert.deepEqual(m.map((x) => `${x.acao}:${x.nome}`).sort(), ['alterado:a', 'criado:b']);
  assert.equal(diffFotos(antes, agora).filter((x) => x.acao === 'removido').length, 1);
});

test('Histórico do GA4: guarda as mudanças mais recentes primeiro', async () => {
  process.env.OMNI_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'omni-hist-'));
  const repo = await import(`../src/repositories/historicoGa4Repository.js?t=${Date.now()}`);
  repo.registrar('1', [{ tipo: 'conversao', chave: 'a' }], [], '2026-12-01T00:00:00Z');
  const h = repo.registrar('1', [], [{ acao: 'removido', tipo: 'conversao', nome: 'a' }], '2026-12-02T00:00:00Z');
  assert.equal(h.desde, '2026-12-01T00:00:00Z');
  assert.equal(h.mudancas[0].em, '2026-12-02T00:00:00Z');
  assert.equal(repo.obter('1').foto.length, 0);
});

test('Fontes do mapa: acha a propriedade por ID de medição, fluxo ou propriedade', () => {
  const indice = {
    propriedades: [{ id: '557615973', nome: 'Bradesco PF · Web', conta: 'Bradesco' }],
    fluxos: [{ propriedade: '557615973', fluxo: '9876543210', nome: 'Site', medicao: 'G-8XK2QP41', app: '' }],
  };
  const por = (ga4) => acharPropriedade(lerIdsDoCabecalho(ga4, ''), indice);
  assert.equal(por('G-8xk2qp41').via, 'medicao');
  assert.equal(por('Stream: 9876543210').via, 'fluxo');
  assert.equal(por('557615973 / G-OUTRO123').via, 'propriedade');
  assert.equal(por('-'), null);
  assert.deepEqual(lerIdsDoCabecalho('', 'gtm-183879 (site)').conteineres, ['GTM-183879']);
});

test('Cache do Google: leituras ao mesmo tempo viram uma só', async () => {
  limparCache();
  let chamadas = 0;
  const buscar = () => new Promise((r) => { chamadas += 1; setTimeout(() => r({ n: chamadas }), 20); });
  const [a, b, c] = await Promise.all([guardado('t:junto', false, buscar), guardado('t:junto', false, buscar), guardado('t:junto', false, buscar)]);
  assert.equal(chamadas, 1);
  assert.equal(a.n, 1); assert.equal(b.n, 1); assert.equal(c.n, 1);
});

test('Cache do Google: se o Google falhar, responde a última leitura boa com aviso', async () => {
  limparCache();
  await guardado('t:falha', false, async () => ({ valor: 'antigo' }));
  const r = await guardado('t:falha', true, async () => { throw Object.assign(new Error('limite'), { status: 429 }); });
  assert.equal(r.valor, 'antigo');
  assert.equal(r.desatualizado, true);
  await assert.rejects(() => guardado('t:sem-nada', false, async () => { throw new Error('fora do ar'); }));
});

test('Cache do Google: configuração fica 6 horas, disparos 30 minutos', () => {
  assert.equal(validadeDe('ga4:dimensoes:123'), 6 * 60 * 60_000);
  assert.equal(validadeDe('ga4:eventos:123'), 30 * 60_000);
});

test('Relação GA4 ↔ GTM pelos mapas: um GA4 pode ter vários GTMs, e só vale o que o cabeçalho informa', () => {
  const indice = {
    propriedades: [{ id: '557615973', nome: 'PF Web', conta: 'Bradesco' }, { id: '412093311', nome: 'PF App', conta: 'Bradesco' }],
    fluxos: [{ propriedade: '557615973', fluxo: '9988776655', nome: 'Site', medicao: 'G-ABC1234', app: '' }],
  };
  const conteineres = [
    { conta: 'B', contaId: '1', id: '10', publicId: 'GTM-183879', nome: 'Site' },
    { conta: 'B', contaId: '1', id: '11', publicId: 'GTM-5K2LQ', nome: 'Next' },
  ];
  const r = montarRelacao([
    { id: 'a', ga4: 'G-ABC1234', gtm: 'GTM-183879' },
    { id: 'b', ga4: 'Stream 9988776655', gtm: 'gtm-5k2lq' },
    { id: 'c', ga4: '557615973', gtm: '' },
    { id: 'd', ga4: '412093311', gtm: 'GTM-183879, GTM-5K2LQ' },
    { id: 'e', ga4: '', gtm: 'GTM-183879' },
    { id: 'f', ga4: 'G-NAOEXISTE', gtm: 'GTM-183879' },
  ], indice, conteineres);
  const web = r.propriedades['557615973'];
  assert.deepEqual(web.mapas, ['a', 'b', 'c']);
  assert.deepEqual(web.conteineres, { '1:10': ['a'], '1:11': ['b'] });
  assert.deepEqual(web.semGtm, ['c']);
  assert.deepEqual(r.propriedades['412093311'].conteineres, { '1:10': ['d'], '1:11': ['d'] });
  assert.deepEqual(r.semGa4, ['e', 'f']);
});
