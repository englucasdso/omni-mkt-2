import type { Apontamentos } from '../domain/governanca/apontamentos';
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
  /** A automática do dia não rodou (ex.: faltou a senha do proxy); some quando uma leitura completa termina bem */
  avisoAutomatica: string | null;
  proxima: string | null;
  /** A próxima automática vai ser pulada (leitura completa há menos de 1 h) */
  proximaPula?: boolean;
  /** Quem disparou a manual em andamento */
  quem: string | null;
  percentual: number;
  /** Segundos que faltam (estimativa); null no começo */
  restanteSeg: number | null;
  partes: { ga4: { feitos: number; total: number }; gtm: { feitos: number; total: number } };
  horarioAutomatica: string;
  /** Horários da leitura automática (PR 79: a cada 2 horas, das 8h às 16h) */
  horariosAutomaticos?: string[];
  cota: { limite: number; usados: number; restam: number; usos: { quem: string; em: string }[] };
  /** Propriedades do GA4 pausadas perto do fim da cota do Google */
  cotaGa4?: { propriedade: string; ate: number; motivo: string }[];
}
export const fetchSincronizacaoGoogle = () => get<SituacaoSincronizacaoGoogle>('/sincronizacao');
/** Pede uma leitura completa. Recusa (sem lançar) quando já tem uma rodando, a cota do dia acabou ou o Google não está pronto. */
export async function sincronizarGoogle(): Promise<{ iniciada: boolean; motivo?: string; codigo?: 'andamento' | 'cota' | 'google'; situacao: SituacaoSincronizacaoGoogle }> {
  const r = await fetch('/api/governanca/sincronizar', { method: 'POST' });
  const body = await r.json().catch(() => ({}));
  if (!body?.situacao) throw new GovernancaErro(body?.error || `Não foi possível sincronizar (${r.status}).`, null);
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

/* ---------- Base completa (todas as propriedades e contêineres, só da base local) ---------- */
export interface BaseCompleta {
  propriedades: (Ga4Propriedade & { eventos: Ga4Eventos | null; regras: Ga4Regra[]; depara: Record<string, VinculoManual[]>; combinacoes: Ga4Combinacoes | null })[];
  conteineres: { conteiner: GtmConteiner; tags: GtmTag[] | null; publicadaEm: string | null }[];
  sincronizadoEm: string | null;
}
export interface Ga4Combinacoes extends LeituraGuardada { propriedade: string; dias: number; parametros: string[]; semDimensao: string[]; linhas: { evento: string; valores: Record<string, string>; total: number }[]; guardadoEm: string }
// PR 84: propriedades do GA4 por produto
export const fetchApontamentos = () => get<Apontamentos>('/apontamentos');
export async function salvarApontamentos(a: Pick<Apontamentos, 'produtos'>): Promise<Apontamentos> {
  const r = await fetch(`/api/governanca/apontamentos`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(a) });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(body?.error || `Não foi possível salvar (${r.status}).`);
  return body as Apontamentos;
}
export const fetchGa4Combinacoes = (propriedade: string, atualizar?: boolean) => get<Ga4Combinacoes>(`/ga4/combinacoes?propriedade=${encodeURIComponent(propriedade)}${q(atualizar)}`);
export const fetchBaseCompleta = () => get<BaseCompleta>('/base-completa');

/* ---------- Fonte do time ---------- */

/** A propriedade e os contêineres ("contaId:id") que as telas usam para todo mundo; quem definiu e quando */
export interface FonteDoTime { propriedade: string; conteineres: string[]; por: string; em: string }
export const fetchFonteDoTime = () => get<{ fonte: FonteDoTime | null }>('/fonte').then((r) => r.fonte);
/** Só o admin troca a fonte do time */
export async function salvarFonteDoTime(propriedade: string, conteineres: string[]): Promise<FonteDoTime> {
  const r = await fetch('/api/governanca/fonte', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ propriedade, conteineres }) });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new GovernancaErro(body?.error || `Não foi possível salvar a fonte do time (${r.status}).`, null);
  return body.fonte as FonteDoTime;
}

