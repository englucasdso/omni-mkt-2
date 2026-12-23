/**
 * Números da Insights, calculados uma vez a partir do inventário canônico
 * (e, quando houver conexão, do GA4 e do Tag Manager). Sem IA: o resumo em texto
 * é montado por regras a partir desses números.
 */
import type { Artifact } from '../../types';
import { isMap } from '../artifacts/artifactSelectors';
import { resolveMeasurementClass } from '../measurement/measurementResolver';
import { getMapStatusMetrics } from '../status';
import { normalizarStatus, type OfficialStatus } from '../../utils/statusUtils';
import { findValueIssuesByParameter } from '../quality/valueQuality';
import { chaveEvento } from '../governanca/cruzamento';

export const pct = (parte: number, total: number) => (total > 0 ? Math.round((parte / total) * 100) : 0);

export interface ProdutoPainel {
  nome: string;
  ids: string[];
  mapas: number;
  telas: number;
  validadas: number;
  correcao: number;
  /** Telas validadas sobre o total de telas (%) */
  homologacao: number;
  /** Mapas com todas as telas validadas (%) */
  mapasHomologados: number;
  /** Mapas só em GA4 sobre os mapas com mensuração reconhecida (%) */
  migracaoGa4: number;
  /** Telas GA4 cujo evento está chegando no GA4 (%); null sem a leitura do GA4 */
  eventosNoAr: number | null;
  correcaoIds: string[];
  legadoIds: string[];
}

export interface PainelMapas {
  totalMapas: number;
  totalTelas: number;
  status: Record<OfficialStatus, number>;
  mapasPorStatus: Record<OfficialStatus, string[]>;
  homologacao: number;
  homologados: string[];
  parciais: string[];
  naoHomologados: string[];
  semTelas: string[];
  ga4Ids: string[];
  legadoIds: string[];
  migracaoGa4: number;
  divergentes: string[];
  digitacaoIds: string[];
  valoresSuspeitos: number;
  produtos: ProdutoPainel[];
}

const STATUS_VAZIO = (): Record<OfficialStatus, number> => ({ VALIDADO: 0, 'CORREÇÃO': 0, NOVO: 0, EXCLUIR: 0, DESCONTINUAR: 0 });

/**
 * @param cobertos nomes de evento (normalizados) chegando no GA4; sem ele, "eventos no ar" fica null.
 */
