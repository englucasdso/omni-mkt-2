/**
 * Sincronização do GA4 e do Tag Manager com a base local.
 *
 * Relê no Google tudo o que o OMNI já usa (cada leitura guardada na base) e grava de novo.
 * As telas continuam lendo a base, na hora, enquanto ela roda. Roda:
 * - quando um admin pede (máquina do servidor);
 * - sozinha, a cada OMNI_GOOGLE_SINCRONIZAR_HORAS (padrão 4h), se o Google estiver conectado
 *   e o proxy tiver usuário e senha nesta sessão (a senha nunca é gravada: depois de um
 *   reinício, a rodada automática espera alguém informar de novo).
 */
import * as base from '../../repositories/googleBaseRepository.js';
import * as historicoGa4 from '../../repositories/historicoGa4Repository.js';
import * as gov from './governanca.js';
import { status as statusGoogle } from './ga4Client.js';

const HORAS = Math.max(1, Number(process.env.OMNI_GOOGLE_SINCRONIZAR_HORAS) || 4);
const INTERVALO_MS = HORAS * 60 * 60_000;

const estado = {
  rodando: false,
  origem: null,
  fase: '',
  feitos: 0,
  total: 0,
  falhas: [],
  inicio: null,
  fim: null,
  ultimaOk: null,
  erro: null,
  pausada: null,
  proxima: null,
};
Object.assign(estado, (({ ultimaOk, fim, falhas, erro }) => ({ ultimaOk: ultimaOk || null, fim: fim || null, falhas: falhas || [], erro: erro || null }))(base.lerEstado() || {}));

const ROTULO = [
  [/^ga4:propriedades$/, 'propriedades do GA4'],
  [/^ga4:indice-fluxos$/, 'fluxos do GA4'],
  [/^ga4:eventos:/, 'eventos do GA4'],
  [/^ga4:regras:/, 'regras do GA4'],
  [/^ga4:dimensoes:/, 'dimensões do GA4'],
  [/^ga4:historico:/, 'histórico do GA4'],
  [/^gtm:conteineres$/, 'contêineres do Tag Manager'],
  [/^gtm:tags:/, 'tags do Tag Manager'],
  [/^gtm:historico:/, 'versões do Tag Manager'],
];
const rotulo = (chave) => (ROTULO.find(([r]) => r.test(chave)) || [null, chave])[1];

/** Relê uma chave da base no Google. Chave desconhecida: ignora. */
export async function atualizarChave(chave) {
  const p = chave.split(':');
  const atualizar = { atualizar: true };
  if (chave === 'ga4:propriedades') return gov.propriedadesGa4(atualizar);
  if (chave === 'ga4:indice-fluxos') return gov.indiceFluxos(atualizar);
  if (chave === 'gtm:conteineres') return gov.conteineresGtm(atualizar);
  if (p[0] === 'ga4' && p[1] === 'eventos') return gov.eventosGa4(p[2], atualizar);
  if (p[0] === 'ga4' && p[1] === 'regras') return gov.regrasGa4(p[2], atualizar);
  if (p[0] === 'ga4' && p[1] === 'dimensoes') return gov.dimensoesGa4(p[2], atualizar);
  if (p[0] === 'ga4' && p[1] === 'historico') return atualizarHistoricoGa4(p[2]);
  if (p[0] === 'gtm' && p[1] === 'tags') return gov.tagsGtm(p[2], p[3], atualizar);
  if (p[0] === 'gtm' && p[1] === 'historico') return gov.historicoGtm(p[2], p[3], atualizar);
  return null;
}

/** Histórico do GA4: compara a configuração de agora com a última lida e guarda o que mudou. */
export async function atualizarHistoricoGa4(propriedade) {
  const pid = String(propriedade || '').replace(/\D/g, '');
  const anterior = historicoGa4.obter(pid);
  const foto = await gov.fotoGa4(pid);
  // Se as regras não puderam ser lidas agora, mantém as da foto anterior (não é remoção)
  const itens = foto.regrasLidas ? foto.itens : [...foto.itens, ...((anterior?.foto || []).filter((i) => i.tipo === 'regra'))];
  const mudancas = anterior ? gov.diffFotos(anterior.foto, itens) : [];
  return { ...historicoGa4.registrar(pid, itens, mudancas), regrasLidas: foto.regrasLidas };
}

/**
 * O que sincronizar: as listas de propriedades e contêineres, tudo o que já está na base
 * e o histórico das propriedades já acompanhadas. Ordem: listas primeiro, depois o resto.
 */
export function chavesParaSincronizar(naBase, propriedadesComHistorico = []) {
  const chaves = new Set(['ga4:propriedades', 'gtm:conteineres', ...naBase]);
  for (const pid of propriedadesComHistorico) chaves.add(`ga4:historico:${pid}`);
  const ordem = (c) => (c === 'ga4:propriedades' || c === 'gtm:conteineres' ? 0 : c === 'ga4:indice-fluxos' ? 1 : 2);
  return [...chaves].filter((c) => ROTULO.some(([r]) => r.test(c))).sort((a, b) => ordem(a) - ordem(b) || a.localeCompare(b));
}

/** Motivo para não rodar agora (sem Google conectado, ou proxy sem senha nesta sessão). */
export function motivoParaNaoRodar(st = statusGoogle()) {
  if (!st.clienteEncontrado) return 'A credencial do Google não está configurada neste servidor.';
  if (!st.conectado) return 'O Google não está conectado. Conecte em Configurações › Integrações.';
  if (st.proxyPedeCredencial) return 'Falta o usuário e a senha do proxy desde que o OMNI abriu. Informe em Configurações › Integrações.';
  return null;
}

