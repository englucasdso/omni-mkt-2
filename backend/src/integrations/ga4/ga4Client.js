/**
 * Teste da API do GA4 com o usuário de quem está na máquina do servidor (OAuth 2.0, app desktop).
 *
 * Onde ficam os segredos: fora da pasta do OMNI, para sobreviverem aos deploys e
 * nunca irem para o Git nem para o zip.
 *   %USERPROFILE%\omni-secrets\ga4-oauth-client.json  (baixado do GCP, "Desktop app")
 *   %USERPROFILE%\omni-secrets\ga4-token.json         (criado pelo OMNI ao conectar)
 * Do proxy, só o endereço é gravado (ga4-proxy.json). Usuário e senha ficam só na memória.
 */
import { criarRitmo, ehLimite, esperaAntesDe, MAX_TENTATIVAS } from './ritmoGoogle.js';
import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import https from 'https';
import crypto from 'crypto';

export const SECRETS_DIR = process.env.OMNI_SECRETS_DIR || path.join(os.homedir(), 'omni-secrets');
const CLIENT_FILE = path.join(SECRETS_DIR, 'ga4-oauth-client.json');
const TOKEN_FILE = path.join(SECRETS_DIR, 'ga4-token.json');
const SCOPE_GA4 = 'https://www.googleapis.com/auth/analytics.readonly';
const SCOPE_GTM = 'https://www.googleapis.com/auth/tagmanager.readonly';
// Só leitura: GA4 e Tag Manager. Quem conectou antes do Tag Manager precisa conectar de novo uma vez.
const SCOPE = `${SCOPE_GA4} ${SCOPE_GTM}`;
const ADMIN = 'https://analyticsadmin.googleapis.com/v1beta';

/* ---------- proxy ----------
 * O endereço fica gravado em omni-secrets\ga4-proxy.json (sobrevive a reinício e deploy).
 * Usuário e senha ficam só na memória: nunca vão para disco.
 */
const PROXY_FILE = path.join(SECRETS_DIR, 'ga4-proxy.json');

/** Endereço gravado, sem nenhum usuário ou senha que alguém tenha colado junto. */
function enderecoGravado() {
  try {
    const url = String(JSON.parse(fs.readFileSync(PROXY_FILE, 'utf8')).url || '');
    return url.replace(/\/\/[^@/]*@/, '//');
  } catch {
    return '';
  }
}

const proxy = { url: process.env.HTTPS_PROXY || process.env.https_proxy || process.env.HTTP_PROXY || enderecoGravado(), user: '', pass: '' };

export function setProxy({ url, user, pass }) {
  proxy.url = String(url || '').trim();
  proxy.user = String(user || '');
  proxy.pass = String(pass || '');
  // Grava só o endereço (sem credenciais), para não precisar digitar de novo
  const semCredencial = proxy.url.replace(/\/\/[^@/]*@/, '//');
  try {
    fs.mkdirSync(SECRETS_DIR, { recursive: true });
    fs.writeFileSync(PROXY_FILE, JSON.stringify({ url: semCredencial }, null, 2), { encoding: 'utf8', mode: 0o600 });
  } catch { /* sem permissão de escrita: segue só em memória */ }
}

/** Só usuário e senha do proxy, mantendo o endereço (PR 79: informados pelo admin de qualquer computador). Ficam só em memória. */
export function setCredencialProxy(user, pass) {
  proxy.user = String(user || '');
  proxy.pass = String(pass || '');
}

