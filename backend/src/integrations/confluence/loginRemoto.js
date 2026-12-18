/**
 * PR 79: login do Confluence feito pelo admin de qualquer computador da rede, sem abrir a VDI.
 *
 * O admin digita usuário e senha no OMNI; aqui o Chrome do Playwright (o mesmo perfil das
 * sincronizações, em segundo plano) abre o Confluence, cai no login da Microsoft e preenche:
 * e-mail › senha › (se pedir) código do autenticador ou aprovação no celular › "Continuar conectado".
 * A segunda etapa só aparece quando a Microsoft pede; muitas vezes entra direto.
 *
 * A senha só existe durante a chamada: não é gravada, não vai para o log e não fica em memória depois.
 * Uma tentativa por vez; se ficar esperando o código, desiste sozinha em 5 minutos.
 */
import { ConfluenceSession } from './confluenceSession.js';
import { getSyncStatus } from '../confluenceClient.js';
import { WORKSPACES } from '../../config/workspaces.js';
import * as pendentes from '../../services/credenciaisPendentes.js';

const ESPERA_SEGUNDA_ETAPA_MS = 5 * 60_000;
const PASSO_MS = 500;

/** Seletores do login da Microsoft (e do ADFS do banco, se o e-mail redirecionar para ele) */
const SEL = {
  email: 'input[name="loginfmt"]:visible, #userNameInput:visible',
  senha: 'input[name="passwd"]:visible, #passwordInput:visible, input[type="password"]:visible',
  avancar: '#idSIButton9:visible, #submitButton:visible, input[type="submit"]:visible',
  erro: '#usernameError:visible, #passwordError:visible, #errorText:visible, #idDiv_SAOTCC_ErrorMsg_OTC:visible, #idSpan_SAOTCC_Error_OTC:visible, .alert-error:visible',
  codigo: 'input[name="otc"]:visible, #idTxtBx_SAOTCC_OTC:visible',
  enviarCodigo: '#idSubmit_SAOTCC_Continue:visible, #idSIButton9:visible',
  numero: '#idRichContext_DisplaySign:visible',
  aprovar: '#idDiv_SAOTCAS_Title:visible, #idDiv_SAOAS_Title:visible',
  metodos: '#idDiv_SAOTCS_Proofs [data-value]:visible',
  continuarConectado: '#KmsiCheckboxField:visible, input[name="DontShowAgain"]:visible',
  outraConta: '#otherTile:visible',
};

/** Tentativa em andamento (esperando código ou aprovação) */
let tentativa = null;

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const visivel = async (page, sel) => (await page.locator(sel).count().catch(() => 0)) > 0;
const texto = async (page, sel) => ((await page.locator(sel).first().textContent().catch(() => '')) || '').trim();

async function encerrar(motivo) {
  const t = tentativa;
  tentativa = null;
  if (!t) return;
  clearTimeout(t.timer);
  await t.session.closeContextOnly().catch(() => {});
  if (motivo) console.log(`[Login remoto] ${motivo}`);
}

/**
 * Anda pelo login até: entrar, pedir código, pedir aprovação no celular ou dar erro.
 * Preenche e-mail e senha uma vez só (se a mesma tela voltar, é erro de senha).
 */
