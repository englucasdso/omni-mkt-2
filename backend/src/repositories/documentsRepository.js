import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

/**
 * Controle de documentos: a lista de documentações da MarTech com dono,
 * ciclo de revisão e quem revisou por último. Fica em backend/data/documentos.json,
 * fora do Git, como os inventários.
 *
 * Título e link são cadastrados à mão nesta fase. Depois da API do Confluence,
 * a data de edição e o autor podem vir sozinhos.
 */
const DATA_DIR = path.resolve(process.cwd(), 'backend/data');
const DOCS_PATH = path.resolve(DATA_DIR, 'documentos.json');

export const DOC_AREAS = ['Salla', 'BE', 'MarTech'];
export const DOC_TYPES = ['Padrão', 'Guia', 'Processo', 'Integração', 'Painel'];
export const DOC_PRIORITIES = ['Urgente', 'Alta', 'Normal', 'Baixa'];
const MAX_HISTORY = 50;

const text = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const today = () => new Date().toISOString().slice(0, 10);

function posicao(v) {
  if (v === '' || v === null || v === undefined) return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > 999) throw new Error('Posição na trilha: use um número inteiro de 1 a 999.');
  return n;
}

function validDate(value, field) {
  const v = String(value ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(`${v}T00:00:00Z`))) {
    throw new Error(`${field}: use uma data no formato AAAA-MM-DD.`);
  }
  if (v > today()) throw new Error(`${field}: a data não pode ser no futuro.`);
  return v;
}

export class DocumentsRepository {
  constructor(filePath = DOCS_PATH) {
    this.filePath = filePath;
  }

  list() {
    if (!fs.existsSync(this.filePath)) return [];
    try {
      const data = JSON.parse(fs.readFileSync(this.filePath, 'utf-8'));
      return Array.isArray(data) ? data : [];
    } catch (e) {
      console.error('[DocumentsRepository] Falha ao ler documentos.json:', e.message);
      throw new Error('Não foi possível ler o controle de documentos.');
    }
  }

  /** Confere os campos e devolve o documento limpo, ou lança erro com o motivo. */
  normalize(input, previous = null) {
    const titulo = text(input?.titulo, 200);
    if (!titulo) throw new Error('Informe o nome do documento.');

    const link = text(input?.link, 1000);
    if (link && !/^https?:\/\//i.test(link)) throw new Error('O link precisa começar com http:// ou https://.');

    const pick = (value, list, field, fallback) => {
      const v = text(value, 40) || fallback;
      if (!list.includes(v)) throw new Error(`${field}: escolha uma das opções (${list.join(', ')}).`);
      return v;
    };

    const ciclo = Number(input?.ciclo_dias ?? previous?.ciclo_dias ?? 90);
    if (!Number.isInteger(ciclo) || ciclo < 7 || ciclo > 730) {
      throw new Error('Ciclo de revisão: use um número inteiro de dias entre 7 e 730.');
    }

    return {
      id: previous?.id || crypto.randomUUID(),
      titulo,
      link,
      area: pick(input?.area, DOC_AREAS, 'Área', 'MarTech'),
      tipo: pick(input?.tipo, DOC_TYPES, 'Tipo', 'Guia'),
      prioridade: pick(input?.prioridade, DOC_PRIORITIES, 'Prioridade', 'Normal'),
      dono: text(input?.dono, 80),
      ciclo_dias: ciclo,
      ultima_revisao: validDate(input?.ultima_revisao ?? previous?.ultima_revisao ?? today(), 'Última revisão'),
      revisado_por: text(input?.revisado_por ?? previous?.revisado_por, 80),
      historico: Array.isArray(previous?.historico) ? previous.historico : [],
      // Leitura: em qual trilha aparece e em que posição (vazio = trilha automática pelo tipo)
      trilha: text(input?.trilha ?? previous?.trilha, 60),
      posicao: posicao(input?.posicao ?? previous?.posicao),
      // Na trilha: a seção do passo (Padrões, Taxonomia...) e uma ou duas linhas de "por que ler"
      secao: text(input?.secao ?? previous?.secao, 40),
      porque_ler: text(input?.porque_ler ?? previous?.porque_ler, 300),
      // Conteúdo importado do Confluence (fica em padroes.json); o cadastro só guarda a ligação
      conteudo_id: previous?.conteudo_id || '',
      conteudo_em: previous?.conteudo_em || '',
      status_confluence: previous?.status_confluence || '',
      criado_em: previous?.criado_em || new Date().toISOString(),
      atualizado_em: new Date().toISOString(),
    };
  }

  create(input) {
    const docs = this.list();
    const doc = this.normalize(input);
    if (doc.revisado_por) doc.historico = [{ data: doc.ultima_revisao, por: doc.revisado_por }];
    this.save([...docs, doc]);
    return doc;
  }

  update(id, input) {
    const docs = this.list();
    const idx = docs.findIndex((d) => d.id === id);
    if (idx === -1) throw new Error('Documento não encontrado.');
    const doc = this.normalize(input, docs[idx]);
    docs[idx] = doc;
    this.save(docs);
    return doc;
  }

  /** Marca como revisado: grava a data e quem revisou, e guarda no histórico. */
  review(id, { por, data } = {}) {
    const docs = this.list();
    const idx = docs.findIndex((d) => d.id === id);
    if (idx === -1) throw new Error('Documento não encontrado.');
    const quem = text(por, 80);
    if (!quem) throw new Error('Informe quem revisou.');
    const quando = validDate(data || today(), 'Data da revisão');
    const doc = { ...docs[idx] };
    doc.ultima_revisao = quando;
    doc.revisado_por = quem;
    doc.historico = [{ data: quando, por: quem }, ...(doc.historico || [])].slice(0, MAX_HISTORY);
    doc.atualizado_em = new Date().toISOString();
    docs[idx] = doc;
    this.save(docs);
    return doc;
  }

  /**
   * Organiza uma trilha: os documentos de ids entram nela, na ordem dada (posição 1, 2, 3...).
   * Documentos que estavam na trilha e saíram da lista ficam fora de qualquer trilha escolhida.
   */
  ordenarTrilha(nome, ids) {
    const trilha = text(nome, 60);
    if (!trilha) throw new Error('Informe o nome da trilha.');
    if (!Array.isArray(ids)) throw new Error('Informe a ordem dos documentos.');
    const docs = this.list();
    const ordem = new Map(ids.map((id, i) => [String(id), i + 1]));
    const agora = new Date().toISOString();
    const next = docs.map((d) => {
      if (ordem.has(d.id)) return { ...d, trilha, posicao: ordem.get(d.id), atualizado_em: agora };
      if ((d.trilha || '') === trilha) return { ...d, trilha: '', posicao: null, atualizado_em: agora };
      return d;
    });
    this.save(next);
    return next.filter((d) => d.trilha === trilha);
  }

  remove(id) {
    const docs = this.list();
    const next = docs.filter((d) => d.id !== id);
    if (next.length === docs.length) throw new Error('Documento não encontrado.');
    this.save(next);
  }

  /** Grava a lista inteira (usado pela importação, que já validou cada documento). */
  saveAll(docs) {
    this.save(docs);
  }

  /** Gravação atômica: escreve num arquivo temporário e renomeia. */
  save(docs) {
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const tmp = `${this.filePath}.tmp.${process.pid}.${Date.now()}`;
    fs.writeFileSync(tmp, JSON.stringify(docs, null, 2), 'utf-8');
    fs.renameSync(tmp, this.filePath);
  }
}