/** Endereço do proxy para mostrar na tela, sem usuário e senha */
export function proxyInfo() {
  if (!proxy.url) return { url: '', autenticado: false };
  try {
    const u = new URL(/^\w+:\/\//.test(proxy.url) ? proxy.url : `http://${proxy.url}`);
    return { url: `${u.hostname}:${u.port || 80}`, autenticado: Boolean(proxy.user || u.username) };
  } catch {
    return { url: proxy.url.replace(/\/\/[^@]*@/, '//'), autenticado: Boolean(proxy.user) };
  }
}

/** Abre um túnel HTTPS pelo proxy (CONNECT) ou conecta direto, sem biblioteca extra. */
function tunnel(host) {
  if (!proxy.url) return Promise.resolve(null);
  const u = new URL(/^\w+:\/\//.test(proxy.url) ? proxy.url : `http://${proxy.url}`);
  const user = proxy.user || decodeURIComponent(u.username || '');
  const pass = proxy.pass || decodeURIComponent(u.password || '');
  const headers = { Host: `${host}:443` };
  if (user) headers['Proxy-Authorization'] = 'Basic ' + Buffer.from(`${user}:${pass}`).toString('base64');
  return new Promise((resolve, reject) => {
    const req = http.request({ host: u.hostname, port: Number(u.port || 80), method: 'CONNECT', path: `${host}:443`, headers, timeout: 15000 });
    req.on('connect', (res, socket) => {
      if (res.statusCode === 200) return resolve(socket);
      socket.destroy();
      const motivo = res.statusCode === 407 ? 'o proxy pediu usuário e senha (407)' : `o proxy recusou a conexão (${res.statusCode})`;
      reject(Object.assign(new Error(`Não passou pelo proxy: ${motivo}.`), { etapa: 'proxy', status: res.statusCode }));
    });
    req.on('timeout', () => { req.destroy(); reject(Object.assign(new Error('O proxy não respondeu a tempo.'), { etapa: 'proxy' })); });
    req.on('error', (e) => reject(Object.assign(new Error(`Não foi possível falar com o proxy (${e.code || e.message}).`), { etapa: 'proxy' })));
    req.end();
  });
}

/** Faz um pedido HTTPS (pelo proxy, se houver) e devolve { status, json, text }. */
export async function httpsRequest(url, { method = 'GET', headers = {}, body } = {}) {
  const u = new URL(url);
  const socket = await tunnel(u.hostname);
  return new Promise((resolve, reject) => {
    const req = https.request({
      host: u.hostname, path: u.pathname + u.search, method, headers,
      servername: u.hostname, timeout: 20000,
      ...(socket ? { socket, agent: false } : {}),
    }, (res) => {
      let data = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { data += c; });
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(data); } catch { /* resposta não-JSON */ }
        resolve({ status: res.statusCode, json, text: data.slice(0, 500), retryAfter: res.headers['retry-after'] || '' });
      });
    });
    req.on('timeout', () => { req.destroy(); reject(Object.assign(new Error(`O Google não respondeu a tempo (${u.hostname}).`), { etapa: 'rede' })); });
    req.on('error', (e) => reject(Object.assign(new Error(`Falha de rede ao falar com ${u.hostname} (${e.code || e.message}).`), { etapa: 'rede' })));
    if (body) req.write(body);
    req.end();
  });
}

/* ---------- credencial do app (client ID) e token do usuário ---------- */
// Token de acesso guardado em memória até perto de vencer (o Google dá 1 hora)
let cacheAcesso = { token: '', vence: 0 };

export function readClient() {
  if (!fs.existsSync(CLIENT_FILE)) return null;
  try {
    const raw = JSON.parse(fs.readFileSync(CLIENT_FILE, 'utf8'));
    const c = raw.installed || raw.web || raw;
    if (!c.client_id || !c.client_secret) return null;
    return { clientId: c.client_id, clientSecret: c.client_secret, tokenUri: c.token_uri || 'https://oauth2.googleapis.com/token' };
  } catch {
    return null;
  }
}

function readToken() {
  try { return JSON.parse(fs.readFileSync(TOKEN_FILE, 'utf8')); } catch { return null; }
}
function saveToken(t) {
  fs.mkdirSync(SECRETS_DIR, { recursive: true });
  fs.writeFileSync(TOKEN_FILE, JSON.stringify(t, null, 2), { encoding: 'utf8', mode: 0o600 });
}
export function disconnect() {
  try { fs.unlinkSync(TOKEN_FILE); } catch { /* já não existe */ }
  cacheAcesso = { token: '', vence: 0 };
}

