import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'os';
import fs from 'fs';
import path from 'path';

process.env.OMNI_SECRETS_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'omni-base-seg-'));
process.env.OMNI_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'omni-base-'));
process.env.OMNI_GOOGLE_SINCRONIZAR = '0';
const gov = await import('../src/integrations/ga4/governanca.js');
const base = await import('../src/repositories/googleBaseRepository.js');
const sinc = await import('../src/integrations/ga4/sincronizacaoGoogle.js');

test('Base local do Google: depois de lida uma vez, a tela abre da base sem chamar o Google (mesmo depois de reiniciar)', async () => {
  gov.limparCache();
  let chamadas = 0;
  const buscar = async () => { chamadas += 1; return { eventos: [{ nome: 'contratacao', total: 10 }] }; };
  const a = await gov.guardado('ga4:eventos:123', false, buscar);
  assert.equal(chamadas, 1);
  assert.equal(a.eventos[0].nome, 'contratacao');
  assert.ok(a.guardadoEm);
  // "Reinício": a memória some, a base em disco fica
  gov.limparCache();
  const b = await gov.guardado('ga4:eventos:123', false, buscar);
  assert.equal(chamadas, 1);
  assert.equal(b.guardadoEm, a.guardadoEm);
});

test('Base local do Google: leitura antiga continua valendo para a tela; só atualizar (sincronização) vai ao Google', async () => {
  gov.limparCache();
  base.gravar('gtm:tags:1:2', Date.now() - 3 * 24 * 60 * 60_000, { tags: [{ nome: 'antiga' }] });
  let chamadas = 0;
  const buscar = async () => { chamadas += 1; return { tags: [{ nome: 'nova' }] }; };
  const tela = await gov.guardado('gtm:tags:1:2', false, buscar);
  assert.equal(chamadas, 0);
  assert.equal(tela.tags[0].nome, 'antiga');
  const sincronizada = await gov.guardado('gtm:tags:1:2', true, buscar);
  assert.equal(chamadas, 1);
  assert.equal(sincronizada.tags[0].nome, 'nova');
  assert.equal(base.ler('gtm:tags:1:2').dados.tags[0].nome, 'nova');
});

test('Base local do Google: arquivo por chave, sem caractere estranho, e lista o que está em uso', () => {
  const nome = base.arquivoDaChave('gtm:tags:../../x:2');
  assert.match(nome, /^[a-z0-9-]+\.json$/);
  assert.notEqual(base.arquivoDaChave('ga4:eventos:1'), base.arquivoDaChave('ga4:eventos:2'));
  const chaves = base.listarChaves().map((c) => c.chave);
  assert.ok(chaves.includes('ga4:eventos:123'));
  assert.ok(chaves.includes('gtm:tags:1:2'));
});

test('Sincronização completa: todas as propriedades e contêineres, mais o que já está na base; ignora chave desconhecida', () => {
  const chaves = sinc.chavesCompletas([{ id: '9' }], [{ contaId: '1', id: '2' }], ['ga4:eventos:7', 'ga4:propriedades', 'qualquer:coisa']);
  for (const c of ['ga4:eventos:9', 'ga4:regras:9', 'ga4:dimensoes:9', 'ga4:historico:9', 'gtm:tags:1:2', 'gtm:historico:1:2', 'ga4:eventos:7']) assert.ok(chaves.includes(c), c);
  assert.equal(chaves.includes('qualquer:coisa'), false);
  assert.equal(chaves.includes('ga4:propriedades'), false);
});

test('Sincronização: não roda sem Google conectado nem com o proxy sem senha nesta sessão', () => {
  assert.match(sinc.motivoParaNaoRodar({ clienteEncontrado: false, conectado: false }), /credencial/);
  assert.match(sinc.motivoParaNaoRodar({ clienteEncontrado: true, conectado: false }), /não está conectado/);
  assert.match(sinc.motivoParaNaoRodar({ clienteEncontrado: true, conectado: true, proxyPedeCredencial: true }), /senha do proxy/);
  assert.equal(sinc.motivoParaNaoRodar({ clienteEncontrado: true, conectado: true, proxyPedeCredencial: false }), null);
  // Aqui não há Google conectado: pedir para sincronizar devolve o motivo e não começa
  const r = sinc.sincronizar('manual');
  assert.equal(r.iniciada, false);
  assert.ok(r.motivo);
  assert.equal(sinc.situacao().rodando, false);
});

