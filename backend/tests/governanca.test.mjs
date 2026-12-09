import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'os';
import fs from 'fs';
import path from 'path';

process.env.OMNI_SECRETS_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'omni-gov-'));
const { montarEventos } = await import('../src/integrations/ga4/governanca.js');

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