export function status() {
  const client = readClient();
  const token = readToken();
  return {
    pastaSegredos: SECRETS_DIR,
    clienteEncontrado: Boolean(client),
    conectado: Boolean(token?.refresh_token),
    conectadoEm: token?.conectado_em || null,
    tagManagerAutorizado: Boolean(token?.scope && String(token.scope).includes('tagmanager')),
    proxy: proxyInfo(),
    // Endereço gravado, mas usuário e senha ainda não informados desde que o OMNI abriu
    proxyPedeCredencial: Boolean(proxy.url) && !proxy.user && !/\/\/[^@/]+@/.test(proxy.url),
  };
}

/* ---------- fluxo OAuth (PKCE) ---------- */
const pendentes = new Map(); // state -> { verifier, redirectUri, criadoEm }
const b64url = (buf) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export function authUrl(redirectUri) {
  const client = readClient();
  if (!client) throw new Error(`Credencial não encontrada. Coloque o JSON baixado do GCP em ${CLIENT_FILE}.`);
  const state = b64url(crypto.randomBytes(16));
  const verifier = b64url(crypto.randomBytes(32));
  const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
  pendentes.set(state, { verifier, redirectUri, criadoEm: Date.now() });
  const q = new URLSearchParams({
    client_id: client.clientId, redirect_uri: redirectUri, response_type: 'code', scope: SCOPE,
    access_type: 'offline', prompt: 'consent', state, code_challenge: challenge, code_challenge_method: 'S256',
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

export async function finishAuth(code, state) {
  const p = pendentes.get(state);
  pendentes.delete(state);
  if (!p || Date.now() - p.criadoEm > 10 * 60_000) throw new Error('O login expirou ou não foi iniciado por esta tela. Clique em Conectar de novo.');
  const client = readClient();
  const body = new URLSearchParams({
    code, client_id: client.clientId, client_secret: client.clientSecret,
    redirect_uri: p.redirectUri, grant_type: 'authorization_code', code_verifier: p.verifier,
  }).toString();
  const r = await httpsRequest(client.tokenUri, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(body) }, body });
  if (r.status !== 200 || !r.json?.refresh_token) {
    throw Object.assign(new Error(`O Google não liberou o acesso (resposta ${r.status}${r.json?.error ? `: ${r.json.error}` : ''}).`), { etapa: 'token', status: r.status });
  }
  saveToken({ refresh_token: r.json.refresh_token, scope: r.json.scope, conectado_em: new Date().toISOString() });
  cacheAcesso = { token: '', vence: 0 };
}

async function accessToken() {
  if (cacheAcesso.token && Date.now() < cacheAcesso.vence) return cacheAcesso.token;
  const client = readClient();
  const token = readToken();
  if (!client) throw Object.assign(new Error('Credencial do app não encontrada.'), { etapa: 'credencial' });
  if (!token?.refresh_token) throw Object.assign(new Error('Ainda não conectado. Clique em Conectar com o Google.'), { etapa: 'login' });
  const body = new URLSearchParams({ client_id: client.clientId, client_secret: client.clientSecret, refresh_token: token.refresh_token, grant_type: 'refresh_token' }).toString();
  const r = await httpsRequest(client.tokenUri, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(body) }, body });
  if (r.status !== 200 || !r.json?.access_token) {
    throw Object.assign(new Error(`Não foi possível renovar o acesso (resposta ${r.status}${r.json?.error ? `: ${r.json.error}` : ''}). Conecte de novo.`), { etapa: 'token', status: r.status });
  }
  cacheAcesso = { token: r.json.access_token, vence: Date.now() + Math.max(60, (r.json.expires_in || 3600) - 300) * 1000 };
  return r.json.access_token;
}

const ritmo = criarRitmo();
let aoAguardar = null;
/** Quem quiser saber quando o OMNI está esperando o limite do Google (a sincronização mostra na tela). */
export function quandoAguardarLimite(fn) { aoAguardar = fn; }

/**
 * Chamada autenticada às APIs do Google (GA4 Admin, GA4 Data, Tag Manager).
 * Erros viram mensagens claras com a etapa: login, permissão, API desligada, rede.
 */
