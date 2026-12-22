/**
 * PR 82: uso do OMNI (quem abriu o quê). Guarda telas abertas, mapas, buscas e exportações,
 * por pessoa, por 90 dias, em backend/data/uso.jsonl (uma linha por evento, só acrescenta).
 * O login continua no registro de Acessos e entra aqui na leitura (assim o histórico de logins
 * de antes desta PR já aparece).
 */
import fs from 'node:fs';
import path from 'node:path';

export const DIAS_GUARDADOS = 90;
/** 30 minutos sem nada: a próxima ação abre outra sessão */
export const PAUSA_SESSAO_MS = 30 * 60 * 1000;
export const TIPOS = ['tela', 'mapa', 'busca', 'exportar'];
const DIA = 24 * 60 * 60 * 1000;

const arquivoPadrao = () => path.resolve(process.cwd(), 'backend', 'data', 'uso.jsonl');
const texto = (v, max = 160) => (typeof v === 'string' ? v.replace(/[\r\n\t]+/g, ' ').trim().slice(0, max) : '');

/** Limpa um evento vindo do navegador (puro, para testar). O e-mail e a hora vêm do servidor. */
export function limparEvento(e, email, agora = Date.now()) {
  if (!e || !TIPOS.includes(e.tipo)) return null;
  const alvo = texto(e.alvo);
  if (!alvo) return null;
  // A hora do navegador vale se for dos últimos 10 minutos (fila enviada depois); senão, agora
  const t = Date.parse(e.em);
  const em = Number.isFinite(t) && t <= agora + 60000 && agora - t <= 10 * 60000 ? t : agora;
  return { em: new Date(em).toISOString(), email: texto(email, 120).toLowerCase(), tipo: e.tipo, alvo, detalhe: texto(e.detalhe) };
}

export class UsoRepository {
  constructor(arquivo = arquivoPadrao()) { this.arquivo = arquivo; }

  registrar(eventos) {
    if (!eventos.length) return;
    fs.mkdirSync(path.dirname(this.arquivo), { recursive: true });
    fs.appendFileSync(this.arquivo, eventos.map((e) => JSON.stringify(e)).join('\n') + '\n', 'utf-8');
  }

  ler(agora = Date.now()) {
    if (!fs.existsSync(this.arquivo)) return [];
    const limite = agora - DIAS_GUARDADOS * DIA;
    const out = [];
    for (const linha of fs.readFileSync(this.arquivo, 'utf-8').split('\n')) {
      if (!linha.trim()) continue;
      try {
        const e = JSON.parse(linha);
        if (Date.parse(e.em) >= limite) out.push(e);
      } catch { /* linha quebrada (ex.: queda no meio da gravação): ignora */ }
    }
    return out;
  }

  /** Tira o que passou de 90 dias (reescreve o arquivo de forma segura). */
  podar(agora = Date.now()) {
    if (!fs.existsSync(this.arquivo)) return 0;
    const manter = this.ler(agora);
    const tmp = `${this.arquivo}.tmp.${process.pid}`;
    fs.writeFileSync(tmp, manter.map((e) => JSON.stringify(e)).join('\n') + (manter.length ? '\n' : ''), 'utf-8');
    fs.renameSync(tmp, this.arquivo);
    return manter.length;
  }
}

/**
 * Junta eventos e logins por pessoa e quebra em sessões (puro, para testar).
 * logins: [{ email, evento: 'entrou', em }] (do registro de Acessos)
 * nomes: email -> { nome, papel }
 */
export function resumirUso(eventos, logins = [], nomes = {}, agora = Date.now()) {
  const limite = agora - DIAS_GUARDADOS * DIA;
  const tudo = [
    ...eventos,
    ...logins.filter((l) => l.evento === 'entrou').map((l) => ({ em: l.em, email: String(l.email || '').toLowerCase(), tipo: 'entrou', alvo: 'Entrou', detalhe: '' })),
  ].filter((e) => Date.parse(e.em) >= limite);
  const porPessoa = new Map();
  for (const e of tudo) {
    const k = e.email || '';
    if (!porPessoa.has(k)) porPessoa.set(k, []);
    porPessoa.get(k).push(e);
  }
  const trintaDias = agora - 30 * DIA;
  const hoje = new Date(agora); hoje.setHours(0, 0, 0, 0);
  const pessoas = [];
  const contaTelas = new Map();
  for (const [email, lista] of porPessoa) {
    lista.sort((a, b) => Date.parse(a.em) - Date.parse(b.em));
    const sessoes = [];
    let atual = null;
    for (const e of lista) {
      const t = Date.parse(e.em);
      // Um login sempre abre sessão; senão, a pausa de 30 min
      if (!atual || e.tipo === 'entrou' || t - atual.fimMs > PAUSA_SESSAO_MS) {
        if (atual && e.tipo === 'entrou' && atual.eventos.length === 1 && atual.eventos[0].tipo === 'entrou' && t - atual.fimMs < 60000) { atual.fimMs = t; continue; }
        atual = { inicioMs: t, fimMs: t, eventos: [] };
        sessoes.push(atual);
      }
      atual.fimMs = t;
      atual.eventos.push(e);
    }
    const vistos = new Map();
    for (const e of lista) {
      if (e.tipo !== 'tela' || Date.parse(e.em) < trintaDias) continue;
      vistos.set(e.alvo, (vistos.get(e.alvo) || 0) + 1);
      contaTelas.set(e.alvo, (contaTelas.get(e.alvo) || 0) + 1);
    }
    const ultima = lista[lista.length - 1];
    pessoas.push({
      email,
      nome: nomes[email]?.nome || '',
      papel: nomes[email]?.papel || '',
      ultima: ultima?.em || null,
      sessoes30: sessoes.filter((s) => s.inicioMs >= trintaDias).length,
      maisVisto: [...vistos.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([n]) => n),
      sessoes: sessoes.slice(-20).reverse().map((s) => ({
        inicio: new Date(s.inicioMs).toISOString(),
        minutos: Math.max(0, Math.round((s.fimMs - s.inicioMs) / 60000)),
        eventos: s.eventos.map(({ em, tipo, alvo, detalhe }) => ({ em, tipo, alvo, detalhe })),
      })),
    });
  }
  pessoas.sort((a, b) => Date.parse(b.ultima || 0) - Date.parse(a.ultima || 0));
  const ranking = [...contaTelas.entries()].sort((a, b) => b[1] - a[1]);
  return {
    pessoas,
    totais: {
      pessoas30: pessoas.filter((p) => p.ultima && Date.parse(p.ultima) >= trintaDias).length,
      sessoes30: pessoas.reduce((n, p) => n + p.sessoes30, 0),
      hoje: pessoas.filter((p) => p.ultima && Date.parse(p.ultima) >= hoje.getTime()).length,
      telaMaisVista: ranking[0]?.[0] || null,
      segundaTela: ranking[1]?.[0] || null,
    },
  };
}
