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

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/**
 * E-mail do código: assunto com o código (aparece direto na caixa de entrada),
 * versão em HTML com o visual do OMNI e versão em texto para quem lê sem HTML.
 * HTML de e-mail: tabelas e estilos inline, que é o que o Outlook respeita.
 */
export function buildMessage(code) {
  const subject = `OMNI | Seu código de acesso: ${code}`;
  const preview = 'Válido por 10 minutos. Use para entrar no OMNI.';
  const body = [
    `Seu código de acesso ao OMNI é: ${code}`,
    '',
    'Ele vale por 10 minutos e só pode ser usado uma vez.',
    'Se você não pediu este código, ignore este e-mail.',
    '',
    'MarTech Bradesco',
  ].join('\n');
  const c = escapeHtml(code);
  const html = `<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:0;background:#F1F3F6;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:#F1F3F6;font-size:1px;line-height:1px;">${preview}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#F1F3F6;">
<tr><td align="center" style="padding:40px 12px;">
<table role="presentation" width="520" cellpadding="0" cellspacing="0" border="0" style="width:520px;max-width:100%;background:#FFFFFF;border:1px solid #DDE1E7;border-radius:12px;font-family:'Segoe UI',Arial,sans-serif;">
<tr><td style="background:#CC092F;padding:22px 32px;border-radius:12px 12px 0 0;">
<span style="font-size:22px;font-weight:700;color:#FFFFFF;letter-spacing:2px;">OMNI</span>
<span style="font-size:13px;color:#FFD3DC;padding-left:10px;">Governança de mensuração</span>
</td></tr>
<tr><td style="padding:36px 32px 8px;">
<p style="margin:0;font-size:20px;font-weight:600;color:#1A2233;">Seu código de acesso</p>
<p style="margin:10px 0 0;font-size:15px;color:#4A5568;line-height:1.5;">Use o código abaixo para entrar no OMNI.</p>
</td></tr>
<tr><td align="center" style="padding:24px 32px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td style="font-size:36px;font-weight:700;color:#1A2233;background:#F1F3F6;border:1px solid #DDE1E7;border-radius:10px;padding:16px 28px;letter-spacing:10px;font-family:Consolas,'Courier New',monospace;">${c}</td>
</tr></table>
</td></tr>
<tr><td style="padding:0 32px 32px;">
<p style="margin:0;font-size:14px;color:#4A5568;line-height:1.6;">Ele vale por <b style="color:#1A2233;">10 minutos</b> e só pode ser usado uma vez.<br>Se você não pediu este código, ignore este e-mail.</p>
</td></tr>
<tr><td style="border-top:1px solid #DDE1E7;padding:18px 32px;background:#FBFAF8;border-radius:0 0 12px 12px;">
<p style="margin:0;font-size:12px;color:#6B7585;">MarTech Bradesco</p>
</td></tr>
</table>
</td></tr></table>
</body></html>`;
  return { subject, body, html };
}

export async function sendCode(to, code) {
  const { subject, body, html } = buildMessage(code);
  if (process.platform !== 'win32') {
    console.log(`[Login] (desenvolvimento) Código para ${to}: ${code}`);
    return;
  }
  try {
    await sendViaSmtp({ host: RELAY.host, port: RELAY.port, from: RELAY.from, to, subject, body, html });
  } catch (e) {
    console.error(`[Login] Falha no envio pelo relay ${RELAY.host}:${RELAY.port}: ${e.message}`);
    throw new Error('Não foi possível enviar o código agora. Avise o responsável pelo OMNI.');
  }
}

/* ---------- SMTP relay (sem autenticação, porta 25) ---------- */
const b64 = (s) => Buffer.from(s, 'utf-8').toString('base64');
const encodeHeader = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64(s)}?=`);

const b64Lines = (s) => b64(s).match(/.{1,76}/g) || [];

export function sendViaSmtp({ host, port = 25, from, to, subject, body, html, timeoutMs = 20_000 }) {
  if (!host || !from) {
    return Promise.reject(new Error('Servidor de e-mail não configurado.'));
  }
  const headers = [
    `From: ${encodeHeader('OMNI')} <${from}>`,
    `To: <${to}>`,
    `Subject: ${encodeHeader(subject)}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${crypto.randomUUID()}@omni>`,
    'MIME-Version: 1.0',
  ];
  let content;
  if (html) {
    // Texto e HTML no mesmo e-mail: o Outlook mostra o HTML; quem lê sem HTML vê o texto.
    const boundary = `omni-${crypto.randomUUID()}`;
    content = [
      `Content-Type: multipart/alternative; boundary="${boundary}"`,
      '',
      `--${boundary}`,
      'Content-Type: text/plain; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      '',
      ...b64Lines(body),
      `--${boundary}`,
      'Content-Type: text/html; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      '',
      ...b64Lines(html),
      `--${boundary}--`,
    ];
  } else {
    content = [
      'Content-Type: text/plain; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      '',
      ...b64Lines(body),
    ];
  }
  const data = [...headers, ...content].join('\r\n');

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
