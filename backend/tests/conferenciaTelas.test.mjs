/**
 * Regra de conferência das telas no GA4 (PR 81, regra do time em 22/12):
 * 3 ou mais parâmetros batendo juntos; o index confirma por último e, sozinho, não derruba a tela;
 * parâmetros de usuário ficam de fora; screen.name e screen.path identificam a visualização.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'tsx/esm/api';

register();
const raiz = new URL('../../frontend/src/', import.meta.url);
const { assinaturasDasTelas, conferirTelas, formatoDoSnippet, parametroDaTela } = await import(new URL('domain/governanca/assinatura.ts', raiz).href);
const gov = await import('../src/integrations/ga4/governanca.js');

const p = (path, value) => ({ name: path.split('.').pop(), path, value, raw_value: `'${value}'` });
const mapa = (id, snippets) => ({ id, titulo: `Mapa ${id}`, artifact_type: 'MAPA', screens: snippets.map((sn, i) => ({ screen_index: i, snippets: [sn] })) });
const interacao = (loc, idx) => ({
  event_raw: 'Event_Data',
  parameters: [p('ga_event.location', loc), p('ga_event.action', 'clique'), p('ga_event.element_name', 'continuar'),
    p('product.product', 'cartoes'), p('product.flow', 'contratacao'), p('user.segment', 'varejo'), p('index', idx)],
});
const TODOS = ['element_name', 'action', 'location', 'screen_name', 'screen_path', 'product', 'flow', 'index'];
const comb = (linhas, parametros = TODOS) => [{ propriedade: '1', dias: 30, parametros, semDimensao: [], linhas }];
const linha = (valores, total = 300) => ({ evento: 'Event_Data', valores, total });
const base = { location: 'tela-a', action: 'clique', element_name: 'continuar', product: 'cartoes', flow: 'contratacao' };

test('caminho do código vira o parâmetro da tela; usuário fica de fora', () => {
  assert.equal(parametroDaTela('screen.name'), 'screen_name');
  assert.equal(parametroDaTela('screen.path'), 'screen_path');
  assert.equal(parametroDaTela('ga_event.element_name'), 'element_name');
  assert.equal(parametroDaTela('product.flow'), 'flow');
  assert.equal(parametroDaTela('fluxo'), 'flow');
  assert.equal(parametroDaTela('user.user_id'), null);
  assert.equal(parametroDaTela('user.segment'), null);
});

test('formato do snippet: categorizado, puro e antigo', () => {
  assert.equal(formatoDoSnippet(['event', 'screen.name', 'product.product', 'user.user_id']), 'categorizado');
  assert.equal(formatoDoSnippet(['event', 'location', 'action', 'index']), 'puro');
  assert.equal(formatoDoSnippet(['event', 'eventCategory', 'eventAction']), 'antigo');
  assert.equal(formatoDoSnippet(['event', 'tipo_acao', 'local_acao', 'fluxo']), 'antigo');
});

test('tudo batendo, com index: no ar sem aviso', () => {
  const a = assinaturasDasTelas([mapa('m1', [interacao('tela-a', '1')])]);
  const t = conferirTelas(a, comb([linha({ ...base, index: '1' })])).telas[0];
  assert.equal(t.situacao, 'no_ar');
  assert.equal(t.avisoIndex, undefined);
});

test('só o index não chega: continua no ar, com aviso', () => {
  const a = assinaturasDasTelas([mapa('m1', [interacao('tela-a', '3')])]);
  const t = conferirTelas(a, comb([linha({ ...base })])).telas[0];
  assert.equal(t.situacao, 'no_ar');
  assert.match(t.avisoIndex, /sem o index/);
  const t2 = conferirTelas(a, comb([linha({ ...base, index: '7' })])).telas[0];
  assert.equal(t2.situacao, 'no_ar');
  assert.match(t2.avisoIndex, /index 7/);
});

test('um principal diferente: parcial, não no ar', () => {
  const a = assinaturasDasTelas([mapa('m1', [interacao('tela-a', '1')])]);
  const t = conferirTelas(a, comb([linha({ ...base, element_name: 'voltar', index: '1' })])).telas[0];
  assert.equal(t.situacao, 'parcial');
});

test('menos de 3 parâmetros com dimensão: não dá para conferir (nunca por um parâmetro só)', () => {
  const a = assinaturasDasTelas([mapa('m1', [interacao('tela-a', '1')])]);
  const t = conferirTelas(a, comb([linha({ location: 'tela-a', product: 'cartoes' })], ['location', 'product'])).telas[0];
  assert.equal(t.situacao, 'nao_confere');
});

test('visualização é conferida pelo screen name e path', () => {
  const sn = { event_raw: 'Screen_Data', parameters: [p('screen.name', 'home'), p('screen.path', 'cartoes/home'), p('product.product', 'cartoes'), p('product.flow', 'contratacao'), p('index', '1')] };
  const a = assinaturasDasTelas([mapa('m1', [sn])]);
  assert.deepEqual(Object.keys(a[0].valores).sort(), ['flow', 'index', 'product', 'screen_name', 'screen_path']);
  const ok = conferirTelas(a, comb([{ evento: 'Screen_Data', valores: { screen_name: 'home', screen_path: 'cartoes/home', product: 'cartoes', flow: 'contratacao', index: '1' }, total: 10 }])).telas[0];
  assert.equal(ok.situacao, 'no_ar');
  // Mesmo produto e index, outra tela: não pode dizer que está no ar
  const outra = conferirTelas(a, comb([{ evento: 'Screen_Data', valores: { screen_name: 'extrato', screen_path: 'cartoes/extrato', product: 'cartoes', flow: 'contratacao', index: '1' }, total: 10 }])).telas[0];
  assert.notEqual(outra.situacao, 'no_ar');
});

test('backend acha a dimensão pelo nome, prefixo ou apelido em português', () => {
  const d = gov.dimensoesDaTela([
    { parametro: 'ga_event_element_name' }, { parametro: 'ga_event_action' }, { parametro: 'screen_name' },
    { parametro: 'produto' }, { parametro: 'fluxo' }, { parametro: 'index' }, { parametro: 'user_id' },
  ]);
  assert.deepEqual(d, { element_name: 'ga_event_element_name', action: 'ga_event_action', screen_name: 'screen_name', product: 'produto', flow: 'fluxo', index: 'index' });
  assert.ok(gov.PARAMETROS_DA_TELA.length + 1 <= 9, 'eventName + parâmetros cabem no limite de 9 dimensões do GA4');
});
