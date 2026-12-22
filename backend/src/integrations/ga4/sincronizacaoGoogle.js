/**
 * Sincronização do GA4 e do Tag Manager com a base local.
 *
 * Cada sincronização é uma leitura completa: todas as propriedades do GA4 e todos os
 * contêineres do Tag Manager que o login enxerga (eventos, regras, dimensões, combinações
 * das telas, histórico, tags e versões), em segundo plano e fatiada no tempo: cada API do Google tem um
 * ritmo máximo por minuto (ritmoGoogle.js) e, se o Google pedir, o OMNI espera e tenta de novo.
 * O histórico do Tag Manager só é relido quando o contêiner ganhou versão nova.
 * No fim fica tudo indexado na base local, e as telas só consultam a base.
 *
 * Quando roda:
 * - automática, nos dias úteis a cada 2 horas (OMNI_GOOGLE_HORARIOS, padrão 08:00, 10:00, 12:00,
 *   14:00 e 16:00 de Brasília; PR 79). Se faltar a senha do proxy (nunca é gravada; some quando o
 *   servidor reinicia), não roda, avisa o admin no topo e roda assim que ele informar a senha;
 * - manual, pelo botão: só o admin (PR 79), sem cota. A cota do time (OMNI_GOOGLE_COTA_DIA)
 *   continua valendo para quem chamar sem ser admin, mas a tela não oferece mais o botão.
 * Uma por vez. Se parar no meio (proxy, login), cada leitura que não foi refeita fica como estava.
 */
import * as base from '../../repositories/googleBaseRepository.js';
import * as historicoGa4 from '../../repositories/historicoGa4Repository.js';
import * as time from '../../repositories/googleTimeRepository.js';
import * as gov from './governanca.js';
import { status as statusGoogle, quandoAguardarLimite } from './ga4Client.js';
import { agendarDiario, lerHorarios } from '../../services/agendaDiaria.js';

const HORARIOS = lerHorarios(process.env.OMNI_GOOGLE_HORARIOS || process.env.OMNI_GOOGLE_HORARIO, ['08:00', '10:00', '12:00', '14:00', '16:00']);
const HORARIO = HORARIOS[0];
const COTA_DIA = Math.max(0, Number.parseInt(process.env.OMNI_GOOGLE_COTA_DIA ?? '2', 10) || 0);
const PARALELO = Math.min(5, Math.max(1, Number(process.env.OMNI_GOOGLE_PARALELO) || 3));
const PAUSA_MS = Math.max(0, Number(process.env.OMNI_GOOGLE_PAUSA_MS ?? 300));

const novoProgresso = () => ({ ga4: { feitos: 0, total: 0 }, gtm: { feitos: 0, total: 0 } });

const estado = {
  rodando: false,
  origem: null,
  quem: null,
  fase: '',
  feitos: 0,
  total: 0,
  partes: novoProgresso(),
  falhas: [],
  inicio: null,
  fim: null,
  ultimaOk: null,
  /** Último horário automático pulado por leitura recente */
  ultimoPulo: null,
  erro: null,
  pausada: null,
  avisoAutomatica: null,
  proxima: null,
};
Object.assign(estado, (({ ultimaOk, fim, falhas, erro, avisoAutomatica }) => ({
  ultimaOk: ultimaOk || null, fim: fim || null, falhas: falhas || [], erro: erro || null, avisoAutomatica: avisoAutomatica || null,
}))(base.lerEstado() || {}));

const ROTULO = [
  [/^ga4:propriedades$/, 'propriedades do GA4'],
  [/^ga4:indice-fluxos$/, 'fluxos do GA4'],
  [/^ga4:eventos:/, 'eventos do GA4'],
  [/^ga4:regras:/, 'regras do GA4'],
  [/^ga4:dimensoes:/, 'dimensões do GA4'],
  [/^ga4:historico:/, 'histórico do GA4'],
  [/^ga4:combinacoes:/, 'combinações das telas no GA4'],
  [/^gtm:conteineres$/, 'contêineres do Tag Manager'],
  [/^gtm:tags:/, 'tags do Tag Manager'],
  [/^gtm:historico:/, 'versões do Tag Manager'],
];
const rotulo = (chave) => (ROTULO.find(([r]) => r.test(chave)) || [null, chave])[1];
const LISTAS = ['ga4:propriedades', 'gtm:conteineres', 'ga4:indice-fluxos'];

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
  if (p[0] === 'ga4' && p[1] === 'combinacoes') return gov.combinacoesGa4(p[2], atualizar);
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
 * Tudo o que a leitura completa relê depois das listas: para cada propriedade, eventos,
 * regras, dimensões e histórico; para cada contêiner, tags e versões. Junta o que já está
 * na base (nada que alguém usa fica para trás). Agrupado por propriedade e por contêiner.
 */
