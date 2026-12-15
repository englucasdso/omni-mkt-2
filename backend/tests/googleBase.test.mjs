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