export async function googleApi(url, { method = 'GET', body } = {}) {
  const host = new URL(url).hostname;
  let payload;
  if (body !== undefined) payload = JSON.stringify(body);
  let r;
  for (let tentativa = 1; ; tentativa += 1) {
    await ritmo.vez(host);
    const token = await accessToken();
    const headers = { Authorization: `Bearer ${token}` };
    if (payload !== undefined) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = Buffer.byteLength(payload);
    }
    r = await httpsRequest(url, { method, headers, body: payload });
    if (r.status >= 200 && r.status < 300) { ritmo.acelerar(host); return r.json || {}; }
    const passou = ehLimite(r.status, r.json?.error?.status || '', r.json?.error?.message || r.text || '');
    if (!passou || tentativa >= MAX_TENTATIVAS) break;
    // Passou do limite por minuto: espera a janela e tenta de novo (não conta como falha)
    const ms = esperaAntesDe(tentativa, r.retryAfter);
    ritmo.desacelerar(host, ms);
    const api = /tagmanager/.test(host) ? 'Tag Manager' : 'GA4';
    console.warn(`[GA4/GTM] O ${api} pediu para ir mais devagar (limite por minuto). Esperando ${Math.round(ms / 1000)} s e tentando de novo (${tentativa + 1} de ${MAX_TENTATIVAS}).`);
    try { aoAguardar?.({ api, segundos: Math.round(ms / 1000), tentativa: tentativa + 1 }); } catch { /* só aviso */ }
  }
  if (ehLimite(r.status, r.json?.error?.status || '', r.json?.error?.message || '')) {
    throw Object.assign(new Error('O Google seguiu limitando as leituras depois de várias esperas. O que já foi lido fica guardado; a próxima sincronização continua.'), { etapa: 'limite', status: 429 });
  }
  const msg = r.json?.error?.message || r.text || '';
  const motivo = r.json?.error?.status || '';
  if (r.status === 401) { cacheAcesso = { token: '', vence: 0 }; throw Object.assign(new Error('O acesso ao Google expirou. Conecte de novo na tela de teste do GA4.'), { etapa: 'login', status: 401 }); }
  if (r.status === 403 && /has not been used|is disabled|SERVICE_DISABLED/i.test(msg + motivo)) {
    throw Object.assign(new Error('Essa API está desligada no projeto do GCP. Ative-a em APIs e serviços e tente de novo.'), { etapa: 'api', status: 403 });
  }
  if (r.status === 403 && /insufficient|scope/i.test(msg)) {
    throw Object.assign(new Error('O login atual não tem permissão para isso. Conecte de novo na tela de teste do GA4 para liberar o Tag Manager.'), { etapa: 'escopo', status: 403 });
  }
  if (r.status === 403) throw Object.assign(new Error(`Sem permissão no Google para esse recurso (${msg.slice(0, 160)}).`), { etapa: 'permissao', status: 403 });
  throw Object.assign(new Error(`O Google respondeu ${r.status}${msg ? `: ${msg.slice(0, 160)}` : ''}.`), { etapa: 'google', status: r.status });
}

/** Teste: lista contas/propriedades e, se informado, os key events de uma propriedade. */
export async function runTest(propertyId) {
  const t0 = Date.now();
  const token = await accessToken();
  const auth = { Authorization: `Bearer ${token}` };
  const contas = await httpsRequest(`${ADMIN}/accountSummaries?pageSize=200`, { headers: auth });
  const out = {
    contas: { status: contas.status, erro: contas.json?.error?.message || null, itens: [] },
    eventos: null,
  };
  for (const a of contas.json?.accountSummaries || []) {
    for (const p of a.propertySummaries || []) {
      out.contas.itens.push({ conta: a.displayName, propriedade: p.displayName, id: String(p.property || '').replace('properties/', '') });
    }
  }
  const pid = String(propertyId || '').replace(/\D/g, '');
  if (pid) {
    const ev = await httpsRequest(`${ADMIN}/properties/${pid}/keyEvents?pageSize=200`, { headers: auth });
    out.eventos = {
      propriedade: pid, status: ev.status, erro: ev.json?.error?.message || null,
      itens: (ev.json?.keyEvents || []).map((k) => ({ nome: k.eventName, criadoEm: k.createTime || null, contagem: k.countingMethod || null })),
    };
  }
  out.duracaoMs = Date.now() - t0;
  return out;
}