export function calcularPainelMapas(artifacts: Artifact[], cobertos?: Set<string> | null): PainelMapas {
  const mapas = artifacts.filter((a) => isMap(a) && a.artifact_type === 'MAPA');
  const status = STATUS_VAZIO();
  const mapasPorStatus: Record<OfficialStatus, string[]> = { VALIDADO: [], 'CORREÇÃO': [], NOVO: [], EXCLUIR: [], DESCONTINUAR: [] };
  const homologados: string[] = [];
  const parciais: string[] = [];
  const naoHomologados: string[] = [];
  const semTelas: string[] = [];
  const ga4Ids: string[] = [];
  const legadoIds: string[] = [];
  const divergentes: string[] = [];
  const produtos = new Map<string, ProdutoPainel & { ga4: number; classificados: number; telasGa4: number; telasNoAr: number }>();
  let totalTelas = 0;

  for (const art of mapas) {
    const id = String(art.id);
    const telas = art.screens || [];
    const m = getMapStatusMetrics(art);
    if (m.homologationStatus === 'HOMOLOGADO') homologados.push(id);
    else if (m.homologationStatus === 'PARCIAL') parciais.push(id);
    else if (m.homologationStatus === 'NAO_HOMOLOGADO') naoHomologados.push(id);
    if (!telas.length) semTelas.push(id);
    if (art.status_divergent) divergentes.push(id);
    const classe = resolveMeasurementClass(art);
    if (classe === 'GA4') ga4Ids.push(id);
    if (classe === 'GA3' || classe === 'HIBRIDO') legadoIds.push(id);

    const nome = art.produto || 'Sem produto';
    const p = produtos.get(nome) || {
      nome, ids: [], mapas: 0, telas: 0, validadas: 0, correcao: 0, homologacao: 0, mapasHomologados: 0, migracaoGa4: 0, eventosNoAr: null,
      correcaoIds: [], legadoIds: [], ga4: 0, classificados: 0, telasGa4: 0, telasNoAr: 0,
    };
    p.ids.push(id);
    p.mapas += 1;
    if (m.homologationStatus === 'HOMOLOGADO') p.mapasHomologados += 1;
    if (classe === 'GA4') { p.ga4 += 1; p.classificados += 1; }
    if (classe === 'GA3' || classe === 'HIBRIDO') { p.legadoIds.push(id); p.classificados += 1; }

    const vistos = new Set<OfficialStatus>();
    for (const tela of telas) {
      const st = normalizarStatus(tela.status);
      if (st) {
        status[st] += 1;
        totalTelas += 1;
        p.telas += 1;
        if (st === 'VALIDADO') p.validadas += 1;
        if (st === 'CORREÇÃO') p.correcao += 1;
        vistos.add(st);
      }
      if (cobertos && (classe === 'GA4' || classe === 'HIBRIDO')) {
        const eventos = (tela.snippets || []).map((s) => chaveEvento(s.event_raw || s.event_normalized || '')).filter(Boolean);
        if (eventos.length) {
          p.telasGa4 += 1;
          if (eventos.some((e) => cobertos.has(e))) p.telasNoAr += 1;
        }
      }
    }
    vistos.forEach((st) => mapasPorStatus[st].push(id));
    if (vistos.has('CORREÇÃO')) p.correcaoIds.push(id);
    produtos.set(nome, p);
  }

  // Possíveis erros de digitação e os mapas onde aparecem
  const problemas = findValueIssuesByParameter(mapas);
  let valoresSuspeitos = 0;
  problemas.forEach((m) => (valoresSuspeitos += m.size));
  const digitacao = new Set<string>();
  if (problemas.size) {
    for (const art of mapas) for (const tela of art.screens || []) for (const sn of tela.snippets || []) for (const p of sn.parameters || []) {
      const v = String(p.normalized_value ?? p.value ?? '').trim();
      if (problemas.get(p.name)?.has(v)) digitacao.add(String(art.id));
    }
  }

  return {
    totalMapas: mapas.length,
    totalTelas,
    status,
    mapasPorStatus,
    homologacao: pct(status.VALIDADO, totalTelas),
    homologados, parciais, naoHomologados, semTelas,
    ga4Ids, legadoIds,
    migracaoGa4: pct(ga4Ids.length, ga4Ids.length + legadoIds.length),
    divergentes,
    digitacaoIds: [...digitacao],
    valoresSuspeitos,
    produtos: [...produtos.values()]
      .map(({ ga4, classificados, telasGa4, telasNoAr, ...p }) => ({
        ...p,
        homologacao: pct(p.validadas, p.telas),
        mapasHomologados: pct(p.mapasHomologados, p.mapas),
        migracaoGa4: pct(ga4, classificados),
        eventosNoAr: cobertos ? (telasGa4 ? pct(telasNoAr, telasGa4) : null) : null,
      }))
      .sort((a, b) => b.mapas - a.mapas),
  };
}

/* ---------------- Histórico (uma foto por dia) ---------------- */

export interface FotoInsights {
  /** AAAA-MM-DD */
  data: string;
  homologacao: number;
  mapasHomologados: number;
  migracaoGa4: number;
  tagsDocumentadas: number | null;
  eventosDocumentados: number | null;
  produtos: Record<string, { homologacao: number; migracaoGa4: number }>;
}

export type CampoFoto = 'homologacao' | 'migracaoGa4' | 'tagsDocumentadas' | 'eventosDocumentados';

const DIA = 86_400_000;
const dataUtc = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
export const hojeIso = () => new Date().toISOString().slice(0, 10);

/**
 * Variação contra a foto de ~30 dias atrás (a mais recente com 25 dias ou mais).
 * null quando ainda não há histórico tão antigo.
 */
export function variacao30Dias(historico: FotoInsights[], atual: number | null, valor: (f: FotoInsights) => number | null | undefined, hoje = hojeIso()): number | null {
  if (atual === null) return null;
  const limite = dataUtc(hoje) - 25 * DIA;
  const antigas = historico.filter((f) => dataUtc(f.data) <= limite).sort((a, b) => a.data.localeCompare(b.data));
  const base = antigas.length ? valor(antigas[antigas.length - 1]) : null;
  return base === null || base === undefined ? null : atual - base;
}

/** Valores dos últimos 30 dias para a linha pequena (só os dias com foto). */
export function serieRecente(historico: FotoInsights[], valor: (f: FotoInsights) => number | null | undefined, hoje = hojeIso()): number[] {
  const limite = dataUtc(hoje) - 30 * DIA;
  return historico
    .filter((f) => dataUtc(f.data) >= limite)
    .sort((a, b) => a.data.localeCompare(b.data))
    .map(valor)
    .filter((v): v is number => typeof v === 'number');
}

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export const nomeDoMes = (iso: string) => MESES[Number(iso.slice(5, 7)) - 1] || '';

