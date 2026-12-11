/**
 * Histórico da Insights: uma foto por dia dos indicadores de gestão
 * (backend/data/insights-historico.json). A foto do dia é substituída pela mais recente.
 * Gravação atômica (arquivo temporário + renomear). Guarda até ~2 anos.
 */
import fs from 'fs';
import path from 'path';

const DATA_DIR = () => process.env.OMNI_DATA_DIR || path.resolve(process.cwd(), 'backend/data');
const ARQUIVO = () => path.resolve(DATA_DIR(), 'insights-historico.json');
const MAX_FOTOS = 800;
const MAX_PRODUTOS = 80;

function ler() {
  try {
    const dados = JSON.parse(fs.readFileSync(ARQUIVO(), 'utf8'));
    return Array.isArray(dados?.fotos) ? dados.fotos : [];
  } catch {
    return [];
  }
}

function gravar(fotos) {
  fs.mkdirSync(DATA_DIR(), { recursive: true });
  const tmp = `${ARQUIVO()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ fotos }, null, 2), 'utf8');
  fs.renameSync(tmp, ARQUIVO());
}

const erro = (msg) => Object.assign(new Error(msg), { status: 400 });

/** Percentual inteiro de 0 a 100; null quando a fonte não foi lida. */
function percentual(v, campo, aceitaNulo = false) {
  if (v === null || v === undefined) {
    if (aceitaNulo) return null;
    throw erro(`Faltou ${campo}.`);
  }
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > 100) throw erro(`${campo} precisa ser um percentual de 0 a 100.`);
  return Math.round(n);
}

/** Valida e normaliza a foto que vem do navegador (nada além dos campos conhecidos). */
export function normalizarFoto(foto, hoje = new Date().toISOString().slice(0, 10)) {
  if (!foto || typeof foto !== 'object') throw erro('Foto inválida.');
  const produtos = {};
  const entrada = foto.produtos && typeof foto.produtos === 'object' ? Object.entries(foto.produtos).slice(0, MAX_PRODUTOS) : [];
  for (const [nome, v] of entrada) {
    const n = String(nome).replace(/\s+/g, ' ').trim().slice(0, 80);
    if (!n || !v || typeof v !== 'object') continue;
    produtos[n] = { homologacao: percentual(v.homologacao, 'homologacao do produto'), migracaoGa4: percentual(v.migracaoGa4, 'migracaoGa4 do produto') };
  }
  return {
    data: hoje,
    homologacao: percentual(foto.homologacao, 'homologacao'),
    mapasHomologados: percentual(foto.mapasHomologados, 'mapasHomologados'),
    migracaoGa4: percentual(foto.migracaoGa4, 'migracaoGa4'),
    tagsDocumentadas: percentual(foto.tagsDocumentadas, 'tagsDocumentadas', true),
    eventosDocumentados: percentual(foto.eventosDocumentados, 'eventosDocumentados', true),
    produtos,
  };
}

export function listarFotos() {
  return ler().sort((a, b) => String(a.data).localeCompare(String(b.data)));
}

/**
 * Grava a foto de hoje. Um indicador sem leitura (null) não apaga o que já foi lido hoje:
 * quem abre sem a conexão com o Google não zera os números do GA4 e do Tag Manager.
 */
export function registrarFoto(foto, hoje) {
  const nova = normalizarFoto(foto, hoje);
  const fotos = ler().filter((f) => f && f.data);
  const atual = fotos.find((f) => f.data === nova.data);
  if (atual) {
    if (nova.tagsDocumentadas === null) nova.tagsDocumentadas = atual.tagsDocumentadas ?? null;
    if (nova.eventosDocumentados === null) nova.eventosDocumentados = atual.eventosDocumentados ?? null;
  }
  const lista = [...fotos.filter((f) => f.data !== nova.data), nova].sort((a, b) => a.data.localeCompare(b.data)).slice(-MAX_FOTOS);
  gravar(lista);
  return lista;
}
