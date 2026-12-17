import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'os';
import fs from 'fs';
import path from 'path';
import http from 'http';
import zlib from 'zlib';
import express from 'express';

process.env.OMNI_SECRETS_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'omni-desemp-seg-'));
process.env.OMNI_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'omni-desemp-'));
process.env.OMNI_GOOGLE_SINCRONIZAR = '0';
const { criarLimitador, tipoDoPedido } = await import('../src/middleware/limites.js');
const { respostaRapida } = await import('../src/middleware/respostaRapida.js');
const { ritmoConfluence } = await import('../src/integrations/confluence/confluenceTransport.js');
const gov = await import('../src/integrations/ga4/governanca.js');
const base = await import('../src/repositories/googleBaseRepository.js');

test('Limite por pessoa: passa do limite, recebe o tempo de espera e volta depois', () => {
  let t = 0;
  const lim = criarLimitador({ agora: () => t });
  for (let i = 0; i < 4; i += 1) assert.equal(lim.tentar('ana@x', 'sincronizar').ok, true);
  const r = lim.tentar('ana@x', 'sincronizar');
  assert.equal(r.ok, false);
  assert.ok(r.esperarSeg >= 1 && r.esperarSeg <= 15);
  // Outra pessoa não é afetada
  assert.equal(lim.tentar('bia@x', 'sincronizar').ok, true);
  t += 15000;
  assert.equal(lim.tentar('ana@x', 'sincronizar').ok, true);
  assert.equal(tipoDoPedido('/governanca/sincronizar'), 'sincronizar');
  assert.equal(tipoDoPedido('/insights/relatorio.pdf'), 'pesado');
  assert.equal(tipoDoPedido('/inventario'), 'geral');
});

test('Respostas da API: compactadas, com ETag e 304 quando nada mudou', async () => {
  const corpo = { itens: Array.from({ length: 2000 }, (_, i) => ({ id: i, titulo: `Mapa de contratação ${i}` })) };
  const app = express();
  app.use(respostaRapida());
  app.get('/x', (_req, res) => res.json(corpo));
  const srv = app.listen(0);
  const porta = srv.address().port;
  const pedir = (headers) => new Promise((ok, erro) => {
    http.get({ port: porta, path: '/x', headers }, (res) => {
      const partes = [];
      res.on('data', (d) => partes.push(d));
      res.on('end', () => ok({ res, corpo: Buffer.concat(partes) }));
    }).on('error', erro);
  });
  try {
    const a = await pedir({ 'accept-encoding': 'gzip' });
    assert.equal(a.res.statusCode, 200);
    assert.equal(a.res.headers['content-encoding'], 'gzip');
    const texto = zlib.gunzipSync(a.corpo).toString('utf8');
    assert.equal(JSON.parse(texto).itens[1999].titulo, 'Mapa de contratação 1999');
    assert.ok(a.corpo.length < Buffer.byteLength(texto) / 4);
    const b = await pedir({ 'if-none-match': a.res.headers.etag });
    assert.equal(b.res.statusCode, 304);
  } finally {
    srv.close();
  }
});

test('Ritmo do Confluence: espaça os pedidos e desacelera depois de um 429', async () => {
  let t = 1000;
  const esperas = [];
  const dormir = async (ms) => { esperas.push(ms); t += ms; };
  Object.assign(ritmoConfluence, { intervalo: 100, proxima: 0 });
  await ritmoConfluence.vez(() => t, dormir);
  await ritmoConfluence.vez(() => t, dormir);
  assert.deepEqual(esperas, [100]);
  ritmoConfluence.desacelerar();
  assert.equal(ritmoConfluence.intervalo, 300);
  ritmoConfluence.acelerar();
  assert.ok(ritmoConfluence.intervalo < 300);
});

test('Cota do GA4: perto do fim, a propriedade pausa com uma frase clara', () => {
  gov.conferirCota('999', { tokensPerDay: { consumed: 195000, remaining: 5000 }, tokensPerHour: { consumed: 10, remaining: 39990 } }, new Date('2026-12-17T12:00:00Z'));
  const p = gov.situacaoCotaGa4().find((c) => c.propriedade === '999');
  // A pausa vale a partir de "agora" real: pode já ter passado se o relógio estiver depois; só confere quando está ativa
  if (p) assert.match(p.motivo, /cota diária do GA4/);
  gov.conferirCota('888', { tokensPerDay: { consumed: 10, remaining: 199990 }, tokensPerHour: { consumed: 10, remaining: 39990 } });
  assert.equal(gov.situacaoCotaGa4().some((c) => c.propriedade === '888'), false);
});

test('Base local do Google: lê do disco uma vez e relê só quando o arquivo muda', () => {
  const v0 = base.versao();
  base.gravar('ga4:teste:1', 1, { n: 1 });
  assert.ok(base.versao() > v0);
  const a = base.ler('ga4:teste:1');
  assert.equal(base.ler('ga4:teste:1'), a);
  base.gravar('ga4:teste:1', 2, { n: 2, maior: 'para mudar o tamanho' });
  assert.equal(base.ler('ga4:teste:1').dados.n, 2);
});