export function chavesCompletas(propriedades = [], conteineres = [], naBase = []) {
  const chaves = [];
  for (const p of propriedades) {
    const pid = String(p?.id || '').replace(/\D/g, '');
    // combinacoes depois de dimensoes: usa as dimensões recém-lidas
    if (pid) chaves.push(`ga4:eventos:${pid}`, `ga4:regras:${pid}`, `ga4:dimensoes:${pid}`, `ga4:combinacoes:${pid}`, `ga4:historico:${pid}`);
  }
  for (const c of conteineres) {
    if (c?.contaId && c?.id) chaves.push(`gtm:tags:${c.contaId}:${c.id}`, `gtm:historico:${c.contaId}:${c.id}`);
  }
  for (const c of naBase) {
    if (!LISTAS.includes(c) && ROTULO.some(([r]) => r.test(c))) chaves.push(c);
  }
  return [...new Set(chaves)];
}

/** A propriedade ou o contêiner de uma chave ("ga4:123", "gtm:1:2"); listas: null. */
export function entidadeDaChave(chave) {
  const p = String(chave).split(':');
  if (p[0] === 'ga4' && p.length === 3) return `ga4:${p[2]}`;
  if (p[0] === 'gtm' && p.length === 4) return `gtm:${p[2]}:${p[3]}`;
  return null;
}

/** Motivo para não rodar agora (sem Google conectado, ou proxy sem senha nesta sessão). */
export function motivoParaNaoRodar(st = statusGoogle()) {
  if (!st.clienteEncontrado) return 'A credencial do Google não está configurada neste servidor.';
  if (!st.conectado) return 'O Google não está conectado. Conecte em Configurações › Integrações.';
  if (st.proxyPedeCredencial) return 'Falta o usuário e a senha do proxy desde que o OMNI abriu. O admin informa pelo aviso no topo do OMNI.';
  return null;
}

function salvarEstado() {
  try {
    base.gravarEstado({ ultimaOk: estado.ultimaOk, fim: estado.fim, falhas: estado.falhas.slice(0, 20), erro: estado.erro, avisoAutomatica: estado.avisoAutomatica });
  } catch (e) {
    console.warn(`[GA4/GTM] Não gravou a situação da sincronização: ${e.message}`);
  }
}

export function situacao(agora = Date.now()) {
  const passou = estado.rodando && estado.inicio ? agora - Date.parse(estado.inicio) : 0;
  const restanteSeg = estado.rodando && estado.feitos > 3 && estado.total > estado.feitos
    ? Math.round(((passou / estado.feitos) * (estado.total - estado.feitos)) / 1000)
    : null;
  return {
    ...estado,
    falhas: estado.falhas.slice(0, 20),
    percentual: estado.total ? Math.min(100, Math.round((estado.feitos / estado.total) * 100)) : 0,
    restanteSeg,
    horarioAutomatica: HORARIO,
    horariosAutomaticos: HORARIOS,
    proxima: proximaAutomatica(),
    // A próxima rodada automática vai ser pulada (leitura completa há menos de 1 h)
    proximaPula: (() => { const p = proximaAutomatica(); return Boolean(p && pularHorario(estado.ultimaOk, Date.parse(p))); })(),
    cota: time.situacaoCota(COTA_DIA, agora),
    // Propriedades do GA4 pausadas por estarem perto do fim da cota do Google (PR 68)
    cotaGa4: gov.situacaoCotaGa4(),
  };
}

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

// Quando o Google pede para ir mais devagar, a tela de progresso mostra a espera (não é falha)
quandoAguardarLimite(({ api, segundos }) => {
  if (estado.rodando) estado.fase = `Respeitando o limite por minuto do ${api}: continua em ${segundos} s`;
});
const bloqueia = (e) => ['proxy', 'login', 'token', 'credencial'].includes(e?.etapa);

