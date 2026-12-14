/** Leitura do GA4 e do Tag Manager para as telas de Governança. */

export interface Ga4Propriedade { id: string; nome: string; conta: string }
export interface Ga4Evento { nome: string; total: number; serie: number[]; conversao: boolean }
export interface Ga4Eventos extends LeituraGuardada { propriedade: string; dias: number; eventos: Ga4Evento[]; guardadoEm: string }

export interface GtmConteiner { conta: string; contaId: string; id: string; publicId: string; nome: string }
export interface GtmTag {
  id: string;
  nome: string;
  tipo: string;
  ga4Evento: boolean;
  nomeEvento: string;
  eventoDinamico: boolean;
  pausada: boolean;
  acionadores: string[];
  acionadoresDetalhe?: { nome: string; tipo: string; eventoDataLayer?: { valor: string; comparacao: string } | null }[];
  bloqueios?: string[];
  parametros?: { nome: string; valor: string }[];
  medicao?: string;
  observacao?: string;
  /** Link da tag no Tag Manager */
  link?: string;
  alteradaEm: string | null;
}
export interface GtmTags extends LeituraGuardada {
  conteiner: { contaId: string; id: string; publicId: string; nome: string };
  versao: { id: string; nome: string; publicadaEm: string | null; link?: string };
  tags: GtmTag[];
  guardadoEm: string;
}

export interface Ga4Regra {
  fluxo: string;
  evento: string;
  copiaParametros: boolean;
  condicoes: { campo: string; comparacao: string; valor: string; negada: boolean }[];
  alteracoes: { parametro: string; valor: string }[];
}
export interface Ga4Dimensoes extends LeituraGuardada {
  propriedade: string;
  nivel: '360' | 'padrao';
  limites: { evento: number; usuario: number; item: number; metricas: number };
  dimensoes: { parametro: string; nome: string; escopo: string; descricao: string }[];
  metricas: { parametro: string; nome: string; escopo: string; unidade: string }[];
  guardadoEm: string;
}
export interface VinculoManual { mapaId: string; tela: number | null; por?: string; em?: string }

/** Mudança no histórico (GA4 ou Tag Manager) */
export interface Mudanca {
  em?: string;
  acao: 'criado' | 'alterado' | 'removido';
  tipo: 'conversao' | 'dimensao' | 'metrica' | 'regra' | 'tag' | 'acionador' | 'variavel';
  nome: string;
  antes?: string;
  depois?: string;
  link?: string;
}
export interface Ga4Historico {
  propriedade: string;
  desde: string;
  lidoEm: string;
  mudancas: Mudanca[];
  conversoes: { nome: string; criadoEm: string }[];
  totais: { conversao: number; dimensao: number; metrica: number; regra: number };
  regrasLidas?: boolean;
}
export interface GtmVersao {
  id: string; nome: string; descricao: string; criadaEm: string | null; publicada: boolean; link: string;
  mudancas: Mudanca[] | null;
}
export interface GtmHistorico extends LeituraGuardada {
  conteiner: { contaId: string; id: string; publicId: string; nome: string };
  versoes: GtmVersao[];
  aviso: string;
  guardadoEm: string;
}
/** O GA4 e o GTM que o cabeçalho de um mapa aponta */
export interface FontesDoMapa {
  ga4: { encontrado: boolean; valor: string; via?: 'medicao' | 'fluxo' | 'propriedade'; fluxo?: string; propriedade?: Ga4Propriedade; erro?: string; etapa?: string | null } | null;
  gtm: { encontrado: boolean; valor: string; conteiner?: GtmConteiner; erro?: string; etapa?: string | null } | null;
}
/** Quando o Google falha, o servidor devolve a última leitura boa com este aviso */
export interface LeituraGuardada { desatualizado?: boolean; aviso?: string }
export class GovernancaErro extends Error {
  etapa: string | null;
  constructor(message: string, etapa: string | null) {
    super(message);
    this.etapa = etapa;
  }
}

async function get<T>(path: string): Promise<T> {
  const r = await fetch(`/api/governanca${path}`);
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new GovernancaErro(body?.error || `Falha ao consultar (${r.status}).`, body?.etapa || null);
  return body as T;
}

const q = (atualizar?: boolean) => (atualizar ? '&atualizar=1' : '');

/* ---------- Sincronização do GA4 e do Tag Manager com a base local ---------- */
export interface SituacaoSincronizacaoGoogle {
  rodando: boolean;
  origem: 'manual' | 'automatica' | null;
  fase: string;
  feitos: number;
  total: number;
  falhas: { chave: string; rotulo: string; erro: string }[];
  inicio: string | null;
  fim: string | null;
  ultimaOk: string | null;
  erro: string | null;
  /** Motivo de não ter rodado (Google desconectado, proxy sem senha nesta sessão) */
  pausada: string | null;
  proxima: string | null;
  intervaloHoras: number;
}
export const fetchSincronizacaoGoogle = () => get<SituacaoSincronizacaoGoogle>('/sincronizacao');
export async function sincronizarGoogle(): Promise<{ iniciada: boolean; motivo?: string; situacao: SituacaoSincronizacaoGoogle }> {
  const r = await fetch('/api/governanca/sincronizar', { method: 'POST' });
  const body = await r.json().catch(() => ({}));
  if (r.status === 403) throw new GovernancaErro(body?.error || 'Só a máquina do servidor sincroniza.', null);
  return body;
}