test('Base completa: todas as propriedades e contêineres da base, sem falar com o Google; o que não foi lido fica null', () => {
  base.gravar('ga4:propriedades', Date.now(), { itens: [{ id: '11', nome: 'App PF', conta: 'B' }, { id: '22', nome: 'Site', conta: 'B' }] });
  base.gravar('gtm:conteineres', Date.now(), { itens: [{ conta: 'B', contaId: '1', id: '5', publicId: 'GTM-A', nome: 'App' }] });
  base.gravar('ga4:eventos:11', Date.now(), { propriedade: '11', dias: 30, eventos: [{ nome: 'Event_Data', total: 3 }] });
  base.gravar('gtm:tags:1:5', Date.now(), { tags: [{ id: 't1', nome: 'GA4 - Event' }], versao: { publicadaEm: '2026-12-01T00:00:00Z' } });
  const b = gov.baseCompleta((pid) => (pid === '11' ? { event_data: [{ mapaId: '9' }] } : {}));
  assert.equal(b.propriedades.length, 2);
  assert.equal(b.propriedades[0].eventos.eventos[0].nome, 'Event_Data');
  assert.equal(b.propriedades[1].eventos, null);
  assert.deepEqual(Object.keys(b.propriedades[0].depara), ['event_data']);
  assert.equal(b.conteineres[0].tags.length, 1);
  assert.equal(b.conteineres[0].publicadaEm, '2026-12-01T00:00:00Z');
});

test('Combinações das telas: só os parâmetros com dimensão de evento (nome igual ou terminado nele); "(not set)" fica de fora', () => {
  const porParametro = gov.dimensoesDaTela([
    { parametro: 'action', escopo: 'EVENT' }, { parametro: 'ga_event_location', escopo: 'EVENT' },
    { parametro: 'flow', escopo: 'USER' }, { parametro: 'product', escopo: 'EVENT' },
  ]);
  assert.deepEqual(porParametro, { action: 'action', location: 'ga_event_location', product: 'product' });
  const linhas = gov.montarCombinacoes({ rows: [
    { dimensionValues: [{ value: 'Event_Data' }, { value: 'clique-confirmar' }, { value: '(not set)' }], metricValues: [{ value: '10' }] },
    { dimensionValues: [{ value: 'Screen_Data' }, { value: '(not set)' }, { value: 'home' }], metricValues: [{ value: '50' }] },
  ] }, ['action', 'location']);
  assert.deepEqual(linhas[0], { evento: 'Screen_Data', valores: { location: 'home' }, total: 50 });
  assert.deepEqual(linhas[1].valores, { action: 'clique-confirmar' });
  assert.ok(sinc.chavesCompletas([{ id: '9' }], [], []).includes('ga4:combinacoes:9'));
});

test('Ritmo do Google: fila por API, espera no limite e histórico reaproveitado', async () => {
  const { intervaloDe, ehLimite, esperaAntesDe, criarRitmo } = await import('../src/integrations/ga4/ritmoGoogle.js');
  const { salvoAtual } = await import('../src/integrations/ga4/governanca.js');
  // Tag Manager mais devagar que o GA4
  assert.ok(intervaloDe('tagmanager.googleapis.com', {}) >= 4000);
  assert.ok(intervaloDe('analyticsadmin.googleapis.com', {}) < intervaloDe('tagmanager.googleapis.com', {}));
  assert.equal(intervaloDe('tagmanager.googleapis.com', { OMNI_GTM_INTERVALO_MS: '6000' }), 6000);
  // O que conta como "passou do limite"
  assert.equal(ehLimite(429), true);
  assert.equal(ehLimite(403, 'RESOURCE_EXHAUSTED'), true);
  assert.equal(ehLimite(403, '', "Quota exceeded for quota metric 'Queries' per minute per user"), true);
  assert.equal(ehLimite(403, 'PERMISSION_DENIED', 'sem acesso'), false);
  // Espera: respeita o Retry-After e dobra a cada tentativa, até ~65 s
  assert.equal(esperaAntesDe(1, '30', { sorte: () => 0 }), 30000);
  assert.equal(esperaAntesDe(2, '', { sorte: () => 0 }), 16000);
  assert.equal(esperaAntesDe(9, '', { sorte: () => 0 }), 65000);
  // Fila: 3 chamadas ao Tag Manager saem espaçadas pelo intervalo
  let t = 0; const dormiu = [];
  const r = criarRitmo({ agora: () => t, dormir: async (ms) => { dormiu.push(ms); t += ms; }, intervalo: () => 4000 });
  await r.vez('tagmanager.googleapis.com'); await r.vez('tagmanager.googleapis.com'); await r.vez('tagmanager.googleapis.com');
  assert.deepEqual(dormiu, [4000, 4000]);
  // Histórico do GTM: só relê quando há versão nova
  const dados = { itens: [{ id: '12', publicada: true }, { id: '11', publicada: false }] };
  assert.equal(salvoAtual(dados, 12, '12'), true);
  assert.equal(salvoAtual(dados, 13, '13'), false);
  assert.equal(salvoAtual(dados, 12, '11'), false);
  assert.equal(salvoAtual(null, 12, '12'), false);
});
