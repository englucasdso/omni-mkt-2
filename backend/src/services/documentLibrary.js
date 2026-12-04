/**
 * Biblioteca de documentos: junta o cadastro (documentos.json) com o conteúdo
 * importado do Confluence pelo extrator (padroes.json).
 *
 * Um documento entra por um lugar só: o arquivo do extrator, importado em
 * Governança › Documentos. O OMNI reconhece o documento pelo link da página,
 * atualiza o controle (revisão, quem revisou, status) e guarda o conteúdo para
 * Padrões e Trilhas. Quando a API do Confluence chegar, ela faz este passo.
 */
import crypto from 'crypto';
import { DOC_TYPES } from '../repositories/documentsRepository.js';

const MONTHS = { jan: 1, fev: 2, mar: 3, abr: 4, mai: 5, jun: 6, jul: 7, ago: 8, set: 9, out: 10, nov: 11, dez: 12 };
const pad = (n) => String(n).padStart(2, '0');
const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/** Chave da página do Confluence: o pageId; sem ele, o endereço sem parâmetros. */
export function pageKey(url) {
  const u = String(url || '').trim();
  if (!/^https?:\/\//i.test(u)) return '';
  const id = u.match(/[?&]pageId=(\d+)/i) || u.match(/\/pages\/(\d+)(?:\/|$)/i);
  if (id) return `page:${id[1]}`;
  return `url:${u.split('#')[0].split('?')[0].replace(/\/+$/, '').toLowerCase()}`;
}

const normTitle = (t) =>
  String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** Datas do quadro do Confluence: "16 de mar. de 2026", "16/03/2026" ou "2026-03-16". */
export function parseMetaDate(value) {
  const v = String(value || '').trim().toLowerCase();
  if (!v) return '';
  let y, m, d;
  let r = v.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (r) [, y, m, d] = r.map(Number);
  else if ((r = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/))) { d = +r[1]; m = +r[2]; y = +r[3]; }
  else if ((r = v.match(/^(\d{1,2})\s+de\s+([a-zç]{3})[a-zç]*\.?\s+de\s+(\d{4})/))) { d = +r[1]; m = MONTHS[r[2]]; y = +r[3]; }
  if (!y || !m || !d || m > 12 || d > 31) return '';
  const iso = `${y}-${pad(m)}-${pad(d)}`;
  if (Number.isNaN(Date.parse(`${iso}T00:00:00Z`)) || iso > todayIso()) return '';
  return iso;
}

const meta = (std, ...keys) => {
  for (const k of keys) {
    const hit = Object.entries(std.meta || {}).find(([mk]) => normTitle(mk) === normTitle(k));
    if (hit && String(hit[1]).trim()) return String(hit[1]).trim();
  }
  return '';
};

/** "@KEVIN TESTE @CAROLINE" → "Kevin Teste, Caroline" */
export function cleanPeople(value) {
  return String(value || '')
    .split(/@|,|;|\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => p.toLowerCase().replace(/(^|\s)\p{L}/gu, (c) => c.toUpperCase()))
    .join(', ')
    .slice(0, 80);
}

/** Tipo sugerido pelo título da página; o usuário corrige no cadastro. */
export function guessType(title) {
  const t = normTitle(title);
  if (/padr(ao|oes)|taxonomia/.test(t)) return 'Padrão';
  if (/processo|fluxo de trabalho/.test(t)) return 'Processo';
  if (/integra/.test(t)) return 'Integração';
  if (/painel|dashboard/.test(t)) return 'Painel';
  return 'Guia';
}

/** O que o extrator diz sobre a revisão da página. */
export function confluenceInfo(std) {
  return {
    revisao: parseMetaDate(meta(std, 'Data da Revisão', 'Data da Revisao')),
    revisado_por: cleanPeople(meta(std, 'Revisado por')),
    status: meta(std, 'Status do Documento').slice(0, 40),
  };
}

export class DocumentLibrary {
  /** @param {import('../repositories/documentsRepository.js').DocumentsRepository} docs */
  constructor(docs, standards) {
    this.docs = docs;
    this.standards = standards;
  }

  /** Acha o cadastro de um conteúdo: pela ligação, pelo link da página ou, sem link, pelo título. */
  findFor(std, list) {
    const byContent = list.find((d) => d.conteudo_id && d.conteudo_id === std.id);
    if (byContent) return byContent;
    const key = pageKey(std.url);
    if (key) {
      const byLink = list.find((d) => pageKey(d.link) === key);
      if (byLink) return byLink;
      return null;
    }
    return list.find((d) => !d.link && normTitle(d.titulo) === normTitle(std.title)) || null;
  }