export const fetchGa4Propriedades = () => get<{ itens: Ga4Propriedade[] }>('/ga4/propriedades');
export const fetchGa4Eventos = (propriedade: string, atualizar?: boolean) =>
  get<Ga4Eventos>(`/ga4/eventos?propriedade=${encodeURIComponent(propriedade)}${q(atualizar)}`);
export const fetchGa4Regras = (propriedade: string, atualizar?: boolean) =>
  get<{ propriedade: string; regras: Ga4Regra[]; guardadoEm: string }>(`/ga4/regras?propriedade=${encodeURIComponent(propriedade)}${q(atualizar)}`);
export const fetchGa4Dimensoes = (propriedade: string, atualizar?: boolean) =>
  get<Ga4Dimensoes>(`/ga4/dimensoes?propriedade=${encodeURIComponent(propriedade)}${q(atualizar)}`);
export const fetchDepara = (propriedade: string) =>
  get<{ vinculos: Record<string, VinculoManual[]> }>(`/depara?propriedade=${encodeURIComponent(propriedade)}`);
export async function salvarDepara(propriedade: string, evento: string, mapaId: string, tela: number | null, ligar: boolean) {
  const r = await fetch('/api/governanca/depara', {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ propriedade, evento, mapaId, tela, ligar }),
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new GovernancaErro(body?.error || `Não foi possível salvar (${r.status}).`, null);
  return body as { vinculos: Record<string, VinculoManual[]> };
}
export const fetchGa4Historico = (propriedade: string, atualizar?: boolean) =>
  get<Ga4Historico>(`/ga4/historico?propriedade=${encodeURIComponent(propriedade)}${q(atualizar)}`);
export const fetchGtmHistorico = (contaId: string, conteinerId: string, atualizar?: boolean) =>
  get<GtmHistorico>(`/gtm/historico?conta=${encodeURIComponent(contaId)}&conteiner=${encodeURIComponent(conteinerId)}${q(atualizar)}`);
export const fetchFontesDoMapa = (ga4: string, gtm: string) =>
  get<FontesDoMapa>(`/mapa/fontes?ga4=${encodeURIComponent(ga4)}&gtm=${encodeURIComponent(gtm)}`);
/** Relação GA4 ↔ GTM pelos cabeçalhos dos mapas (chave do contêiner: "contaId:id") */
export interface RelacaoFontes {
  propriedades: Record<string, { mapas: string[]; conteineres: Record<string, string[]>; semGtm: string[] }>;
  semGa4: string[];
  /** IDs de medição (G-...) de cada propriedade, para a busca */
  medicoes: Record<string, string[]>;
}
export async function fetchRelacao(mapas: { id: string; ga4: string; gtm: string }[]): Promise<RelacaoFontes> {
  const r = await fetch('/api/governanca/relacao', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mapas }) });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new GovernancaErro(body?.error || `Falha ao consultar (${r.status}).`, body?.etapa || null);
  return body as RelacaoFontes;
}
export const chaveConteiner = (c: { contaId: string; id: string }) => `${c.contaId}:${c.id}`;
/** Tag com o contêiner de onde veio (quando mais de um contêiner está escolhido) */
export interface GtmTagDoConteiner extends GtmTag { conteiner: GtmConteiner }
/** Tags de vários contêineres juntas; contêiner que falhar fica de fora */
export async function fetchTagsDosConteineres(lista: GtmConteiner[], atualizar?: boolean): Promise<GtmTagDoConteiner[]> {
  const partes = await Promise.all(lista.map((c) => fetchGtmTags(c.contaId, c.id, atualizar).then((r) => r.tags.map((t) => ({ ...t, conteiner: c }))).catch(() => [] as GtmTagDoConteiner[])));
  return partes.flat();
}
export const fetchGtmConteineres = () => get<{ itens: GtmConteiner[] }>('/gtm/conteineres');
export const fetchGtmTags = (contaId: string, conteinerId: string, atualizar?: boolean) =>
  get<GtmTags>(`/gtm/tags?conta=${encodeURIComponent(contaId)}&conteiner=${encodeURIComponent(conteinerId)}${q(atualizar)}`);

/* Escolha guardada no navegador: cada pessoa volta para a última propriedade/contêiner que viu. */
const K_PROP = 'omni.governanca.ga4';
const K_CONT = 'omni.governanca.gtm';
const ler = (k: string) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
const gravar = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* navegador sem armazenamento */ } };
export const lerPropriedadeEscolhida = () => ler(K_PROP);
export const gravarPropriedadeEscolhida = (v: string) => gravar(K_PROP, v);
/** Contêiner guardado como "contaId:conteinerId" */
export const lerConteinerEscolhido = () => ler(K_CONT);
export const gravarConteinerEscolhido = (v: string) => gravar(K_CONT, v);
/** Contêineres escolhidos para uma propriedade (vários): { propriedade, conteineres: ["contaId:id"] } */
const K_CONTS = 'omni.governanca.gtms';
export function lerConteineresEscolhidos(): { propriedade: string; conteineres: string[] } | null {
  try { const v = JSON.parse(ler(K_CONTS) || 'null'); return v && Array.isArray(v.conteineres) ? v : null; } catch { return null; }
}
export const gravarConteineresEscolhidos = (propriedade: string, conteineres: string[]) => gravar(K_CONTS, JSON.stringify({ propriedade, conteineres }));
