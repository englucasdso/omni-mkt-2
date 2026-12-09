/**
 * Trilhas: a descrição de cada trilha (backend/data/trilhas.json) e o que cada pessoa
 * já leu (backend/data/trilhas-progresso.json, por e-mail). Os documentos e a ordem
 * ficam no controle de documentos (campos trilha e posicao).
 * Gravação atômica (arquivo temporário + renomear).
 */
import fs from 'fs';
import path from 'path';

const DATA_DIR = process.env.OMNI_DATA_DIR || path.resolve(process.cwd(), 'backend/data');
const ARQ_TRILHAS = () => path.resolve(DATA_DIR, 'trilhas.json');
const ARQ_PROGRESSO = () => path.resolve(DATA_DIR, 'trilhas-progresso.json');

function ler(arquivo) {
  try { return JSON.parse(fs.readFileSync(arquivo, 'utf8')) || {}; } catch { return {}; }
}
function gravar(arquivo, dados) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${arquivo}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(dados, null, 2), 'utf8');
  fs.renameSync(tmp, arquivo);
}
const texto = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/** { "Primeiro mapa": { "descricao": "...", "ordem": 1 } } */
export function listarTrilhas() {
  return ler(ARQ_TRILHAS());
}

export function definirTrilha(nome, { descricao, ordem } = {}) {
  const n = texto(nome, 60);
  if (!n) throw Object.assign(new Error('Informe o nome da trilha.'), { status: 400 });
  const dados = ler(ARQ_TRILHAS());
  const atual = dados[n] || {};
  dados[n] = {
    descricao: descricao === undefined ? atual.descricao || '' : texto(descricao, 200),
    ordem: ordem === undefined ? atual.ordem ?? null : Number.isFinite(Number(ordem)) ? Number(ordem) : null,
  };
  gravar(ARQ_TRILHAS(), dados);
  return dados;
}

/** Ids dos documentos que a pessoa marcou como lidos. */
export function lidosDe(usuario) {
  return ler(ARQ_PROGRESSO())[String(usuario || '').toLowerCase()] || [];
}

export function marcarLido(usuario, docId, lido) {
  const u = String(usuario || '').toLowerCase();
  const id = texto(docId, 80);
  if (!u || !id) throw Object.assign(new Error('Faltou o documento.'), { status: 400 });
  const dados = ler(ARQ_PROGRESSO());
  const lista = new Set(dados[u] || []);
  if (lido) lista.add(id); else lista.delete(id);
  dados[u] = [...lista];
  gravar(ARQ_PROGRESSO(), dados);
  return dados[u];
}