/* Visita vinda de um mapa ("Governança no OMNI"): abre a Governança na propriedade do mapa, só uma vez, só nesta aba. */
const K_VISITA = 'omni.governanca.visita';
export function abrirGovernancaCom(propriedade: string, conteiner?: string) {
  try { sessionStorage.setItem(K_VISITA, JSON.stringify({ propriedade, conteineres: conteiner ? [conteiner] : [] })); } catch { /* sem armazenamento */ }
}
function lerVisita(): { propriedade: string; conteineres: string[] } | null {
  try {
    const v = JSON.parse(sessionStorage.getItem(K_VISITA) || 'null');
    sessionStorage.removeItem(K_VISITA);
    return v && typeof v.propriedade === 'string' ? { propriedade: v.propriedade, conteineres: Array.isArray(v.conteineres) ? v.conteineres : [] } : null;
  } catch { return null; }
}

/** Contêineres ligados à propriedade pelos mapas, do que tem mais mapas para o que tem menos */
export function conteineresLigados(rel: RelacaoFontes | null, pid: string, todos: GtmConteiner[]) {
  const r = rel?.propriedades[pid];
  if (!r) return [] as { c: GtmConteiner; mapas: number }[];
  return Object.entries(r.conteineres)
    .map(([k, mapas]) => ({ c: todos.find((c) => chaveConteiner(c) === k)!, mapas: mapas.length }))
    .filter((x) => x.c)
    .sort((a, b) => b.mapas - a.mapas);
}

export interface FonteResolvida {
  propriedade: Ga4Propriedade | null;
  conteineres: GtmConteiner[];
  props: Ga4Propriedade[];
  conts: GtmConteiner[];
  rel: RelacaoFontes | null;
  doTime: FonteDoTime | null;
  /** true quando a fonte mostrada é a do time (não uma visita vinda de um mapa) */
  ehDoTime: boolean;
  erroGa4: GovernancaErro | null;
  erroGtm: GovernancaErro | null;
}

const comoErroGov = (e: unknown) => (e instanceof GovernancaErro ? e : new GovernancaErro(String((e as Error)?.message || e), null));

/**
 * A fonte que as telas usam, igual para todo mundo: a do time (definida pelo admin) ou,
 * sem nenhuma definida, a propriedade com mais mapas e os contêineres ligados a ela.
 * Uma visita vinda de um mapa (comVisita) vale só uma vez, só nesta aba.
 */
export async function resolverFonte(cabecalhos: { id: string; ga4: string; gtm: string }[], { comVisita = false } = {}): Promise<FonteResolvida> {
  let erroGa4: GovernancaErro | null = null;
  let erroGtm: GovernancaErro | null = null;
  const [props, conts, doTime] = await Promise.all([
    fetchGa4Propriedades().then((r) => r.itens).catch((e) => { erroGa4 = comoErroGov(e); return [] as Ga4Propriedade[]; }),
    fetchGtmConteineres().then((r) => r.itens).catch((e) => { erroGtm = comoErroGov(e); return [] as GtmConteiner[]; }),
    fetchFonteDoTime().catch(() => null),
  ]);
  const rel = cabecalhos.length ? await fetchRelacao(cabecalhos).catch(() => null) : null;
  const visita = comVisita ? lerVisita() : null;
  const pedido = visita || (doTime ? { propriedade: doTime.propriedade, conteineres: doTime.conteineres } : null);
  const comMapas = props.filter((x) => rel?.propriedades[x.id]).sort((a, b) => rel!.propriedades[b.id].mapas.length - rel!.propriedades[a.id].mapas.length);
  const propriedade = props.find((x) => x.id === pedido?.propriedade) || comMapas[0] || props[0] || null;
  let conteineres: GtmConteiner[] = [];
  if (propriedade && pedido?.propriedade === propriedade.id && pedido.conteineres.length) {
    conteineres = pedido.conteineres.map((k) => conts.find((c) => chaveConteiner(c) === k)).filter(Boolean) as GtmConteiner[];
  }
  if (!conteineres.length && propriedade) conteineres = conteineresLigados(rel, propriedade.id, conts).map((x) => x.c);
  const ehDoTime = !visita && Boolean(doTime && propriedade && doTime.propriedade === propriedade.id);
  return { propriedade, conteineres, props, conts, rel, doTime, ehDoTime, erroGa4, erroGtm };
}