const pidsDoHistorico = (chaves) => [...new Set(chaves.filter((c) => /^ga4:(eventos|dimensoes):/.test(c)).map((c) => c.split(':')[2]))];

function salvarEstado() {
  try {
    base.gravarEstado({ ultimaOk: estado.ultimaOk, fim: estado.fim, falhas: estado.falhas.slice(0, 20), erro: estado.erro });
  } catch (e) {
    console.warn(`[GA4/GTM] Não gravou a situação da sincronização: ${e.message}`);
  }
}

export function situacao() {
  return { ...estado, falhas: estado.falhas.slice(0, 20), intervaloHoras: HORAS };
}

/**
 * Roda a sincronização (uma por vez). Não espera terminar: quem chamou acompanha por situacao().
 * Devolve false se já havia uma rodando ou se não dá para rodar agora.
 */
export function sincronizar(origem = 'manual') {
  if (estado.rodando) return { iniciada: false, motivo: 'Já tem uma sincronização do GA4 e do Tag Manager em andamento.' };
  const motivo = motivoParaNaoRodar();
  if (motivo) {
    estado.pausada = motivo;
    return { iniciada: false, motivo };
  }
  const naBase = base.listarChaves().map((c) => c.chave);
  const chaves = chavesParaSincronizar(naBase, pidsDoHistorico(naBase));
  Object.assign(estado, { rodando: true, origem, fase: 'Começando', feitos: 0, total: chaves.length, falhas: [], inicio: new Date().toISOString(), fim: null, erro: null, pausada: null });
  const t0 = Date.now();
  console.log(`[GA4/GTM] Sincronização ${origem} começou: ${chaves.length} leituras.`);

  (async () => {
    const fila = [...chaves];
    let bloqueio = null;
    const trabalhar = async () => {
      while (fila.length && !bloqueio) {
        const chave = fila.shift();
        estado.fase = `Lendo ${rotulo(chave)}`;
        try {
          const r = await atualizarChave(chave);
          if (r?.desatualizado) throw new Error(r.aviso || 'o Google não respondeu');
        } catch (e) {
          // Proxy ou login: nada mais vai passar, então para aqui
          if (e?.etapa === 'proxy' || e?.etapa === 'login' || e?.etapa === 'token' || e?.etapa === 'credencial') bloqueio = e.message;
          estado.falhas.push({ chave, rotulo: rotulo(chave), erro: String(e?.message || e).slice(0, 200) });
        }
        estado.feitos += 1;
        if (estado.feitos % 10 === 0) console.log(`[GA4/GTM] ${estado.feitos}/${estado.total} leituras (${estado.falhas.length} falhas).`);
      }
    };
    // As listas primeiro (as outras dependem delas), depois 3 leituras de cada vez
    const ehLista = (c) => /^(ga4:propriedades|gtm:conteineres|ga4:indice-fluxos)$/.test(c);
    const resto = fila.filter((c) => !ehLista(c));
    fila.splice(0, fila.length, ...fila.filter(ehLista));
    await trabalhar();
    fila.push(...resto);
    await Promise.all([trabalhar(), trabalhar(), trabalhar()]);
    estado.erro = bloqueio;
    estado.fim = new Date().toISOString();
    if (!bloqueio) estado.ultimaOk = estado.fim;
    estado.rodando = false;
    estado.fase = bloqueio ? 'Parou' : 'Concluída';
    salvarEstado();
    console.log(`[GA4/GTM] Sincronização ${bloqueio ? `parou: ${bloqueio}` : 'concluída'} em ${Math.round((Date.now() - t0) / 1000)} s · ${estado.feitos}/${estado.total} leituras · ${estado.falhas.length} falhas.`);
  })().catch((e) => {
    Object.assign(estado, { rodando: false, fase: 'Parou', erro: String(e?.message || e), fim: new Date().toISOString() });
    salvarEstado();
    console.error(`[GA4/GTM] Sincronização falhou: ${e?.message || e}`);
  });
  return { iniciada: true };
}

/**
 * Logo depois de alguém informar a senha do proxy: se a base está atrasada (ou a rodada
 * automática não conseguiu rodar), sincroniza já, sem esperar o próximo horário.
 */
export function sincronizarSeAtrasada() {
  if (estado.rodando || !base.listarChaves().length) return null;
  const atrasada = !estado.ultimaOk || Date.now() - Date.parse(estado.ultimaOk) > INTERVALO_MS || Boolean(estado.pausada);
  return atrasada ? sincronizar('automatica') : null;
}

let relogio = null;
/** Agenda a rodada automática. Primeira rodada 2 minutos depois do servidor abrir. */
export function iniciarAgendamento() {
  if (relogio || process.env.OMNI_GOOGLE_SINCRONIZAR === '0') return;
  const rodar = () => {
    estado.proxima = new Date(Date.now() + INTERVALO_MS).toISOString();
    if (!base.listarChaves().length) return; // nada em uso ainda
    const r = sincronizar('automatica');
    if (!r.iniciada && r.motivo && !estado.rodando) console.log(`[GA4/GTM] Sincronização automática não rodou: ${r.motivo}`);
  };
  estado.proxima = new Date(Date.now() + 2 * 60_000).toISOString();
  setTimeout(() => { rodar(); relogio = setInterval(rodar, INTERVALO_MS); relogio.unref?.(); }, 2 * 60_000).unref?.();
  console.log(`[GA4/GTM] Sincronização automática a cada ${HORAS} h.`);
}
