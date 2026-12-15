import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'os';
import fs from 'fs';
import path from 'path';

process.env.OMNI_SECRETS_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'omni-motor-seg-'));
process.env.OMNI_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'omni-motor-'));
process.env.OMNI_GOOGLE_SINCRONIZAR = '0';
process.env.OMNI_GOOGLE_PAUSA_MS = '0';
process.env.OMNI_GOOGLE_COTA_DIA = '2';
const agenda = await import('../src/services/agendaDiaria.js');
const time = await import('../src/repositories/googleTimeRepository.js');
const sinc = await import('../src/integrations/ga4/sincronizacaoGoogle.js');
const confluence = await import('../src/services/confluenceAutomatico.js');

const ok = { clienteEncontrado: true, conectado: true, proxyPedeCredencial: false };
const semProxy = { clienteEncontrado: true, conectado: true, proxyPedeCredencial: true };
const listas = {
  'ga4:propriedades': { itens: [{ id: '11' }, { id: '22' }] },
  'gtm:conteineres': { itens: [{ contaId: '1', id: '5' }] },
  'ga4:indice-fluxos': { propriedades: [], fluxos: [] },
};
const leitor = (lidas, erroEm) => async (chave) => {
  lidas.push(chave);
  if (erroEm && chave === erroEm) throw Object.assign(new Error('Proxy pediu a senha.'), { etapa: 'proxy' });
  return listas[chave] || {};
};
const limparCota = () => fs.rmSync(path.join(process.env.OMNI_DATA_DIR, 'google-cota.json'), { force: true });

test('Agenda: horário de Brasília (UTC-3), hoje se ainda não passou, senão amanhã; dia vira à meia-noite de Brasília', () => {
  const seisDaManha = Date.parse('2026-12-15T09:00:00Z'); // 06:00 em Brasília
  assert.equal(new Date(agenda.proximaVez('07:00', seisDaManha)).toISOString(), '2026-12-15T10:00:00.000Z');
  assert.equal(new Date(agenda.proximaVez('16:30', seisDaManha)).toISOString(), '2026-12-15T19:30:00.000Z');
  const oitoDaNoite = Date.parse('2026-12-15T23:00:00Z'); // 20:00 em Brasília
  assert.equal(new Date(agenda.proximaVez('07:00', oitoDaNoite)).toISOString(), '2026-12-16T10:00:00.000Z');
  assert.equal(agenda.diaDeBrasilia(Date.parse('2026-12-16T02:00:00Z')), '2026-12-15'); // 23:00 do dia 15
  assert.equal(agenda.diaDeBrasilia(Date.parse('2026-12-16T03:00:00Z')), '2026-12-16'); // meia-noite
  assert.deepEqual(agenda.lerHorarios('7:00, 16:00, xx', ['01:00']), ['7:00', '16:00']);
  assert.deepEqual(agenda.lerHorarios('', ['07:00', '16:00']), ['07:00', '16:00']);
});

test('Leitura completa manual: lê todas as propriedades e contêineres, conta o progresso e gasta 1 da cota', async () => {
  sinc._reiniciarParaTeste();
  limparCota();
  const lidas = [];
  const r = sinc.sincronizar('manual', { quem: 'lucas@bradesco.com.br', ler: leitor(lidas), status: ok });
  assert.equal(r.iniciada, true);
  await r.pronto;
  for (const c of ['ga4:eventos:11', 'ga4:historico:22', 'gtm:tags:1:5', 'gtm:historico:1:5']) assert.ok(lidas.includes(c), c);
  const s = sinc.situacao();
  assert.equal(s.rodando, false);
  assert.equal(s.feitos, s.total);
  assert.deepEqual(s.partes, { ga4: { feitos: 2, total: 2 }, gtm: { feitos: 1, total: 1 } });
  assert.equal(s.cota.usados, 1);
  assert.equal(s.cota.usos[0].quem, 'lucas@bradesco.com.br');
});

test('Cota do time: depois de 2 no dia (todos os e-mails), recusa com o motivo; automática não gasta', async () => {
  sinc._reiniciarParaTeste();
  limparCota();
  for (const quem of ['a@x', 'b@x']) await sinc.sincronizar('manual', { quem, ler: leitor([]), status: ok }).pronto;
  const terceira = sinc.sincronizar('manual', { quem: 'c@x', ler: leitor([]), status: ok });
  assert.equal(terceira.iniciada, false);
  assert.equal(terceira.codigo, 'cota');
  assert.match(terceira.motivo, /2 sincronizações de hoje/);
  const auto = sinc.sincronizar('automatica', { ler: leitor([]), status: ok });
  assert.equal(auto.iniciada, true);
  await auto.pronto;
  assert.equal(sinc.situacao().cota.usados, 2);
});

test('Parou no meio (proxy): não gasta cota e registra o erro', async () => {
  sinc._reiniciarParaTeste();
  limparCota();
  const r = sinc.sincronizar('manual', { quem: 'a@x', ler: leitor([], 'ga4:eventos:11'), status: ok });
  await r.pronto;
  const s = sinc.situacao();
  assert.match(s.erro, /Proxy/);
  assert.equal(s.cota.usados, 0);
});

test('Automática sem a senha do proxy: não roda, deixa o aviso e roda quando a senha chega', async () => {
  sinc._reiniciarParaTeste();
  const r = sinc.rodarAutomatica({ status: semProxy });
  assert.equal(r.iniciada, false);
  assert.match(sinc.situacao().avisoAutomatica, /não rodou: Falta o usuário e a senha do proxy/);
  // Uma leitura completa que termina bem limpa o aviso
  await sinc.sincronizar('automatica', { ler: leitor([]), status: ok }).pronto;
  assert.equal(sinc.situacao().avisoAutomatica, null);
});

test('Fonte do time: guarda a propriedade e os contêineres válidos; sem propriedade, recusa', () => {
  assert.equal(time.lerFonte(), null);
  const f = time.gravarFonte('properties/123', ['1:5', 'lixo', '1:5'], 'lucas@x');
  assert.deepEqual([f.propriedade, f.conteineres, f.por], ['123', ['1:5'], 'lucas@x']);
  assert.equal(time.lerFonte().propriedade, '123');
  assert.throws(() => time.gravarFonte('', []), /Escolha uma propriedade/);
});

test('Cota zera no dia seguinte (Brasília)', () => {
  limparCota();
  const ontem = Date.parse('2026-12-15T20:00:00Z');
  time.registrarUso('a@x', ontem);
  assert.equal(time.situacaoCota(2, ontem).usados, 1);
  assert.equal(time.situacaoCota(2, Date.parse('2026-12-16T03:30:00Z')).usados, 0);
});

test('Confluence automático: leitura completa sem janela; sessão vencida fica registrada e não para os outros espaços', async () => {
  const pedidos = [];
  const okR = await confluence.rodar('07:00', async (rootId, max, op) => { pedidos.push(op); return [1, 2, 3]; });
  assert.equal(okR.ok, true);
  assert.equal(pedidos[0].mode, 'full');
  assert.equal(pedidos[0].semJanela, true);
  const falha = await confluence.rodar('16:00', async () => { throw new Error('Sessão do Confluence vencida. Clique em Atualizar para entrar de novo.'); });
  assert.equal(falha.ok, false);
  assert.match(falha.resultados[0].mensagem, /Sessão do Confluence vencida/);
  assert.equal(confluence.situacao().ultima.horario, '16:00');
  assert.deepEqual(confluence.situacao().horarios, ['07:00', '16:00']);
});
