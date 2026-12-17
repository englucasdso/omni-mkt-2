/**
 * Base local do GA4 e do Tag Manager: cada leitura do Google (propriedades, eventos,
 * regras, dimensões, contêineres, tags, versões) fica gravada em disco, uma por arquivo,
 * em backend/data/google-base/ (fora do Git). As telas leem daqui na hora; só a
 * sincronização (manual ou automática) fala com o Google.
 * Gravação atômica: arquivo temporário + renomear.
 */
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const DIR = () => path.resolve(process.env.OMNI_DATA_DIR || path.resolve(process.cwd(), 'backend/data'), 'google-base');
const ESTADO = '_sincronizacao.json';

/** Nome de arquivo seguro e único para uma chave (ex.: "gtm:tags:123:456"). */
export function arquivoDaChave(chave) {
  const legivel = String(chave).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
  const hash = crypto.createHash('sha256').update(String(chave)).digest('hex').slice(0, 10);
  return `${legivel || 'chave'}-${hash}.json`;
}

/**
 * Leituras guardadas em memória até o arquivo mudar (PR 68): a base completa lê dezenas de
 * arquivos a cada abertura do Painel; agora só relê o que foi regravado.
 * `versao()` muda a cada gravação, para quem monta respostas a partir da base saber quando refazer.
 */
const memoria = new Map();
let contador = 0;
export const versao = () => contador;

function gravarJson(arquivo, valor) {
  contador += 1;
  fs.mkdirSync(DIR(), { recursive: true });
  const destino = path.join(DIR(), arquivo);
  memoria.delete(destino);
  const tmp = `${destino}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(valor), 'utf8');
  fs.renameSync(tmp, destino);
}

/** Leitura guardada de uma chave: { chave, em (ms), dados } ou null. */
export function ler(chave) {
  try {
    const arquivo = path.join(DIR(), arquivoDaChave(chave));
    const st = fs.statSync(arquivo);
    const marca = `${st.mtimeMs}:${st.size}`;
    const m = memoria.get(arquivo);
    if (m && m.marca === marca) return m.valor;
    const r = JSON.parse(fs.readFileSync(arquivo, 'utf8'));
    const valor = r && r.chave === chave && typeof r.em === 'number' ? r : null;
    memoria.set(arquivo, { marca, valor });
    return valor;
  } catch {
    return null;
  }
}

export function gravar(chave, em, dados) {
  gravarJson(arquivoDaChave(chave), { chave, em, dados });
}

/** Todas as chaves já lidas (o que está "em uso" no OMNI). */
export function listarChaves() {
  let nomes = [];
  try { nomes = fs.readdirSync(DIR()); } catch { return []; }
  const chaves = [];
  for (const n of nomes) {
    if (!n.endsWith('.json') || n === ESTADO) continue;
    try {
      const r = JSON.parse(fs.readFileSync(path.join(DIR(), n), 'utf8'));
      if (r?.chave) chaves.push({ chave: r.chave, em: r.em });
    } catch { /* arquivo incompleto: ignora */ }
  }
  return chaves;
}

/** Situação da última sincronização (sobrevive a reinício). */
export function lerEstado() {
  try { return JSON.parse(fs.readFileSync(path.join(DIR(), ESTADO), 'utf8')); } catch { return null; }
}
export function gravarEstado(estado) {
  gravarJson(ESTADO, estado);
}
