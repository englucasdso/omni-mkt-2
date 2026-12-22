/**
 * PR 84: propriedades do GA4 por produto (apontamento manual do admin).
 * O cabeçalho do mapa às vezes aponta a propriedade de homologação ou não diz o ambiente;
 * aqui o admin diz quais propriedades valem para cada produto (e, se precisar, para um subproduto),
 * cada uma com o ambiente (produção ou homologação). Fica em backend/data/apontamentos.json.
 * Ordem: subproduto › produto › cabeçalho do mapa (regra em frontend/src/domain/governanca/apontamentos.ts).
 */
import fs from 'node:fs';
import path from 'node:path';

export const AMBIENTES = ['producao', 'homologacao'];
/** Padrão do time (Lucas, 22/12): o [APP BETA] já nasce apontado para a propriedade de produção dele */
export const PADRAO = { 'app beta': [{ id: '543072467', ambiente: 'producao' }] };

const arquivoPadrao = () => path.resolve(process.cwd(), 'backend', 'data', 'apontamentos.json');

/** Chave de comparação do nome (sem acento, colchete, caixa e espaço sobrando) */
export const chaveNome = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[[\]()]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();

function limparLista(v) {
  if (!Array.isArray(v)) return [];
  const vistos = new Set();
  const out = [];
  for (const x of v.slice(0, 20)) {
    const id = String(x?.id || '').replace(/\D/g, '').slice(0, 20);
    const ambiente = AMBIENTES.includes(x?.ambiente) ? x.ambiente : 'producao';
    if (!id || vistos.has(`${id}|${ambiente}`)) continue;
    vistos.add(`${id}|${ambiente}`);
    out.push({ id, ambiente });
  }
  return out;
}

/** Limpa o que veio da tela (puro, para testar). */
export function limparApontamentos(corpo) {
  const produtos = {};
  const entrada = corpo && typeof corpo.produtos === 'object' ? corpo.produtos : {};
  for (const [nome, v] of Object.entries(entrada).slice(0, 500)) {
    const n = String(nome).trim().slice(0, 120);
    if (!n) continue;
    const subprodutos = {};
    for (const [sn, sv] of Object.entries(v?.subprodutos || {}).slice(0, 300)) {
      const s = String(sn).trim().slice(0, 120);
      const l = limparLista(sv);
      if (s && l.length) subprodutos[s] = l;
    }
    produtos[n] = { propriedades: limparLista(v?.propriedades), subprodutos };
  }
  return { produtos };
}

export class ApontamentosRepository {
  constructor(arquivo = arquivoPadrao()) { this.arquivo = arquivo; }
  ler() {
    try {
      if (fs.existsSync(this.arquivo)) return limparApontamentos(JSON.parse(fs.readFileSync(this.arquivo, 'utf-8')));
    } catch (e) { console.warn('[Apontamentos] Arquivo ilegível; usando o padrão:', e.message); }
    return { produtos: {} };
  }
  salvar(corpo, quem = '') {
    const dados = { ...limparApontamentos(corpo), atualizadoEm: new Date().toISOString(), atualizadoPor: String(quem || '').slice(0, 120) };
    fs.mkdirSync(path.dirname(this.arquivo), { recursive: true });
    const tmp = `${this.arquivo}.tmp.${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(dados, null, 2), 'utf-8');
    fs.renameSync(tmp, this.arquivo);
    return dados;
  }
}
