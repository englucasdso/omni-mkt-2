/**
 * De-para manual: qual evento do GA4 corresponde a qual mapa (e tela), quando o OMNI
 * não consegue ligar sozinho. Fica em backend/data/depara-eventos.json, por propriedade:
 *   { "216010412": { "ga4_consorcio_sucesso": [{ "mapaId": "123", "tela": 4, "por": "...", "em": "..." }] } }
 * Gravação atômica (arquivo temporário + renomear), como o inventário.
 */
import fs from 'fs';
import path from 'path';

const DATA_DIR = process.env.OMNI_DATA_DIR || path.resolve(process.cwd(), 'backend/data');
const ARQUIVO = path.resolve(DATA_DIR, 'depara-eventos.json');

function ler() {
  try { return JSON.parse(fs.readFileSync(ARQUIVO, 'utf8')) || {}; } catch { return {}; }
}

function gravar(dados) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${ARQUIVO}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(dados, null, 2), 'utf8');
  fs.renameSync(tmp, ARQUIVO);
}

const limparId = (v) => String(v || '').replace(/\D/g, '');

export function listar(propriedade) {
  return ler()[limparId(propriedade)] || {};
}

/** Liga (ou desliga) um evento a um mapa. Devolve o de-para atualizado da propriedade. */
export function definir(propriedade, evento, mapaId, tela, ligar, por = '') {
  const pid = limparId(propriedade);
  const nome = String(evento || '').trim();
  const mid = String(mapaId || '').trim();
  if (!pid || !nome || !mid) throw Object.assign(new Error('Faltou a propriedade, o evento ou o mapa.'), { status: 400 });
  const dados = ler();
  const prop = dados[pid] || {};
  const lista = (prop[nome] || []).filter((x) => x.mapaId !== mid);
  if (ligar) lista.push({ mapaId: mid, tela: Number.isInteger(tela) ? tela : null, por, em: new Date().toISOString() });
  if (lista.length) prop[nome] = lista; else delete prop[nome];
  dados[pid] = prop;
  gravar(dados);
  return prop;
}
