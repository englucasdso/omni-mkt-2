/**
 * Histórico da configuração do GA4 percebido pelo OMNI. Fica em
 * backend/data/historico-ga4.json, por propriedade:
 *   { "216010412": { "foto": [...itens], "lidoEm": "...", "mudancas": [{ "em": "...", "acao", "tipo", "nome", "antes", "depois" }] } }
 * Gravação atômica (arquivo temporário + renomear).
 */
import fs from 'fs';
import path from 'path';

const DATA_DIR = process.env.OMNI_DATA_DIR || path.resolve(process.cwd(), 'backend/data');
const ARQUIVO = path.resolve(DATA_DIR, 'historico-ga4.json');
const MAXIMO = 500; // mudanças guardadas por propriedade

function ler() {
  try { return JSON.parse(fs.readFileSync(ARQUIVO, 'utf8')) || {}; } catch { return {}; }
}

function gravar(dados) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${ARQUIVO}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(dados, null, 2), 'utf8');
  fs.renameSync(tmp, ARQUIVO);
}

export function obter(pid) {
  return ler()[pid] || null;
}

/** Guarda a foto nova e as mudanças encontradas (as mais recentes primeiro). */
export function registrar(pid, foto, mudancas, em = new Date().toISOString()) {
  const dados = ler();
  const atual = dados[pid] || { mudancas: [] };
  const novas = mudancas.map((m) => ({ em, ...m }));
  dados[pid] = {
    foto,
    lidoEm: em,
    desde: atual.desde || em,
    mudancas: [...novas, ...(atual.mudancas || [])].slice(0, MAXIMO),
  };
  gravar(dados);
  return dados[pid];
}