  /**
   * Importa arquivos do extrator. Com `alvo`, todos os arquivos precisam ser daquele documento.
   * Com `simular`, só devolve o que faria, sem gravar.
   */
  importar({ raws = [], alvo = '', simular = false }) {
    const list = this.docs.list();
    const target = alvo ? list.find((d) => d.id === alvo) : null;
    if (alvo && !target) throw new Error('Documento não encontrado.');

    const plano = [];
    const conteudos = [];
    raws.forEach((raw, i) => {
      const arquivo = String(raw?.__arquivo || `Arquivo ${i + 1}`);
      let std;
      try {
        std = this.standards.normalize(raw);
      } catch (e) {
        plano.push({ arquivo, acao: 'erro', motivo: e.message });
        return;
      }
      const info = confluenceInfo(std);
      let doc = this.findFor(std, list);
      if (target) {
        if (doc && doc.id !== target.id) {
          plano.push({ arquivo, titulo: std.title, acao: 'erro', motivo: `Este arquivo é de outro documento: "${doc.titulo}".` });
          return;
        }
        const tk = pageKey(target.link);
        if (tk && pageKey(std.url) && tk !== pageKey(std.url)) {
          plano.push({ arquivo, titulo: std.title, acao: 'erro', motivo: 'O link deste arquivo é de outra página do Confluence.' });
          return;
        }
        doc = target;
      }
      if (plano.some((p) => p.acao !== 'erro' && p.std?.id === std.id)) {
        plano.push({ arquivo, titulo: std.title, acao: 'erro', motivo: 'Arquivo repetido nesta importação.' });
        return;
      }
      plano.push({
        arquivo,
        titulo: std.title,
        acao: doc ? 'atualizar' : 'criar',
        documento_id: doc?.id || '',
        documento_titulo: doc?.titulo || std.title,
        tipo: doc?.tipo || guessType(std.title),
        revisao: info.revisao,
        revisado_por: info.revisado_por,
        status: info.status,
        substitui: doc?.conteudo_em || '',
        std,
        info,
      });
      conteudos.push(std);
    });

    const publico = plano.map(({ std, info, ...p }) => p);
    if (simular || conteudos.length === 0) return { plano: publico, documentos: list };

    // Conteúdo primeiro; depois o cadastro aponta para ele
    this.standards.upsert(conteudos);
    const now = new Date().toISOString();
    const next = [...list];
    for (const p of plano) {
      if (p.acao === 'erro') continue;
      const { std, info } = p;
      if (p.acao === 'atualizar') {
        const idx = next.findIndex((d) => d.id === p.documento_id);
        const doc = { ...next[idx] };
        // Conteúdo trocado: o anterior deixa de existir se ninguém mais usa
        if (doc.conteudo_id && doc.conteudo_id !== std.id) this.standards.remove(doc.conteudo_id);
        doc.conteudo_id = std.id;
        doc.conteudo_em = now;
        if (!doc.link && /^https?:\/\//i.test(std.url)) doc.link = std.url;
        if (info.status) doc.status_confluence = info.status;
        // A revisão nunca volta para trás: fica a mais recente entre o OMNI e o Confluence
        if (info.revisao && info.revisao > (doc.ultima_revisao || '')) {
          doc.ultima_revisao = info.revisao;
          if (info.revisado_por) doc.revisado_por = info.revisado_por;
          doc.historico = [{ data: info.revisao, por: doc.revisado_por || 'Confluence' }, ...(doc.historico || [])].slice(0, 50);
        }
        doc.atualizado_em = now;
        next[idx] = doc;
      } else {
        const revisao = info.revisao || todayIso();
        const por = info.revisado_por;
        next.push({
          id: crypto.randomUUID(),
          titulo: std.title.slice(0, 200),
          link: /^https?:\/\//i.test(std.url) ? std.url.slice(0, 1000) : '',
          area: 'MarTech',
          tipo: DOC_TYPES.includes(p.tipo) ? p.tipo : 'Guia',
          prioridade: 'Normal',
          dono: '',
          ciclo_dias: 90,
          ultima_revisao: revisao,
          revisado_por: por,
          historico: por ? [{ data: revisao, por }] : [],
          trilha: '',
          posicao: null,
          conteudo_id: std.id,
          conteudo_em: now,
          status_confluence: info.status,
          criado_em: now,
          atualizado_em: now,
        });
      }
    }
    this.docs.saveAll(next);
    return { plano: publico, documentos: next };
  }

  /**
   * Conteúdos importados antes desta versão (pela antiga Base de padrões) ganham cadastro.
   * Só cria o que falta; roda ao subir o servidor. Devolve quantos criou.
   */
  ensureFromStandards() {
    const list = this.docs.list();
    const orphans = this.standards.list().filter((std) => !this.findFor(std, list));
    // Cadastro existente pelo link, mas ainda sem a ligação: só liga
    let changed = false;
    for (const std of this.standards.list()) {
      const d = this.findFor(std, list);
      if (d && !d.conteudo_id) {
        d.conteudo_id = std.id;
        d.conteudo_em = std.importedAt || new Date().toISOString();
        changed = true;
      }
    }
    if (changed) this.docs.saveAll(list);
    if (orphans.length === 0) return 0;
    // Reaproveita a importação (mesmas regras), sem gravar o conteúdo de novo
    const now = new Date().toISOString();
    const created = orphans.map((std) => {
      const info = confluenceInfo(std);
      const revisao = info.revisao || (std.importedAt || now).slice(0, 10);
      return {
        id: crypto.randomUUID(),
        titulo: std.title.slice(0, 200),
        link: /^https?:\/\//i.test(std.url) ? std.url.slice(0, 1000) : '',
        area: 'MarTech',
        tipo: guessType(std.title),
        prioridade: 'Normal',
        dono: '',
        ciclo_dias: 90,
        ultima_revisao: revisao,
        revisado_por: info.revisado_por,
        historico: info.revisado_por ? [{ data: revisao, por: info.revisado_por }] : [],
        trilha: '',
        posicao: null,
        conteudo_id: std.id,
        conteudo_em: std.importedAt || now,
        status_confluence: info.status,
        criado_em: now,
        atualizado_em: now,
      };
    });
    this.docs.saveAll([...this.docs.list(), ...created]);
    return created.length;
  }

  /** Excluir o documento apaga também o conteúdo importado dele. */
  remove(id) {
    const doc = this.docs.list().find((d) => d.id === id);
    this.docs.remove(id);
    if (doc?.conteudo_id) this.standards.remove(doc.conteudo_id);
  }
}
