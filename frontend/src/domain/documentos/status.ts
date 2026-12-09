/**
 * Controle de documentos: prazo de revisão de cada documento.
 * Regra única, usada na lista, no quadro e nos indicadores.
 */
export interface ControlledDoc {
  id: string;
  titulo: string;
  link: string;
  area: string;
  tipo: string;
  prioridade: string;
  dono: string;
  ciclo_dias: number;
  ultima_revisao: string; // AAAA-MM-DD
  revisado_por: string;
  historico?: { data: string; por: string }[];
  /** Trilha de leitura; vazio = automática pelo tipo */
  trilha?: string;
  posicao?: number | null;
  /** Seção do passo na trilha (Padrões, Taxonomia...); vazio = pela trilha automática do tipo */
  secao?: string;
  /** Uma ou duas linhas de "por que ler", escritas por quem monta a trilha */
  porque_ler?: string;
  /** Conteúdo importado do Confluence (id em padroes.json); vazio = sem conteúdo */
  conteudo_id?: string;
  conteudo_em?: string;
  status_confluence?: string;
}

/* ---------- Trilhas de leitura ---------- */
const TRILHA_POR_TIPO: Record<string, string> = {
  'Padrão': 'Padrões', 'Guia': 'Guias', 'Processo': 'Processos', 'Integração': 'Integrações', 'Painel': 'Painéis',
};
const ORDEM_TRILHAS = ['Padrões', 'Guias', 'Processos', 'Integrações', 'Painéis'];

/** Trilha do documento: a escolhida no cadastro ou, sem escolha, a do tipo. */
export const trilhaDoDoc = (d: Pick<ControlledDoc, 'trilha' | 'tipo'>) =>
  (d.trilha || '').trim() || TRILHA_POR_TIPO[d.tipo] || 'Outros documentos';
export const trilhaAutomatica = (d: Pick<ControlledDoc, 'trilha'>) => !(d.trilha || '').trim();

export interface Trilha { nome: string; docs: ControlledDoc[] }

/** Trilhas na ordem de leitura: as criadas por você primeiro, depois as automáticas por tipo. */
export function montarTrilhas(docs: ControlledDoc[]): Trilha[] {
  const map = new Map<string, ControlledDoc[]>();
  for (const d of docs) {
    const t = trilhaDoDoc(d);
    if (!map.has(t)) map.set(t, []);
    map.get(t)!.push(d);
  }
  const rank = (n: string) => { const i = ORDEM_TRILHAS.indexOf(n); return i < 0 ? -1 : i; };
  return Array.from(map.entries())
    .sort(([a], [b]) => {
      if (a === 'Outros documentos') return 1;
      if (b === 'Outros documentos') return -1;
      return rank(a) - rank(b) || a.localeCompare(b, 'pt-BR');
    })
    .map(([nome, list]) => ({
      nome,
      docs: [...list].sort((a, b) =>
        (a.posicao ?? 9999) - (b.posicao ?? 9999) || a.titulo.localeCompare(b.titulo, 'pt-BR')),
    }));
}

/** Posição do documento na trilha (1, 2, 3...), contando só a ordem final. */
export function posicaoNaTrilha(trilhas: Trilha[], id: string): { trilha: Trilha; index: number } | null {
  for (const t of trilhas) {
    const index = t.docs.findIndex((d) => d.id === id);
    if (index >= 0) return { trilha: t, index };
  }
  return null;
}

export type DocStatusKey = 'vencido' | 'em_breve' | 'em_dia';

/** A partir de quantos dias antes do vencimento o documento entra em "Vence em breve". */
export const AVISO_DIAS = 15;

export const DOC_STATUS: Record<DocStatusKey, { label: string; color: string; bg: string; fg: string }> = {
  vencido: { label: 'Vencido', color: '#E5484D', bg: '#FDE7EA', fg: '#A3122E' },
  em_breve: { label: 'Vence em breve', color: '#F5A524', bg: '#FFF0D6', fg: '#8A4B00' },
  em_dia: { label: 'Em dia', color: '#1F8A55', bg: '#E3F3EA', fg: '#14623D' },
};

export const DOC_TYPE_COLORS: Record<string, { dot: string; bg: string; fg: string }> = {
  'Padrão': { dot: '#6B4EE6', bg: '#EEEAFE', fg: '#4A2FC2' },
  'Guia': { dot: '#0E8C8C', bg: '#DDF5F3', fg: '#06706F' },
  'Processo': { dot: '#D9480F', bg: '#FFEBDD', fg: '#A8360A' },
  'Integração': { dot: '#2563EB', bg: '#E3ECFF', fg: '#1C44B8' },
  'Painel': { dot: '#C2257A', bg: '#FCE4F1', fg: '#9A1A60' },
};

export const DOC_AREA_COLORS: Record<string, { bg: string; fg: string }> = {
  'Salla': { bg: '#FDECEF', fg: '#A3122E' },
  'BE': { bg: '#E6F0FF', fg: '#1C44B8' },
  'MarTech': { bg: '#EEF0F3', fg: '#3A404C' },
};

export const PRIORITY_COLORS: Record<string, string> = {
  'Urgente': '#C21D33',
  'Alta': '#C2570C',
  'Normal': '#2563EB',
  'Baixa': '#6B7180',
};

const DAY = 86400000;
const utc = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1);
};
export const todayUtc = (now = new Date()) => Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());

export interface DocDeadline {
  key: DocStatusKey;
  nextReview: string; // AAAA-MM-DD
  daysLeft: number;
  daysSince: number;
  pct: number; // quanto do ciclo já passou, 0–100
}

export function docDeadline(doc: Pick<ControlledDoc, 'ultima_revisao' | 'ciclo_dias'>, today = todayUtc()): DocDeadline {
  const last = utc(doc.ultima_revisao);
  const cycle = Math.max(1, doc.ciclo_dias || 90);
  const next = last + cycle * DAY;
  const daysLeft = Math.round((next - today) / DAY);
  const daysSince = Math.max(0, Math.round((today - last) / DAY));
  const key: DocStatusKey = daysLeft < 0 ? 'vencido' : daysLeft <= AVISO_DIAS ? 'em_breve' : 'em_dia';
  return {
    key,
    nextReview: new Date(next).toISOString().slice(0, 10),
    daysLeft,
    daysSince,
    pct: Math.min(100, Math.round((daysSince / cycle) * 100)),
  };
}

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export function formatShortDate(iso: string) {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[(m || 1) - 1]} ${y}`;
}

export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '';
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

const AVATAR_COLORS = ['#2563EB', '#0E8C8C', '#C2257A', '#6B4EE6', '#D9480F', '#1F8A55'];
export function avatarColor(name: string) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}
