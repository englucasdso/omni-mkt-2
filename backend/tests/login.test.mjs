// Regressão: login por código (lista de acessos, códigos, sessão, envio SMTP).
// Rodar com: node --test backend/tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import net from 'net';
import { AccessRepository, validateEmail } from '../src/auth/accessRepository.js';
import { CodeStore } from '../src/auth/codes.js';
import { createToken, readToken, readCookie } from '../src/auth/session.js';
import { sendViaSmtp } from '../src/auth/mailer.js';
import { requireLogin } from '../src/auth/authMiddleware.js';

const tmpRepo = () => new AccessRepository(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'omni-acc-')), 'acessos.json'));

test('lista de acessos: só e-mail corporativo, sem duplicar, login exigido com 1+ e-mail', () => {
  const repo = tmpRepo();
  assert.equal(repo.loginRequired(), false);
  repo.add({ email: ' Lucas.Doliveira@Bradesco.com.br ', nome: 'Lucas' });
  assert.equal(repo.loginRequired(), true);
  assert.equal(repo.isAllowed('lucas.doliveira@bradesco.com.br'), true);
  assert.throws(() => repo.add({ email: 'lucas.doliveira@bradesco.com.br' }), /já está liberado/);
  assert.throws(() => validateEmail('alguem@gmail.com'), /corporativos/);
  assert.throws(() => validateEmail('sem-arroba'), /válido/);
  repo.remove('lucas.doliveira@bradesco.com.br');
  assert.equal(repo.loginRequired(), false);
});

test('código: confere uma vez, limita tentativas e reenvio', () => {
  const store = new CodeStore();
  const t0 = 1_000_000;
  const code = store.issue('a@bradesco.com.br', t0);
  assert.match(code, /^\d{6}$/);
  assert.throws(() => store.issue('a@bradesco.com.br', t0 + 1000), /Aguarde/);
  assert.equal(store.verify('a@bradesco.com.br', code, t0 + 2000), true);
  assert.throws(() => store.verify('a@bradesco.com.br', code, t0 + 3000), /vencido ou não pedido/);

  const c2 = store.issue('b@bradesco.com.br', t0);
  const wrong = c2 === '000000' ? '111111' : '000000';
  for (let i = 0; i < 4; i++) assert.throws(() => store.verify('b@bradesco.com.br', wrong, t0 + 10), /Restam/);
  assert.throws(() => store.verify('b@bradesco.com.br', wrong, t0 + 10), /esgotadas/);
  assert.throws(() => store.verify('b@bradesco.com.br', c2, t0 + 10), /vencido ou não pedido/);

  const c3 = store.issue('c@bradesco.com.br', t0);
  assert.throws(() => store.verify('c@bradesco.com.br', c3, t0 + 11 * 60_000), /vencido/);
});

test('sessão: token assinado, vence e não aceita adulteração', () => {
  const now = Date.now();
  const token = createToken('a@bradesco.com.br', now);
  assert.equal(readToken(token, now + 1000), 'a@bradesco.com.br');
  assert.equal(readToken(token, now + 100 * 3600_000), null);
  const [payload, mac] = token.split('.');
  const forged = Buffer.from(JSON.stringify({ e: 'b@bradesco.com.br', x: now + 9e9 })).toString('base64url');
  assert.equal(readToken(`${forged}.${mac}`, now), null);
  assert.equal(readToken(`${payload}.xx`, now), null);
  assert.equal(readCookie({ headers: { cookie: `a=1; omni_sessao=${encodeURIComponent(token)}` } }), token);
});

test('middleware: rede precisa de sessão quando há lista; local e /auth passam', () => {
  const repo = tmpRepo();
  const mw = requireLogin(repo);
  const run = (address, pathName, cookie) => {
    let status = null; let next = false;
    const res = { status(c) { status = c; return this; }, json() { return this; } };
    mw({ socket: { remoteAddress: address }, path: pathName, headers: { cookie: cookie || '' } }, res, () => { next = true; });
    return { status, next };
  };
  assert.equal(run('10.0.0.5', '/inventario').next, true, 'lista vazia: livre');
  repo.add({ email: 'a@bradesco.com.br' });
  assert.equal(run('10.0.0.5', '/inventario').status, 401);
  assert.equal(run('127.0.0.1', '/inventario').next, true);
  assert.equal(run('10.0.0.5', '/auth/me').next, true);
  const ok = `omni_sessao=${encodeURIComponent(createToken('a@bradesco.com.br'))}`;
  assert.equal(run('10.0.0.5', '/inventario', ok).next, true);
  repo.remove('a@bradesco.com.br');
  repo.add({ email: 'z@bradesco.com.br' });
  assert.equal(run('10.0.0.5', '/inventario', ok).status, 401, 'acesso retirado derruba a sessão');
});