async function avancar(t, limiteMs = 60_000) {
  const { page, session } = t;
  const fim = Date.now() + limiteMs;
  while (Date.now() < fim) {
    if (page.isClosed()) return { ok: false, mensagem: 'O Chrome da VDI fechou no meio do login. Tente de novo.' };
    const url = page.url();

    // Voltou para o Confluence: confere se a sessão vale mesmo
    if (session.isOnConfluenceHost(url) && !/login\.action|dologin\.action/i.test(url)) {
      const v = await session.validatePageSession(page, t.rootId).catch(() => ({ authenticated: false }));
      if (v.authenticated) return { ok: true };
    }

    if (await visivel(page, SEL.erro)) {
      const msg = await texto(page, SEL.erro);
      return { ok: false, mensagem: msg ? `A Microsoft recusou: ${msg}` : 'A Microsoft recusou o login. Confira usuário e senha.' };
    }
    if (await visivel(page, SEL.outraConta) && !t.feito.conta) {
      t.feito.conta = true;
      await page.locator(SEL.outraConta).first().click().catch(() => {});
    } else if (await visivel(page, SEL.codigo)) {
      if (!t.codigo) return { ok: false, etapa: 'codigo' };
      await page.locator(SEL.codigo).first().fill(t.codigo);
      t.codigo = null;
      await page.locator(SEL.enviarCodigo).first().click().catch(() => page.keyboard.press('Enter'));
      await esperar(1500);
    } else if (await visivel(page, SEL.numero) && !t.esperandoAprovacao) {
      return { ok: false, etapa: 'aprovar', numero: await texto(page, SEL.numero) };
    } else if (await visivel(page, SEL.aprovar) && !t.esperandoAprovacao) {
      return { ok: false, etapa: 'aprovar' };
    } else if (await visivel(page, SEL.metodos) && !t.feito.metodo) {
      // Escolha do método: prefere o código do autenticador (dá para digitar no OMNI)
      t.feito.metodo = true;
      const app = page.locator('#idDiv_SAOTCS_Proofs [data-value="PhoneAppOTP"]');
      await ((await app.count()) ? app.first() : page.locator(SEL.metodos).first()).click().catch(() => {});
    } else if (await visivel(page, SEL.continuarConectado)) {
      // "Continuar conectado?": sim, para a sessão durar mais e pedir login menos vezes
      await page.locator(SEL.continuarConectado).first().check().catch(() => {});
      await page.locator('#idSIButton9:visible').first().click().catch(() => {});
      await esperar(1500);
    } else if (await visivel(page, SEL.senha)) {
      if (t.feito.senha) return { ok: false, mensagem: 'A senha não foi aceita. Confira e tente de novo.' };
      t.feito.senha = true;
      await page.locator(SEL.senha).first().fill(t.senha);
      t.senha = null; // não guarda depois de usar
      await page.locator(SEL.avancar).first().click().catch(() => page.keyboard.press('Enter'));
      await esperar(1500);
    } else if (await visivel(page, SEL.email)) {
      if (t.feito.email) return { ok: false, mensagem: 'O usuário não foi aceito. Use o e-mail do banco (ex.: nome@bradesco.com.br).' };
      t.feito.email = true;
      await page.locator(SEL.email).first().fill(t.usuario);
      await page.locator(SEL.avancar).first().click().catch(() => page.keyboard.press('Enter'));
      await esperar(1500);
    }
    await esperar(PASSO_MS);
  }
  return { ok: false, mensagem: 'O login demorou demais para responder. Tente de novo.' };
}

/** Fecha a tentativa e, se entrou, guarda o usuário e tira a pendência. */
async function concluir(r) {
  const t = tentativa;
  if (r.ok) {
    pendentes.confluenceEntrou(t?.usuario);
    await encerrar('Login do Confluence concluído pelo OMNI.');
    return { ok: true };
  }
  if (r.etapa) {
    // Espera o código ou a aprovação, com prazo
    clearTimeout(t.timer);
    t.timer = setTimeout(() => { encerrar('Ninguém completou a segunda etapa em 5 minutos; login cancelado.'); }, ESPERA_SEGUNDA_ETAPA_MS);
    t.timer.unref?.();
    return r;
  }
  await encerrar(`Login do Confluence não deu certo: ${r.mensagem}`);
  return r;
}

/** Começa o login com usuário e senha. Devolve { ok } ou { etapa: 'codigo' | 'aprovar', numero? } ou { ok: false, mensagem }. */
export async function entrar(usuario, senha) {
  if (getSyncStatus()?.isCollecting) return { ok: false, mensagem: 'Tem uma atualização do Confluence rodando agora. Tente de novo quando ela terminar.' };
  if (tentativa) await encerrar('Nova tentativa de login: a anterior foi descartada.');
  const ws = WORKSPACES[0];
  const session = new ConfluenceSession();
  console.log('[Login remoto] Admin pediu para entrar no Confluence pelo OMNI.');
  tentativa = { session, page: null, rootId: ws.rootId, usuario: String(usuario).trim(), senha: String(senha), codigo: null, feito: {}, timer: null };
  try {
    const page = await session.launchContext(true);
    tentativa.page = page;
    await page.goto(`${session.baseUrl}/pages/viewpage.action?pageId=${ws.rootId}`, { waitUntil: 'domcontentloaded', timeout: 45_000 }).catch(() => {});
    return await concluir(await avancar(tentativa));
  } catch (e) {
    await encerrar(`Login do Confluence falhou: ${e?.message || e}`);
    return { ok: false, mensagem: 'Não consegui abrir o Chrome da VDI para entrar. Veja o terminal do OMNI.' };
  } finally {
    if (tentativa) tentativa.senha = null;
  }
}

/** Segunda etapa: o código do autenticador. */
export async function enviarCodigo(codigo) {
  if (!tentativa) return { ok: false, mensagem: 'O login expirou. Comece de novo com usuário e senha.' };
  tentativa.codigo = String(codigo).replace(/\s+/g, '');
  return concluir(await avancar(tentativa));
}

/** Segunda etapa: espera a aprovação no celular (até 90 s por chamada). */
export async function aguardarAprovacao() {
  if (!tentativa) return { ok: false, mensagem: 'O login expirou. Comece de novo com usuário e senha.' };
  tentativa.esperandoAprovacao = true;
  return concluir(await avancar(tentativa, 90_000));
}

export const emAndamento = () => Boolean(tentativa);

