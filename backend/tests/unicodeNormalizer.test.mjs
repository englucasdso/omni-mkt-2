import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeHtmlEntities, extractCodeFromHtmlBlock } from '../src/integrations/confluence/unicodeNormalizer.js';
import { MapReader } from '../src/integrations/confluence/mapReader.js';

// Regressão: a biblioteca `he` é CommonJS; importada como `import * as he` o decode
// não existia e nenhuma entidade era decodificada (&nbsp;, &ccedil; apareciam na tela).
test('Entidades HTML viram texto legível', () => {
  assert.equal(decodeHtmlEntities('Simula&ccedil;&atilde;o - Op&ccedil;&otilde;es pr&eacute;-aprovadas'), 'Simulação - Opções pré-aprovadas');
  assert.equal(decodeHtmlEntities('Simula&amp;ccedil;&amp;atilde;o'), 'Simulação');
  assert.equal(decodeHtmlEntities('a&nbsp;b'), 'a b');
  assert.equal(decodeHtmlEntities('&#231;&#xE3;'), 'çã');
});

test('Texto com & de verdade não muda', () => {
  assert.equal(decodeHtmlEntities('Crédito & Investimentos'), 'Crédito & Investimentos');
  assert.equal(decodeHtmlEntities('?a=1&para=2'), '?a=1&para=2');
  assert.equal(decodeHtmlEntities('a && b'), 'a && b');
});

test('Célula só com &nbsp; fica vazia (não vira nome de tela)', () => {
  const reader = new MapReader(null);
  assert.equal(reader.limpar('<p>&nbsp; &nbsp; &nbsp;</p>'), '');
  assert.equal(reader.limpar('<h2>Simula&ccedil;&atilde;o</h2>'), 'Simulação');
});

test('Código do snippet: aspas e acentos decodificados', () => {
  const code = extractCodeFromHtmlBlock('<pre>dataLayer.push({&quot;produto&quot;: &quot;cr&eacute;dito&quot;});</pre>');
  assert.equal(code, 'dataLayer.push({"produto": "crédito"});');
});