/**
 * Começa uma leitura completa (uma por vez). Não espera terminar: quem chamou acompanha
 * por situacao(). Manual confere a cota do time antes. Devolve { iniciada, motivo?, codigo? }.
 * opcoes.ler e opcoes.status existem para os testes.
 */
export function sincronizar(origem = 'manual', opcoes = {}) {
  const ler = opcoes.ler || atualizarChave;
  if (estado.rodando) return { iniciada: false, codigo: 'andamento', motivo: 'Já tem uma sincronização do GA4 e do Tag Manager em andamento.' };
  if (origem === 'manual' && !opcoes.semCota) {
    const cota = time.situacaoCota(COTA_DIA);
    if (cota.restam <= 0) {
      return { iniciada: false, codigo: 'cota', motivo: `O time já usou as ${cota.limite} sincronizações de hoje. Libera de novo à meia-noite; as automáticas continuam.` };
    }
  }
  const motivo = motivoParaNaoRodar(opcoes.status || statusGoogle());
  if (motivo) {
    estado.pausada = motivo;
    return { iniciada: false, codigo: 'google', motivo };
  }
  Object.assign(estado, {
    rodando: true, origem, quem: origem === 'manual' ? (opcoes.quem || 'máquina do servidor') : null,
    fase: 'Lendo as listas de propriedades e contêineres', feitos: 0, total: LISTAS.length, partes: novoProgresso(),
    falhas: [], inicio: new Date().toISOString(), fim: null, erro: null, pausada: null,
  });
  const t0 = Date.now();
  console.log(`[GA4/GTM] Sincronização ${origem}${estado.quem ? ` (${estado.quem})` : ''} começou: leitura completa.`);

  const pronto = (async () => {
    let bloqueio = null;
    const falhou = (chave, e) => {
      if (bloqueia(e)) bloqueio = e.message;
      estado.falhas.push({ chave, rotulo: rotulo(chave), erro: String(e?.message || e).slice(0, 200) });
    };

    // 1. As listas: o que existe para ler
    const listas = {};
    for (const chave of LISTAS) {
      if (bloqueio) break;
      estado.fase = `Lendo ${rotulo(chave)}`;
      try {
        const r = await ler(chave);
        listas[chave] = r;
        if (r?.desatualizado) falhou(chave, new Error(r.aviso || 'o Google não respondeu'));
      } catch (e) {
        falhou(chave, e);
      }
      estado.feitos += 1;
    }

    // 2. Cada propriedade e cada contêiner, em lotes de PARALELO, com pausa
    if (!bloqueio) {
      const naBase = base.listarChaves().map((c) => c.chave);
      const fila = chavesCompletas(listas['ga4:propriedades']?.itens || [], listas['gtm:conteineres']?.itens || [], naBase);
      const faltam = new Map();
      for (const c of fila) {
        const ent = entidadeDaChave(c);
        if (ent) faltam.set(ent, (faltam.get(ent) || 0) + 1);
      }
      for (const ent of faltam.keys()) estado.partes[ent.startsWith('ga4') ? 'ga4' : 'gtm'].total += 1;
      estado.total = estado.feitos + fila.length;
      const trabalhar = async () => {
        while (fila.length && !bloqueio) {
          const chave = fila.shift();
          estado.fase = `Lendo ${rotulo(chave)}`;
          try {
            const r = await ler(chave);
            if (r?.desatualizado) throw new Error(r.aviso || 'o Google não respondeu');
          } catch (e) {
            falhou(chave, e);
          }
          estado.feitos += 1;
          const ent = entidadeDaChave(chave);
          if (ent) {
            const n = faltam.get(ent) - 1;
            faltam.set(ent, n);
            if (n === 0) estado.partes[ent.startsWith('ga4') ? 'ga4' : 'gtm'].feitos += 1;
          }
          if (estado.feitos % 20 === 0) console.log(`[GA4/GTM] ${estado.feitos}/${estado.total} leituras (${estado.falhas.length} falhas).`);
          if (PAUSA_MS && fila.length) await esperar(PAUSA_MS);
        }
      };
      await Promise.all(Array.from({ length: PARALELO }, trabalhar));
    }

    estado.erro = bloqueio;
    estado.fim = new Date().toISOString();
    if (!bloqueio) {
      estado.ultimaOk = estado.fim;
      estado.avisoAutomatica = null;
      if (origem === 'manual' && !opcoes.semCota) time.registrarUso(estado.quem);
    }
    estado.rodando = false;
    estado.fase = bloqueio ? 'Parou' : 'Concluída';
    salvarEstado();
    console.log(`[GA4/GTM] Sincronização ${bloqueio ? `parou: ${bloqueio}` : 'concluída'} em ${Math.round((Date.now() - t0) / 1000)} s · ${estado.feitos}/${estado.total} leituras · ${estado.falhas.length} falhas${origem === 'manual' && !bloqueio ? ' · 1 da cota de hoje' : ''}.`);
  })().catch((e) => {
    Object.assign(estado, { rodando: false, fase: 'Parou', erro: String(e?.message || e), fim: new Date().toISOString() });
    salvarEstado();
    console.error(`[GA4/GTM] Sincronização falhou: ${e?.message || e}`);
  });
  return { iniciada: true, pronto };
}

