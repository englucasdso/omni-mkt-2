/**
 * Atualização automática do Confluence (enquanto não há a API oficial): leitura completa
 * nos dias úteis às 07:00 e às 16:00 de Brasília (OMNI_CONFLUENCE_HORARIOS), sem ninguém clicar.
 * OMNI_CONFLUENCE_AUTOMATICA=0 desliga; OMNI_CONFLUENCE_ESPACOS escolhe os espaços (padrão: o primeiro).
 *
 * Roda sempre em segundo plano: se a sessão do Confluence tiver vencido, não abre a janela
 * de login (não tem ninguém olhando); registra o pedido de login para o admin (PR 79: ele entra pelo OMNI,
 * de qualquer computador) e o inventário anterior fica intacto. Assim que ele entra, a rodada perdida roda.
 * Se já houver uma atualização rodando, pula o horário. O resultado fica em
 * backend/data/confluence-automatica.json e aparece para todos.
 */
import fs from 'fs';
import path from 'path';
import { runCollection, getSyncStatus } from '../integrations/confluenceClient.js';
import { WORKSPACES } from '../config/workspaces.js';
import { agendarDiario, lerHorarios } from './agendaDiaria.js';

const HORARIOS = lerHorarios(process.env.OMNI_CONFLUENCE_HORARIOS, ['07:00', '16:00']);
const ARQ = () => path.resolve(process.env.OMNI_DATA_DIR || path.resolve(process.cwd(), 'backend/data'), 'confluence-automatica.json');

/** Espaços da rodada automática: os ids em OMNI_CONFLUENCE_ESPACOS ou, sem nada, o espaço padrão. */
export function espacosAutomaticos(texto = process.env.OMNI_CONFLUENCE_ESPACOS) {
  const ids = String(texto || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  const lista = ids.length ? WORKSPACES.filter((w) => ids.includes(w.id)) : [WORKSPACES[0]];
  return lista.length ? lista : [WORKSPACES[0]];
}

let agendas = [];

function lerUltima() {
  try { return JSON.parse(fs.readFileSync(ARQ(), 'utf8')); } catch { return null; }
}
function gravarUltima(r) {
  try {
    fs.mkdirSync(path.dirname(ARQ()), { recursive: true });
    fs.writeFileSync(`${ARQ()}.tmp`, JSON.stringify(r, null, 2), 'utf8');
    fs.renameSync(`${ARQ()}.tmp`, ARQ());
  } catch (e) {
    console.warn(`[Confluence automático] Não gravou o resultado: ${e.message}`);
  }
}

/** Situação para as telas: horários, próxima rodada e o resultado da última. */
export function situacao() {
  const proximas = agendas.map((a) => a.proxima()).sort((a, b) => a - b);
  return {
    ligada: agendas.length > 0,
    horarios: HORARIOS,
    proxima: proximas.length ? new Date(proximas[0]).toISOString() : null,
    ultima: lerUltima(),
  };
}

/** Uma rodada: leitura completa de cada espaço, um depois do outro. */
export async function rodar(horario = 'agora', coletar = runCollection) {
  const resultados = [];
  for (const ws of espacosAutomaticos()) {
    const t0 = Date.now();
    console.log(`[Confluence automático] ${horario}: atualizando ${ws.name}…`);
    try {
      const linhas = await coletar(ws.rootId, null, { mode: 'full', forceRefresh: true, workspace: ws, semJanela: true, origem: 'automatica' });
      resultados.push({ espaco: ws.name, ok: true, paginas: Array.isArray(linhas) ? linhas.length : null });
      console.log(`[Confluence automático] ${ws.name}: concluída em ${Math.round((Date.now() - t0) / 1000)} s.`);
    } catch (e) {
      const andamento = /em andamento/i.test(String(e?.message));
      const mensagem = andamento ? 'Já havia uma atualização rodando; este horário foi pulado.' : String(e?.message || e);
      resultados.push({ espaco: ws.name, ok: false, mensagem });
      console.warn(`[Confluence automático] ${ws.name}: não atualizou: ${mensagem}`);
    }
  }
  const r = { horario, em: new Date().toISOString(), ok: resultados.every((x) => x.ok), resultados };
  gravarUltima(r);
  return r;
}

/** Logo depois do admin entrar pelo OMNI: roda a atualização que ficou para trás (se nada estiver rodando). */
export function rodarSeAtrasada() {
  if (getSyncStatus()?.isCollecting) return null;
  console.log('[Confluence automático] Login feito pelo OMNI: rodando a atualização que ficou para trás.');
  return rodar('depois do login').catch((e) => console.warn(`[Confluence automático] ${e?.message || e}`));
}

export function iniciarAgendamento() {
  if (agendas.length || process.env.OMNI_CONFLUENCE_AUTOMATICA === '0') return;
  agendas = HORARIOS.map((h) => agendarDiario('Confluence', h, () => rodar(h), { soDiasUteis: true }));
  console.log(`[Confluence automático] Atualização completa nos dias úteis às ${HORARIOS.join(' e ')} (${espacosAutomaticos().map((w) => w.name).join(', ')}).`);
}