/** Última foto de cada mês, dos últimos `meses` meses (para o gráfico de Evolução). */
export function fimDeCadaMes(historico: FotoInsights[], meses = 6): FotoInsights[] {
  const porMes = new Map<string, FotoInsights>();
  for (const f of [...historico].sort((a, b) => a.data.localeCompare(b.data))) porMes.set(f.data.slice(0, 7), f);
  return [...porMes.values()].slice(-meses);
}

/* ---------------- Resumo em texto ---------------- */

export interface EntradaResumo {
  mapas: PainelMapas;
  variacaoHomologacao: number | null;
  variacaoMigracao: number | null;
  /** Evento de conversão que caiu ou parou (o de maior volume) */
  conversaoEmQueda?: { nome: string; texto: string } | null;
  tagsSemMapa?: number | null;
  produto?: string;
  /** PR 85: % dos eventos (disparos) validados; quando vem, o resumo fala em eventos, não em telas */
  validadosEventos?: number | null;
  /** PR 85: eventos em correção por produto (nome → quantidade); quando vem, o ponto de atenção fala em eventos */
  correcaoEventos?: Record<string, number> | null;
}

const fmtN = (n: number) => n.toLocaleString('pt-BR');
const pontos = (d: number) => `${Math.abs(d)} ${Math.abs(d) === 1 ? 'ponto' : 'pontos'} a ${d >= 0 ? 'mais' : 'menos'} que há 30 dias`;

/** Duas ou três frases, cada uma com um número que está na tela. Partes em **negrito** marcadas assim. */
export function montarResumo(e: EntradaResumo): string {
  const m = e.mapas;
  if (!m.totalMapas) return 'Ainda não há mapas sincronizados para resumir.';
  const frases: string[] = [];
  const onde = e.produto ? ` em ${e.produto}` : '';
  let f1 = typeof e.validadosEventos === 'number' ? `**${e.validadosEventos}% dos eventos estão validados**${onde}` : `**${m.homologacao}% das telas estão validadas**${onde}`;
  if (e.variacaoHomologacao !== null && e.variacaoHomologacao !== 0) f1 += `, ${pontos(e.variacaoHomologacao)}`;
  frases.push(`${f1}.`);
  let f2 = `**${m.migracaoGa4}% dos mapas já estão em GA4**${m.legadoIds.length ? ` (${fmtN(m.legadoIds.length)} ainda em Universal Analytics)` : ''}`;
  if (e.variacaoMigracao !== null && e.variacaoMigracao !== 0) f2 += ` (${e.variacaoMigracao > 0 ? '+' : '−'}${Math.abs(e.variacaoMigracao)} em 30 dias)`;
  frases.push(`${f2}.`);
  const ce = e.correcaoEventos;
  const unidade = ce ? ['evento', 'eventos'] : ['tela', 'telas'];
  const pior = ce
    ? Object.entries(ce).filter(([, n]) => n > 0).map(([nome, correcao]) => ({ nome, correcao })).sort((a, b) => b.correcao - a.correcao)[0]
    : [...m.produtos].filter((p) => p.correcao > 0).sort((a, b) => b.correcao - a.correcao)[0];
  const atencao: string[] = [];
  if (pior && !e.produto) atencao.push(`**${pior.nome}**, com ${fmtN(pior.correcao)} ${pior.correcao === 1 ? unidade[0] : unidade[1]} em correção`);
  else if (pior && e.produto) atencao.push(`${pior.correcao === 1 ? 'o' : 'os'} ${fmtN(pior.correcao)} ${pior.correcao === 1 ? unidade[0] : unidade[1]} em correção`);
  if (e.conversaoEmQueda) atencao.push(`a conversão **${e.conversaoEmQueda.nome}**, que ${e.conversaoEmQueda.texto}`);
  if (atencao.length) frases.push(`O ponto de atenção ${atencao.length > 1 ? 'são' : 'é'} ${atencao.join(' e ')}.`);
  else if (e.tagsSemMapa) frases.push(`${fmtN(e.tagsSemMapa)} ${e.tagsSemMapa === 1 ? 'tag de Custom Event está' : 'tags de Custom Event estão'} no ar sem mapa.`);
  return frases.join(' ');
}
