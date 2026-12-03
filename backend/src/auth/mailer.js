import net from 'net';
import os from 'os';
import crypto from 'crypto';
import { spawn } from 'child_process';

/**
 * Envio do código de acesso. O modo é escolhido na tela Governar › Acessos e fica
 * guardado em backend/data/acessos.json:
 *  - outlook: usa o Outlook aberto na máquina do servidor (Windows). Sem senha no código.
 *  - smtp: relay interno do banco, sem autenticação (servidor, porta e remetente).
 *  - terminal: o código aparece no terminal do servidor. Só para teste.
 * Sem escolha salva: Outlook no Windows (VDI) e terminal nas demais máquinas.
 */
export const SMTP_DEFAULTS = { host: 'smtp02.corpr.bradesco.com.br', porta: 25, remetente: '' };
export const MAIL_MODES = ['outlook', 'smtp', 'terminal'];

export function defaultMode() {
  return process.platform === 'win32' ? 'outlook' : 'terminal';
}

/** Junta a escolha salva com os padrões. */
export function resolveSending(saved) {
  const modo = MAIL_MODES.includes(saved?.modo) ? saved.modo : defaultMode();
  return {
    modo,
    smtp: {
      host: String(saved?.smtp?.host || SMTP_DEFAULTS.host).trim(),
      porta: Number(saved?.smtp?.porta) || SMTP_DEFAULTS.porta,
      remetente: String(saved?.smtp?.remetente || SMTP_DEFAULTS.remetente).trim(),
    },
  };
}

/** Confere uma escolha vinda da tela antes de salvar. */
export function validateSending(input) {
  const modo = String(input?.modo || '').trim();
  if (!MAIL_MODES.includes(modo)) throw new Error('Escolha como o código será enviado.');
  const smtp = {
    host: String(input?.smtp?.host || '').trim(),
    porta: Number(input?.smtp?.porta) || 25,
    remetente: String(input?.smtp?.remetente || '').trim().toLowerCase(),
  };
  if (modo === 'smtp') {
    if (!/^[a-z0-9.-]+$/i.test(smtp.host)) throw new Error('Informe o servidor de e-mail (ex.: smtp02.corpr.bradesco.com.br).');
    if (!Number.isInteger(smtp.porta) || smtp.porta < 1 || smtp.porta > 65535) throw new Error('Porta inválida.');
    if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(smtp.remetente)) throw new Error('Informe o e-mail remetente.');
  }
  return { modo, smtp };
}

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

export async function sendCode(to, code, saved) {
  const { subject, body } = buildMessage(code);
  const { modo, smtp } = resolveSending(saved);
  if (modo === 'outlook') return sendViaOutlook(to, subject, body);
  if (modo === 'smtp') {
    return sendViaSmtp({ host: smtp.host, port: smtp.porta, from: smtp.remetente, to, subject, body });
  }
  console.log(`[Login] (modo teste) Código para ${to}: ${code}`);
}

/* ---------- Outlook (PowerShell + Outlook.Application) ---------- */
const OUTLOOK_SCRIPT = [
  "$ErrorActionPreference = 'Stop'",
  '$o = New-Object -ComObject Outlook.Application',
  '$m = $o.CreateItem(0)',
  '$m.To = $env:OMNI_MAIL_TO',
  '$m.Subject = $env:OMNI_MAIL_SUBJECT',
  '$m.Body = $env:OMNI_MAIL_BODY',
  '$m.Send()',
].join('; ');

function sendViaOutlook(to, subject, body) {
  if (process.platform !== 'win32') {
    return Promise.reject(new Error('O envio pelo Outlook só funciona no Windows. Em Acessos, escolha o modo de teste.'));
  }
  return new Promise((resolve, reject) => {
    // Os dados vão por variáveis de ambiente, nunca colados no comando
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', OUTLOOK_SCRIPT], {
      env: { ...process.env, OMNI_MAIL_TO: to, OMNI_MAIL_SUBJECT: subject, OMNI_MAIL_BODY: body },
      windowsHide: true,
    });
    let stderr = '';
    child.stderr.on('data', (d) => { stderr += d.toString(); });
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error('O Outlook demorou para responder. Confira se ele está aberto na máquina do servidor.'));
    }, 30_000);
    child.on('error', () => {
      clearTimeout(timer);
      reject(new Error('Não foi possível chamar o PowerShell para usar o Outlook.'));
    });
    child.on('close', (codeExit) => {
      clearTimeout(timer);
      if (codeExit === 0) return resolve();
      console.error('[Login] Falha no envio pelo Outlook:', stderr.split('\n')[0]);
      reject(new Error('O Outlook não conseguiu enviar o e-mail. Confira se ele está aberto e conectado na máquina do servidor.'));
    });
  });
}

/* ---------- SMTP relay (sem autenticação, porta 25) ---------- */
const b64 = (s) => Buffer.from(s, 'utf-8').toString('base64');
const encodeHeader = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64(s)}?=`);

export function sendViaSmtp({ host, port = 25, from, to, subject, body, timeoutMs = 20_000 }) {
  if (!host || !from) {
    return Promise.reject(new Error('Servidor de e-mail não configurado. Em Acessos, preencha o servidor e o remetente.'));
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
