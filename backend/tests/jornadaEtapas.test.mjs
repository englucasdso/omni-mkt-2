/**
 * Etapas da jornada: "Ao selecionar…" diz quando o evento dispara, não a etapa.
 * Antes, quase toda tela caía em "Simulação e escolha" por causa do "selecionar".
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'tsx/esm/api';

register();
const raiz = new URL('../../frontend/src/', import.meta.url);
const { classifyScreenStage } = await import(new URL('domain/journey/localJourney.ts', raiz).href);

const etapa = (instruction) => classifyScreenStage({ instruction });

test('o verbo do gatilho não decide a etapa', () => {
  assert.equal(etapa('Ao selecionar o botão Enviar no formulário de endereço'), 'dados');
  assert.equal(etapa('Ao selecionar Confirmar na tela de resumo da contratação'), 'revisao');
  assert.equal(etapa('Ao selecionar o botão Continuar na tela inicial do app'), 'entrada');
  assert.equal(etapa('Ao clicar em Entrar com CPF e senha'), 'identificacao');
});

test('simulação continua sendo simulação', () => {
  assert.equal(etapa('Ao selecionar a opção de parcelas na simulação'), 'escolha');
});

test('erro tem prioridade e tela sem pista fica sem etapa', () => {
  assert.equal(etapa('Ao visualizar a mensagem de erro na simulação'), 'excecoes');
  assert.equal(etapa('Ao selecionar o botão'), null);
});
