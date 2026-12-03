import net from 'net';
import os from 'os';
import crypto from 'crypto';

/**
 * Envio do código de acesso: sempre por e-mail, pelo relay SMTP interno do banco
 * (sem autenticação). O banco usa o Novo Outlook, que não aceita envio por outros
 * programas, então o relay é o caminho. Ele só aceita envio de máquinas com o IP
 * cadastrado na Liberação de Relay (Portal ASTI).
 * Fora do Windows (ambiente de desenvolvimento), o código vai para o terminal.
 */
export const RELAY = {
  host: 'smtp02.corpr.bradesco.com.br',
  port: 25,
  from: 'lucas.doliveira@bradesco.com.br',
};

export function buildMessage(code) {
  const subject = 'OMNI – seu código de acesso';
  const body = [
    `Seu código de acesso ao OMNI é: ${code}`,
    '',
    'Ele vale por 10 minutos e só pode ser usado uma vez.',
    'Se você não pediu este código, ignore este e-mail.',
    '',
    'OMNI – Governança de mensuração · MarTech',
  ].join('\n');
  return { subject, body };
}

export async function sendCode(to, code) {
  const { subject, body } = buildMessage(code);
  if (process.platform !== 'win32') {
    console.log(`[Login] (desenvolvimento) Código para ${to}: ${code}`);
    return;
  }
  try {
    await sendViaSmtp({ host: RELAY.host, port: RELAY.port, from: RELAY.from, to, subject, body });
  } catch (e) {
    console.error(`[Login] Falha no envio pelo relay ${RELAY.host}:${RELAY.port}: ${e.message}`);
    throw new Error('Não foi possível enviar o código agora. Avise o responsável pelo OMNI.');
  }
}

/* ---------- SMTP relay (sem autenticação, porta 25) ---------- */
const b64 = (s) => Buffer.from(s, 'utf-8').toString('base64');
const encodeHeader = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64(s)}?=`);

export function sendViaSmtp({ host, port = 25, from, to, subject, body, timeoutMs = 20_000 }) {
  if (!host || !from) {
    return Promise.reject(new Error('Servidor de e-mail não configurado.'));
  }
  const data = [
    `From: ${encodeHeader('OMNI')} <${from}>`,
    `To: <${to}>`,
    `Subject: ${encodeHeader(subject)}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${crypto.randomUUID()}@omni>`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    ...(b64(body).match(/.{1,76}/g) || []),
  ].join('\r\n');

  const steps = [
    { send: null, expect: 220 },
    { send: `EHLO ${os.hostname() || 'omni'}`, expect: 250 },
    { send: `MAIL FROM:<${from}>`, expect: 250 },
    { send: `RCPT TO:<${to}>`, expect: [250, 251] },
    { send: 'DATA', expect: 354 },
    { send: `${data}\r\n.`, expect: 250 },
    { send: 'QUIT', expect: 221 },
  ];

  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host, port });
    let buffer = '';
    let step = 0;
    const fail = (msg) => { socket.destroy(); reject(new Error(msg)); };
    socket.setTimeout(timeoutMs, () => fail('O servidor de e-mail não respondeu a tempo.'));
    socket.on('error', () => fail(`Não foi possível conectar ao servidor de e-mail (${host}:${port}).`));
    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf-8');
      // Resposta completa: última linha com "NNN " (sem hífen)
      const linesIn = buffer.split('\r\n').filter(Boolean);
      const last = linesIn[linesIn.length - 1] || '';
      if (!/^\d{3} /.test(last) || !buffer.endsWith('\r\n')) return;
      const status = Number(last.slice(0, 3));
      buffer = '';
      const expected = [].concat(steps[step].expect);
      if (!expected.includes(status)) {
        return fail(`O servidor de e-mail recusou o envio (resposta ${status}).`);
      }
      step += 1;
      if (step >= steps.length) {
        socket.end();
        return resolve();
      }
      socket.write(`${steps[step].send}\r\n`);
    });
  });
}
