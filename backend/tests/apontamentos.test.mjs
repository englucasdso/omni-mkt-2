/** PR 84: propriedades do GA4 por produto (apontamento manual) */
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'tsx/esm/api';
import { limparApontamentos, PADRAO } from '../src/services/apontamentos.js';

register();
const { propriedadesDoProduto, candidatasDoMapa } = await import(new URL('../../frontend/src/domain/governanca/apontamentos.ts', import.meta.url).href);

const apont = {
  produtos: {
    'Créditos': { propriedades: [{ id: '111', ambiente: 'producao' }, { id: '999', ambiente: 'homologacao' }], subprodutos: { Consignado: [{ id: '222', ambiente: 'producao' }] } },
    Cartões: { propriedades: [], subprodutos: {} },
  },
  padrao: PADRAO,
};

test('ordem: subproduto, produto, padrão do time; nome sem acento e caixa', () => {
  assert.deepEqual(propriedadesDoProduto(apont, 'creditos', 'consignado').lista.map((x) => x.id), ['222']);
  assert.equal(propriedadesDoProduto(apont, 'Créditos', 'Pessoal').origem, 'produto');
  assert.equal(propriedadesDoProduto(apont, 'Cartões', '').origem, null);
  const beta = propriedadesDoProduto(apont, '[APP BETA]', 'Beta');
  assert.equal(beta.origem, 'padrao');
  assert.deepEqual(beta.lista, [{ id: '543072467', ambiente: 'producao' }]);
});

test('candidatas: apontadas primeiro e o cabeçalho por último, sem repetir', () => {
  assert.deepEqual(candidatasDoMapa(apont, 'Créditos', 'Pessoal', '999').map((c) => `${c.id}:${c.origem}`), ['111:produto', '999:produto']);
  assert.deepEqual(candidatasDoMapa(apont, 'Créditos', 'Pessoal', '555').map((c) => `${c.id}:${c.origem}`), ['111:produto', '999:produto', '555:cabecalho']);
  assert.deepEqual(candidatasDoMapa(apont, 'Cartões', '', '555').map((c) => c.origem), ['cabecalho']);
  assert.deepEqual(candidatasDoMapa(null, 'X', '', null), []);
});

test('o que vem da tela é limpo: só dígitos no ID, ambiente válido, sem repetição', () => {
  const r = limparApontamentos({ produtos: { ' Créditos ': { propriedades: [{ id: 'properties/111', ambiente: 'x' }, { id: '111', ambiente: 'producao' }, { id: '' }], subprodutos: { Vazio: [], Consignado: [{ id: '222', ambiente: 'homologacao' }] } } } });
  assert.deepEqual(r.produtos['Créditos'].propriedades, [{ id: '111', ambiente: 'producao' }]);
  assert.deepEqual(Object.keys(r.produtos['Créditos'].subprodutos), ['Consignado']);
});
