import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import net from 'net';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'omni-secrets-'));
process.env.OMNI_SECRETS_DIR = dir;
delete process.env.HTTPS_PROXY; delete process.env.https_proxy; delete process.env.HTTP_PROXY;
const ga4 = await import('../src/integrations/ga4/ga4Client.js');

test('Sem credencial: status avisa e o login não começa', () => {
  const s = ga4.status();
  assert.equal(s.clienteEncontrado, false);
  assert.equal(s.conectado, false);
  assert.throws(() => ga4.authUrl('http://127.0.0.1:3000/api/ga4/retorno'), /Credencial não encontrada/);
});

test('Com o JSON do GCP: link de login com PKCE, só leitura e retorno local', () => {
  fs.writeFileSync(path.join(dir, 'ga4-oauth-client.json'), JSON.stringify({ installed: { client_id: 'abc.apps.googleusercontent.com', client_secret: 'segredo', token_uri: 'https://oauth2.googleapis.com/token' } }));
  assert.equal(ga4.status().clienteEncontrado, true);
  const u = new URL(ga4.authUrl('http://127.0.0.1:3000/api/ga4/retorno'));
  assert.equal(u.hostname, 'accounts.google.com');
  assert.equal(u.searchParams.get('scope'), 'https://www.googleapis.com/auth/analytics.readonly https://www.googleapis.com/auth/tagmanager.readonly');
  assert.equal(u.searchParams.get('redirect_uri'), 'http://127.0.0.1:3000/api/ga4/retorno');
  assert.equal(u.searchParams.get('code_challenge_method'), 'S256');
  assert.ok(u.searchParams.get('code_challenge'));
  assert.ok(!u.toString().includes('segredo'), 'o segredo nunca vai no link');
});

test('Proxy: a tela mostra só endereço e porta, nunca usuário e senha', () => {
  ga4.setProxy({ url: 'http://fulano:minhasenha@proxy.banco:8080', user: '', pass: '' });
  const info = ga4.proxyInfo();
  assert.equal(info.url, 'proxy.banco:8080');
  assert.equal(info.autenticado, true);
  assert.ok(!JSON.stringify(ga4.status()).includes('minhasenha'));
});

test('Proxy que pede senha vira erro claro (407)', async () => {
  const proxy = net.createServer((s) => s.once('data', () => s.end('HTTP/1.1 407 Proxy Authentication Required\r\nContent-Length: 0\r\n\r\n')));
  await new Promise((r) => proxy.listen(0, '127.0.0.1', r));
  ga4.setProxy({ url: `127.0.0.1:${proxy.address().port}` });
  await assert.rejects(ga4.httpsRequest('https://analyticsadmin.googleapis.com/v1beta/accountSummaries'), (e) => e.etapa === 'proxy' && /407/.test(e.message));
  proxy.close();
});

test('Proxy aceita o túnel: o pedido segue pelo socket aberto', async () => {
  let pedido = '';
  const proxy = net.createServer((s) => s.once('data', (d) => { pedido = d.toString(); s.write('HTTP/1.1 200 Connection established\r\n\r\n'); s.destroy(); }));
  await new Promise((r) => proxy.listen(0, '127.0.0.1', r));
  ga4.setProxy({ url: `127.0.0.1:${proxy.address().port}`, user: 'u', pass: 'p' });
  await assert.rejects(ga4.httpsRequest('https://analyticsadmin.googleapis.com/x'), (e) => e.etapa === 'rede');
  assert.match(pedido, /^CONNECT analyticsadmin\.googleapis\.com:443/);
  assert.match(pedido, /Proxy-Authorization: Basic dTpw/);
  proxy.close();
});

test('Teste sem login pede para conectar', async () => {
  await assert.rejects(ga4.runTest('151569123'), (e) => e.etapa === 'login');
});

test('Proxy: o endereço fica gravado sem usuário e senha; credenciais só na memória', () => {
  ga4.setProxy({ url: 'http://fulano:minhasenha@proxy.banco:8080', user: 'fulano', pass: 'outrasenha' });
  const gravado = fs.readFileSync(path.join(dir, 'ga4-proxy.json'), 'utf8');
  assert.ok(gravado.includes('proxy.banco:8080'));
  assert.ok(!gravado.includes('minhasenha') && !gravado.includes('outrasenha') && !gravado.includes('fulano'));
  assert.equal(ga4.status().proxyPedeCredencial, false);
});
