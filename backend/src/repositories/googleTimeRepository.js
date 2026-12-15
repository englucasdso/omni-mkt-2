/**
 * O que é do time no GA4/GTM, guardado no servidor (fora do Git, em backend/data/):
 * - a fonte do time: a propriedade e os contêineres que as telas usam para todo mundo;
 * - a cota do dia: quantas sincronizações manuais o time já fez hoje (dia de Brasília), e quem.
 * Gravação atômica: arquivo temporário + renomear.
 */
import fs from 'fs';
import path from 'path';
import { diaDeBrasilia } from '../services/agendaDiaria.js';

const DIR = () => path.resolve(process.env.OMNI_DATA_DIR || path.resolve(process.cwd(), 'backend/data'));
const ARQ_FONTE = 'google-fonte-do-time.json';
const ARQ_COTA = 'google-cota.json';

function lerJson(nome) {
  try { return JSON.parse(fs.readFileSync(path.join(DIR(), nome), 'utf8')); } catch { return null; }
}
function gravarJson(nome, valor) {
  fs.mkdirSync(DIR(), { recursive: true });
  const destino = path.join(DIR(), nome);
  fs.writeFileSync(`${destino}.tmp`, JSON.stringify(valor, null, 2), 'utf8');
  fs.renameSync(`${destino}.tmp`, destino);
}

/* ---------- Fonte do time ---------- */

/** { propriedade, conteineres: ["contaId:id"], por, em } ou null se ninguém definiu. */
export function lerFonte() {
  const f = lerJson(ARQ_FONTE);
  return f && typeof f.propriedade === 'string' && Array.isArray(f.conteineres) ? f : null;
}

export function gravarFonte(propriedade, conteineres, por) {
  const pid = String(propriedade || '').replace(/\D/g, '');
  if (!pid) throw Object.assign(new Error('Escolha uma propriedade do GA4.'), { status: 400 });
  const lista = [...new Set((Array.isArray(conteineres) ? conteineres : []).map(String).filter((c) => /^\d+:\d+$/.test(c)))];
  const fonte = { propriedade: pid, conteineres: lista, por: por || 'máquina do servidor', em: new Date().toISOString() };
  gravarJson(ARQ_FONTE, fonte);
  return fonte;
}

/* ---------- Cota diária do time ---------- */

/** Usos de hoje (zera à meia-noite de Brasília). */
export function usosDeHoje(agora = Date.now()) {
  const c = lerJson(ARQ_COTA);
  return c && c.dia === diaDeBrasilia(agora) && Array.isArray(c.usos) ? c.usos : [];
}

export function situacaoCota(limite, agora = Date.now()) {
  const usos = usosDeHoje(agora);
  return { limite, usados: usos.length, restam: Math.max(0, limite - usos.length), usos };
}

/** Conta um uso de hoje (só quando a sincronização manual termina sem parar no meio). */
export function registrarUso(quem, agora = Date.now()) {
  const usos = [...usosDeHoje(agora), { quem: quem || 'máquina do servidor', em: new Date(agora).toISOString() }];
  gravarJson(ARQ_COTA, { dia: diaDeBrasilia(agora), usos });
  return usos;
}
