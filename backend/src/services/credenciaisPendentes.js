/**
 * PR 79: o que está parado por falta de acesso, para o admin resolver pelo OMNI sem entrar na VDI.
 * - Confluence: a sessão do Chrome do Playwright venceu (o login da Microsoft pediu de novo).
 *   Fica gravado em backend/data/credenciais-pendentes.json, então continua pendente depois de reiniciar.
 * - Proxy: calculado na hora (usuário e senha só vivem em memória e somem quando o servidor reinicia).
 * Nunca grava senha: aqui só ficam "desde quando" e o usuário da última vez.
 */
import fs from 'fs';
import path from 'path';

const ARQ = () => path.resolve(process.env.OMNI_DATA_DIR || path.resolve(process.cwd(), 'backend/data'), 'credenciais-pendentes.json');

function ler() {
  try { return JSON.parse(fs.readFileSync(ARQ(), 'utf8')) || {}; } catch { return {}; }
}
function gravar(d) {
  try {
    fs.mkdirSync(path.dirname(ARQ()), { recursive: true });
    fs.writeFileSync(`${ARQ()}.tmp`, JSON.stringify(d, null, 2), 'utf8');
    fs.renameSync(`${ARQ()}.tmp`, ARQ());
  } catch (e) {
    console.warn(`[Credenciais] Não gravou a pendência: ${e.message}`);
  }
}

/** O Confluence pediu login (rodada automática ou atualização pedida de fora da VDI). */
export function confluencePediuLogin(agora = new Date()) {
  const d = ler();
  if (d.confluence?.pedeLogin) return;
  d.confluence = { ...(d.confluence || {}), pedeLogin: true, desde: agora.toISOString() };
  gravar(d);
  console.log('[Credenciais] O Confluence pediu login. A faixa aparece para o admin no OMNI.');
}

/** A sessão voltou a valer; guarda o usuário (nunca a senha) para já vir preenchido da próxima vez. */
export function confluenceEntrou(usuario) {
  const d = ler();
  d.confluence = { pedeLogin: false, desde: null, usuario: usuario || d.confluence?.usuario || null };
  gravar(d);
}

/** A sessão foi validada por qualquer caminho (login na VDI, rodada normal): tira a pendência, se houver. */
export function confluenceOk() {
  const d = ler();
  if (!d.confluence?.pedeLogin) return;
  d.confluence = { ...d.confluence, pedeLogin: false, desde: null };
  gravar(d);
}

export function situacaoConfluence() {
  const c = ler().confluence || {};
  return { pedeLogin: Boolean(c.pedeLogin), desde: c.desde || null, usuario: c.usuario || null };
}

export function guardarUsuarioProxy(usuario) {
  const d = ler();
  d.proxy = { usuario: usuario || null };
  gravar(d);
}
export const usuarioProxy = () => ler().proxy?.usuario || null;