/** Rodada automática do dia: sem senha do proxy (ou sem Google), não roda e deixa o aviso. */
/** Leitura completa há menos disso: o horário automático é pulado (PR 82). OMNI_GOOGLE_INTERVALO_MIN muda. */
export const INTERVALO_MINIMO_MS = Math.max(0, Number(process.env.OMNI_GOOGLE_INTERVALO_MIN ?? 60)) * 60 * 1000;

/** Motivo para pular o horário automático (puro, para testar) */
export function pularHorario(ultimaOk, agora = Date.now(), intervalo = INTERVALO_MINIMO_MS) {
  const t = Date.parse(ultimaOk || '');
  if (!intervalo || !Number.isFinite(t) || agora - t >= intervalo) return null;
  const hora = new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
  return `Horário pulado: o GA4 e o Tag Manager foram lidos por completo às ${hora}.`;
}

export function rodarAutomatica(opcoes = {}) {
  const pular = estado.rodando ? null : pularHorario(estado.ultimaOk);
  if (pular) {
    estado.ultimoPulo = { em: new Date().toISOString(), motivo: pular };
    console.log(`[GA4/GTM] ${pular}`);
    return { iniciada: false, codigo: 'recente', motivo: pular };
  }
  const r = sincronizar('automatica', opcoes);
  if (!r.iniciada && r.codigo === 'google') {
    estado.avisoAutomatica = `A sincronização automática não rodou: ${r.motivo}`;
    salvarEstado();
    console.log(`[GA4/GTM] ${estado.avisoAutomatica}`);
  }
  return r;
}

/**
 * Logo depois de alguém informar a senha do proxy: se a automática não conseguiu rodar
 * (ou nunca houve uma leitura completa), roda agora. Não gasta cota.
 */
export function sincronizarSeAtrasada() {
  if (estado.rodando) return null;
  return estado.avisoAutomatica || !estado.ultimaOk ? sincronizar('automatica') : null;
}

let agendas = [];
function proximaAutomatica() {
  const ps = agendas.map((a) => a.proxima()).sort((a, b) => a - b);
  return ps.length ? new Date(ps[0]).toISOString() : null;
}
/** Agenda as rodadas automáticas dos dias úteis. OMNI_GOOGLE_SINCRONIZAR=0 desliga. */
export function iniciarAgendamento() {
  if (agendas.length || process.env.OMNI_GOOGLE_SINCRONIZAR === '0') return;
  agendas = HORARIOS.map((h) => agendarDiario('GA4/GTM', h, () => { rodarAutomatica(); }, { soDiasUteis: true }));
  console.log(`[GA4/GTM] Sincronização automática nos dias úteis às ${HORARIOS.join(', ')}; manual só pelo admin.`);
}

/** Só para os testes: volta ao estado inicial. */
export function _reiniciarParaTeste() {
  Object.assign(estado, { rodando: false, origem: null, quem: null, fase: '', feitos: 0, total: 0, partes: novoProgresso(), falhas: [], inicio: null, fim: null, ultimaOk: null, erro: null, pausada: null, avisoAutomatica: null });
}
