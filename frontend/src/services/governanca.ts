/** Leitura do GA4 e do Tag Manager para as telas de Governança. */

export interface Ga4Propriedade { id: string; nome: string; conta: string }
export interface Ga4Evento { nome: string; total: number; serie: number[]; conversao: boolean }
export interface Ga4Eventos { propriedade: string; dias: number; eventos: Ga4Evento[]; guardadoEm: string }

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
  acionadoresDetalhe?: { nome: string; tipo: string }[];
  bloqueios?: string[];
  parametros?: { nome: string; valor: string }[];
  medicao?: string;
  observacao?: string;
  /** Link da tag no Tag Manager */
  link?: string;
  alteradaEm: string | null;
}
export interface GtmTags {
  conteiner: { contaId: string; id: string; publicId: string; nome: string };
  versao: { id: string; nome: string; publicadaEm: string | null; link?: string };
  tags: GtmTag[];
  guardadoEm: string;
}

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

export const fetchGa4Propriedades = () => get<{ itens: Ga4Propriedade[] }>('/ga4/propriedades');
export const fetchGa4Eventos = (propriedade: string, atualizar?: boolean) =>
  get<Ga4Eventos>(`/ga4/eventos?propriedade=${encodeURIComponent(propriedade)}${q(atualizar)}`);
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