test('SMTP relay: conversa completa com servidor de teste', async () => {
  const received = [];
  const server = net.createServer((sock) => {
    let inData = false; let buf = '';
    sock.write('220 teste\r\n');
    sock.on('data', (d) => {
      buf += d.toString();
      let idx;
      while ((idx = buf.indexOf('\r\n')) !== -1) {
        const line = buf.slice(0, idx); buf = buf.slice(idx + 2);
        if (inData) {
          if (line === '.') { inData = false; sock.write('250 ok\r\n'); } else received.push(line);
          continue;
        }
        received.push(line);
        if (line.startsWith('EHLO')) sock.write('250-teste\r\n250 OK\r\n');
        else if (line.startsWith('MAIL') || line.startsWith('RCPT')) sock.write('250 ok\r\n');
        else if (line === 'DATA') { inData = true; sock.write('354 go\r\n'); }
        else if (line === 'QUIT') { sock.write('221 bye\r\n'); sock.end(); }
      }
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  await sendViaSmtp({ host: '127.0.0.1', port, from: 'omni@bradesco.com.br', to: 'a@bradesco.com.br', subject: 'OMNI – código', body: 'Código: 123456' });
  server.close();
  assert.ok(received.includes('MAIL FROM:<omni@bradesco.com.br>'));
  assert.ok(received.includes('RCPT TO:<a@bradesco.com.br>'));
  assert.ok(received.some((l) => l.startsWith('Subject: =?UTF-8?B?')));
  const body = Buffer.from(received.filter((l) => /^[A-Za-z0-9+/=]+$/.test(l) && l.length > 8).join(''), 'base64').toString('utf-8');
  assert.match(body, /123456/);
});

test('SMTP relay: recusa vira erro claro', async () => {
  const server = net.createServer((sock) => { sock.write('554 recusado\r\n'); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  await assert.rejects(
    sendViaSmtp({ host: '127.0.0.1', port: server.address().port, from: 'x@bradesco.com.br', to: 'a@bradesco.com.br', subject: 's', body: 'b' }),
    /recusou o envio \(resposta 554\)/
  );
  server.close();
});


test('E-mail do código: assunto com o código, texto e HTML com o mesmo código', async () => {
  const { buildMessage } = await import('../src/auth/mailer.js');
  const m = buildMessage('123456');
  assert.equal(m.subject, 'OMNI | Seu código de acesso: 123456');
  assert.match(m.body, /123456/);
  assert.match(m.html, /123456/);
  assert.match(m.html, /MarTech Bradesco/);
  assert.doesNotMatch(m.html, /<script/i);
});

test('SMTP relay: com HTML, envia texto e HTML juntos (multipart/alternative)', async () => {
  const received = [];
  const server = net.createServer((sock) => {
    let inData = false; let buf = '';
    sock.write('220 teste\r\n');
    sock.on('data', (d) => {
      buf += d.toString();
      let idx;
      while ((idx = buf.indexOf('\r\n')) !== -1) {
        const line = buf.slice(0, idx); buf = buf.slice(idx + 2);
        if (inData) {
          if (line === '.') { inData = false; sock.write('250 ok\r\n'); } else received.push(line);
          continue;
        }
        if (line.startsWith('EHLO')) sock.write('250-teste\r\n250 OK\r\n');
        else if (line.startsWith('MAIL') || line.startsWith('RCPT')) sock.write('250 ok\r\n');
        else if (line === 'DATA') { inData = true; sock.write('354 go\r\n'); }
        else if (line === 'QUIT') { sock.write('221 bye\r\n'); sock.end(); }
      }
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  await sendViaSmtp({ host: '127.0.0.1', port: server.address().port, from: 'omni@bradesco.com.br', to: 'a@bradesco.com.br', subject: 'OMNI | código', body: 'Código: 654321', html: '<p>Código: <b>654321</b></p>' });
  server.close();
  const typeLine = received.find((l) => l.startsWith('Content-Type: multipart/alternative'));
  assert.ok(typeLine, 'sem multipart/alternative');
  const boundary = typeLine.match(/boundary="([^"]+)"/)[1];
  assert.ok(received.includes(`--${boundary}--`), 'sem fechamento do multipart');
  assert.ok(received.includes('Content-Type: text/plain; charset=UTF-8'));
  assert.ok(received.includes('Content-Type: text/html; charset=UTF-8'));
  // Decodifica cada parte e confere o conteúdo
  const parts = received.join('\n').split(`--${boundary}`).slice(1, 3).map((p) => {
    const b64 = p.split('\n\n')[1] || '';
    return Buffer.from(b64.replace(/\n/g, ''), 'base64').toString('utf-8');
  });
  assert.match(parts[0], /654321/);
  assert.match(parts[1], /<b>654321<\/b>/);
});

test('Sessão: vale 4 horas por padrão', async () => {
  const { createToken, readToken: read, sessionHours } = await import('../src/auth/session.js');
  if (process.env.OMNI_SESSAO_HORAS) return; // configurado à mão: não é o padrão
  assert.equal(sessionHours(), 4);
  const now = Date.now();
  const token = createToken('a@bradesco.com.br', now);
  assert.equal(read(token, now + 3.9 * 3600_000), 'a@bradesco.com.br');
  assert.equal(read(token, now + 4.1 * 3600_000), null);
});
