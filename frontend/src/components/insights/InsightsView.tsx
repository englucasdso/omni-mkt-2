import { formatUltimaSincronizacao } from '../../utils/helpers';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BotaoExportar } from '../ui/BotaoExportar';
import { medir } from '../../services/medicao';
import { useNavigate } from 'react-router-dom';
import { Activity, Code, Download, FileSpreadsheet, FileText, GripVertical, Layers, LayoutGrid, Plus, Smartphone, Tag, X } from 'lucide-react';
import type { Artifact } from '../../types';
import { ROUTES } from '../../app/routes';
import { PageHeader } from '../PageHeader';
import { AcoesDoTopo, Botao } from '../ui/Botao';
import { useAuth } from '../../auth/AuthGate';
import { resolveMeasurementClass } from '../../domain/measurement/measurementResolver';
import {
  calcularPainelMapas, hojeIso, montarResumo, serieRecente, variacao30Dias, type FotoInsights,
} from '../../domain/insights/painel';
import { levantamentoDeCtas } from '../../domain/parametros/valores';
import { docDeadline } from '../../domain/documentos/status';
import { fetchDocuments } from '../../services/api';
import { fetchHistoricoInsights, registrarFotoInsights } from '../../services/insights';
import { usePainelGovernanca } from './usePainelGovernanca';
import { ViewSkeleton } from '../Skeleton';
import { BlocoEvolucao, type Acao, type Indicador, type ResumoDocs } from './blocos';
import {
  ConversoesEnxutas, CtasEnxutos, DocumentacaoEResponsaveis, FaixaIndicadores, Ga4ETagManager, OndeAgirEnxuto,
  Recolhivel, ResumoRecolhivel, StatusEmBarra, TabelaProdutos, type QuemAgir,
} from './blocosEnxutos';
import { ExportarRelatorio, type OpcoesRelatorio } from './ExportarRelatorio';
import { csvCtas, relatorioCtas } from './relatorio';
import { relatorioCompleto, type ConversaoRelatorio, type MapaAtencao } from './relatorioCompleto';
import { ehEventoDoGa4, eventosComStatus, mediaDiaria, totaisDoRelatorio, validadosDe } from '../../domain/insights/relatorio';
import { analyzeDocumentationHealth, DEFAULT_HEALTH_THRESHOLDS, HEALTH_KIND_LABEL } from '../../domain/health/documentationHealth';
import { normalizarStatus } from '../../utils/statusUtils';

export type DrillTarget = 'cards' | 'inventario';

/* ---------------- Blocos e o painel de cada pessoa ---------------- */

// PR 83: Painel enxuto. À vista: resumo, visão geral, onde agir, status e por produto; o resto fica em "Detalhes", recolhido.
type IdBloco = 'resumo' | 'indicadores' | 'ondeAgir' | 'status' | 'produtos' | 'conversoes' | 'ga4gtm' | 'ctas' | 'documentacao' | 'evolucao';
type Largura = 'inteira' | 'larga' | 'estreita' | 'metade';

const CATALOGO: { id: IdBloco; titulo: string; secao: string | null; largura: Largura }[] = [
  { id: 'resumo', titulo: 'Resumo do mês', secao: null, largura: 'inteira' },
  { id: 'indicadores', titulo: 'Visão geral', secao: 'Visão geral', largura: 'inteira' },
  { id: 'ondeAgir', titulo: 'Onde agir primeiro', secao: 'Visão geral', largura: 'larga' },
  { id: 'status', titulo: 'Status das telas', secao: 'Visão geral', largura: 'estreita' },
  { id: 'produtos', titulo: 'Por produto', secao: 'Por produto', largura: 'inteira' },
  { id: 'conversoes', titulo: 'Eventos de conversão', secao: 'Detalhes', largura: 'inteira' },
  { id: 'ga4gtm', titulo: 'GA4 e Tag Manager', secao: 'Detalhes', largura: 'inteira' },
  { id: 'ctas', titulo: 'CTAs', secao: 'Detalhes', largura: 'inteira' },
  { id: 'documentacao', titulo: 'Documentação e responsáveis', secao: 'Detalhes', largura: 'inteira' },
  { id: 'evolucao', titulo: 'Evolução', secao: 'Detalhes', largura: 'inteira' },
];
const PADRAO: IdBloco[] = CATALOGO.map((b) => b.id);
const INFO = Object.fromEntries(CATALOGO.map((b) => [b.id, b])) as Record<IdBloco, (typeof CATALOGO)[number]>;
const COLUNAS: Record<Largura, string> = { inteira: 'lg:col-span-12', larga: 'lg:col-span-7', estreita: 'lg:col-span-5', metade: 'lg:col-span-6' };

// v2 (PR 83): blocos novos; o painel personalizado antigo volta ao padrão uma vez
const chavePainel = (email: string | null | undefined) => `omni.insights.painel.v2:${(email || 'local').toLowerCase()}`;
function lerPainel(chave: string): IdBloco[] {
  try {
    const v = JSON.parse(localStorage.getItem(chave) || 'null');
    if (Array.isArray(v)) {
      const ok = v.filter((id): id is IdBloco => id in INFO);
      return [...new Set(ok)];
    }
  } catch { /* sem armazenamento */ }
  return PADRAO;
}
function gravarPainel(chave: string, ids: IdBloco[] | null) {
  try { if (ids) localStorage.setItem(chave, JSON.stringify(ids)); else localStorage.removeItem(chave); } catch { /* sem armazenamento */ }
}

const fmt = (n: number) => n.toLocaleString('pt-BR');
const plural = (n: number, um: string, varios: string) => `${fmt(n)} ${n === 1 ? um : varios}`;
const MESES_LONGOS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

/* ---------------- Tela ---------------- */

/** Um número grande da linha "Números da base" (mapas, telas, disparos, eventos, tags, produtos). */
const NumeroDaBase: React.FC<{ icone: React.ComponentType<{ className?: string }>; rotulo: string; valor: string; detalhe: string }> = ({ icone: Icone, rotulo, valor, detalhe }) => (
  <div className="rounded-2xl border border-omni-line bg-white px-4 py-3.5 min-w-0">
    <div className="flex items-center gap-1.5 text-[12.5px] text-omni-muted"><Icone className="w-3.5 h-3.5 shrink-0" />{rotulo}</div>
    <div className="text-[28px] font-bold text-omni-ink mt-1 tabular-nums leading-tight">{valor}</div>
    <div className="text-[12px] text-omni-ink-secondary mt-0.5 truncate" title={detalhe}>{detalhe}</div>
  </div>
);

export const InsightsView: React.FC<{
  artifacts: Artifact[];
  onDrillDown?: (label: string, ids: string[], target: DrillTarget) => void;
  selectedProductFilter?: string;
  selectedSubprodutoFilter?: string;
  selectedMeasurementFilter?: string;
  ultimaSincronizacao?: string | null;
  /** Volta a ver tudo (limpa produto, subproduto e mensuração) */
  onLimparFiltros?: () => void;
}> = ({ artifacts, onDrillDown, selectedProductFilter = 'all', selectedSubprodutoFilter = 'all', selectedMeasurementFilter = 'all', ultimaSincronizacao, onLimparFiltros }) => {
  const navigate = useNavigate();
  const { info } = useAuth();
  const filtrado = selectedProductFilter !== 'all' || selectedSubprodutoFilter !== 'all' || selectedMeasurementFilter !== 'all';
  const produtoFiltro = selectedProductFilter !== 'all' ? selectedProductFilter : '';

  const doFiltro = useMemo(() => artifacts.filter((a) => {
    if (a.artifact_type === 'RAIZ') return false;
    if (selectedProductFilter !== 'all' && a.produto !== selectedProductFilter) return false;
    if (selectedSubprodutoFilter !== 'all' && (a.subproduto || 'Sem subproduto') !== selectedSubprodutoFilter) return false;
    if (selectedMeasurementFilter !== 'all' && resolveMeasurementClass(a) !== selectedMeasurementFilter) return false;
    return true;
  }), [artifacts, selectedProductFilter, selectedSubprodutoFilter, selectedMeasurementFilter]);

  // Data da última leitura do Confluence: aceita ISO e o texto antigo em pt-BR (que virava "Invalid Date")
  const sincronizadoEm = (() => { const t = formatUltimaSincronizacao(ultimaSincronizacao); return t === '—' ? '' : t; })();
  const gov = usePainelGovernanca(artifacts, filtrado ? doFiltro : null);
  // O que está sendo visto, em texto ("Créditos · GA4"), e números da base do recorte
  const recorte = [
    selectedProductFilter !== 'all' ? selectedProductFilter : '',
    selectedSubprodutoFilter !== 'all' ? selectedSubprodutoFilter : '',
    selectedMeasurementFilter !== 'all' ? ({ GA4: 'GA4', GA3: 'Universal Analytics', HIBRIDO: 'Híbrido' } as Record<string, string>)[selectedMeasurementFilter] || selectedMeasurementFilter : '',
  ].filter(Boolean).join(' · ');
  const disparos = useMemo(() => doFiltro.reduce((n, a) => n + (a.screens || []).reduce((m, t) => m + (t.snippets || []).length, 0), 0), [doFiltro]);
  const produtosRecorte = useMemo(() => {
    const mapasDoRecorte = doFiltro.filter((a) => a.artifact_type === 'MAPA');
    return {
      produtos: new Set(mapasDoRecorte.map((a) => a.produto || 'Sem produto')).size,
      subprodutos: new Set(mapasDoRecorte.map((a) => `${a.produto}|${a.subproduto || ''}`).filter((k) => !k.endsWith('|'))).size,
    };
  }, [doFiltro]);
  const mapas = useMemo(() => medir('Painel: números dos mapas', () => calcularPainelMapas(doFiltro, gov.cobertos)), [doFiltro, gov.cobertos]);
  const mapasTodos = useMemo(() => (filtrado ? calcularPainelMapas(artifacts, gov.cobertos) : mapas), [filtrado, artifacts, gov.cobertos, mapas]);
  const ctas = useMemo(() => medir('Painel: levantamento de CTAs', () => levantamentoDeCtas(doFiltro)), [doFiltro]);
  // PR 85: números em eventos (disparos) e mapas 100% homologados, a mesma régua da tabela Por produto
  const totaisPainel = useMemo(() => totaisDoRelatorio(doFiltro, 'produto', ctas?.ocorrencias || []), [doFiltro, ctas]);
  // Antes era recalculado a cada desenho da tela, com a base inteira (PR 69)
  const temCtas = useMemo(() => (!filtrado ? Boolean(ctas) : Boolean(levantamentoDeCtas(artifacts))), [artifacts, filtrado, ctas]);

  // Histórico: lido ao abrir; a foto de hoje é gravada uma vez, sem filtros e depois de ler o Google
  const [historico, setHistorico] = useState<FotoInsights[]>([]);
  useEffect(() => { fetchHistoricoInsights().then(setHistorico).catch(() => setHistorico([])); }, []);
  const gravou = useRef(false);
  useEffect(() => {
    // A foto do dia é da base inteira: com filtro, espera voltar para "tudo"
    if (gravou.current || !mapasTodos.totalMapas || filtrado) return;
    if (gov.ga4.estado === 'carregando' || gov.gtm.estado === 'carregando') return;
    gravou.current = true;
    registrarFotoInsights({
      homologacao: mapasTodos.homologacao,
      mapasHomologados: mapasTodos.totalMapas ? Math.round((mapasTodos.homologados.length / mapasTodos.totalMapas) * 100) : 0,
      migracaoGa4: mapasTodos.migracaoGa4,
      tagsDocumentadas: gov.tagsDocumentadas,
      eventosDocumentados: gov.eventosDocumentados,
      produtos: Object.fromEntries(mapasTodos.produtos.map((p) => [p.nome, { homologacao: p.homologacao, migracaoGa4: p.migracaoGa4 }])),
    }).then(setHistorico).catch(() => { /* o histórico é um extra: a tela segue sem ele */ });
  }, [mapasTodos, filtrado, gov.ga4.estado, gov.gtm.estado, gov.tagsDocumentadas, gov.eventosDocumentados]);

  // Documentos com dono e ciclo de revisão
  const [docs, setDocs] = useState<ResumoDocs | null>(null);
  const [docsErro, setDocsErro] = useState('');
  useEffect(() => {
    fetchDocuments()
      .then(({ documentos }) => {
        const comPrazo = documentos.map((d) => ({ d, p: docDeadline(d) }));
        setDocs({
          total: documentos.length,
          emDia: comPrazo.filter((x) => x.p.key !== 'vencido').length,
          vencidos: comPrazo.filter((x) => x.p.key === 'vencido').sort((a, b) => a.p.daysLeft - b.p.daysLeft).map((x) => ({ ...x.d, dias: Math.abs(x.p.daysLeft) })),
        });
      })
      .catch((e) => setDocsErro(String(e?.message || e)));
  }, []);

  const abrir = useCallback((rotulo: string, ids: string[]) => { if (ids.length) onDrillDown?.(rotulo, ids, 'cards'); }, [onDrillDown]);
  const ir = useCallback((rota: string) => () => navigate(rota), [navigate]);

  /* ---- indicadores, variações e resumo ---- */
  const v = {
    homologacao: filtrado ? null : variacao30Dias(historico, mapas.homologacao, (f) => f.homologacao),
    migracao: filtrado ? null : variacao30Dias(historico, mapas.migracaoGa4, (f) => f.migracaoGa4),
    tags: variacao30Dias(historico, gov.tagsDocumentadas, (f) => f.tagsDocumentadas),
    eventos: variacao30Dias(historico, gov.eventosDocumentados, (f) => f.eventosDocumentados),
  };
  const semGa4 = gov.ga4.estado === 'pronto' ? undefined : {
    texto: gov.ga4.estado === 'carregando' ? 'Lendo o GA4…' : gov.ga4.estado === 'sem_escolha' ? 'Nenhuma propriedade do GA4 na base. Clique em Sincronizar GA4 e GTM.' : 'Não foi possível ler o GA4 agora.',
    botao: 'Abrir a Governança', onClick: ir(ROUTES.recebidos),
  };
  const semGtm = gov.gtm.estado === 'pronto' ? undefined : {
    texto: gov.gtm.estado === 'carregando' ? 'Lendo o Tag Manager…' : gov.gtm.estado === 'sem_escolha' ? 'A fonte do time não tem contêiner. O admin escolhe em Governança.' : 'Não foi possível ler o Tag Manager agora.',
    botao: 'Abrir a Governança', onClick: ir(ROUTES.tags),
  };
  const indicadores: Indicador[] = [
    { chave: 'homologacao', titulo: 'Validados', valor: totaisPainel.eventos ? validadosDe(totaisPainel) : null, variacao: v.homologacao,
      detalhe: `${fmt(totaisPainel.eventosStatus.VALIDADO)} de ${fmt(eventosComStatus(totaisPainel))} eventos · ${plural(totaisPainel.mapasHomologados, 'mapa', 'mapas')} 100% homologados`,
      serie: filtrado ? [] : serieRecente(historico, (f) => f.homologacao), onClick: () => abrir('Mapas homologados', mapas.homologados) },
    { chave: 'migracao', titulo: 'Mapas em GA4', valor: mapas.ga4Ids.length + mapas.legadoIds.length ? mapas.migracaoGa4 : null, variacao: v.migracao,
      detalhe: `${plural(mapas.legadoIds.length, 'mapa ainda', 'mapas ainda')} em Universal Analytics`,
      serie: filtrado ? [] : serieRecente(historico, (f) => f.migracaoGa4), onClick: () => abrir('Mapas com Universal Analytics', mapas.legadoIds) },
    { chave: 'tags', titulo: 'Tags documentadas', valor: gov.tagsDocumentadas, variacao: v.tags,
      detalhe: gov.tagsDocumentadas === null && gov.gtm.estado === 'pronto'
        ? `Nenhuma tag de Custom Event ${gov.vendo.filtrado ? 'nos contêineres deste recorte' : `em ${plural(gov.gtm.conteineres.length, 'contêiner', 'contêineres')}`}`
        : `${fmt(gov.tagsCustom - gov.tagsSemMapa.length)} de ${fmt(gov.tagsCustom)} tags de Custom Event, ${gov.vendo.filtrado ? 'nos' : 'em todos os'} ${plural(gov.gtm.conteineres.length, 'contêiner', 'contêineres')}`,
      serie: serieRecente(historico, (f) => f.tagsDocumentadas), semFonte: semGtm, onClick: ir(ROUTES.tags) },
    { chave: 'eventos', titulo: 'Eventos documentados', valor: gov.eventosDocumentados, variacao: v.eventos,
      detalhe: gov.porTela
        ? `${plural(gov.porTela.foraDoMapa, 'combinação de tela chegando', 'combinações de tela chegando')} sem tela nos mapas, ${gov.vendo.filtrado ? 'nas' : 'em todas as'} ${plural(gov.ga4.propriedades.length, 'propriedade', 'propriedades')}`
        : `${plural(gov.foraDoMapa.length, 'evento chegando', 'eventos chegando')} sem mapa, ${gov.vendo.filtrado ? 'nas' : 'em todas as'} ${plural(gov.ga4.propriedades.length, 'propriedade', 'propriedades')}`,
      serie: serieRecente(historico, (f) => f.eventosDocumentados), semFonte: semGa4, onClick: ir(ROUTES.recebidos) },
  ];

  const queda = gov.quedas[0];
  const resumo = montarResumo({
    validadosEventos: totaisPainel.eventos ? validadosDe(totaisPainel) : null,
    correcaoEventos: Object.fromEntries(totaisPainel.grupos.map((g) => [g.nome, g.eventosStatus['CORREÇÃO']])),
    mapas, variacaoHomologacao: v.homologacao, variacaoMigracao: v.migracao, produto: produtoFiltro || undefined,
    conversaoEmQueda: queda ? { nome: queda.nome, texto: queda.situacao.texto === 'Parou de chegar' ? 'parou de chegar nos últimos dias' : `caiu ${Math.abs(queda.variacao || 0)}% na última semana` } : null,
    tagsSemMapa: gov.tagsSemMapa.length,
  });

  /* ---- onde agir: ordem fixa de peso, só o que tem número ---- */
  const acoes: Acao[] = useMemo(() => {
    const out: Acao[] = [];
    const piorCorrecao = [...mapas.produtos].sort((a, b) => b.correcao - a.correcao)[0];
    const piorLegado = [...mapas.produtos].filter((p) => p.legadoIds.length).sort((a, b) => a.migracaoGa4 - b.migracaoGa4)[0];
    if (gov.quedas.length) out.push({ chave: 'queda', icone: 'queda', valor: gov.quedas.length, texto: gov.quedas.length === 1 ? 'evento de conversão caiu ou parou' : 'eventos de conversão caíram ou pararam', detalhe: `${gov.quedas[0].nome}: ${gov.quedas[0].situacao.texto.toLowerCase()} nos últimos 7 dias`, fonte: 'GA4', ir: ir(ROUTES.recebidos) });
    if (mapas.status['CORREÇÃO']) out.push({ chave: 'correcao', icone: 'correcao', valor: mapas.status['CORREÇÃO'], texto: mapas.status['CORREÇÃO'] === 1 ? 'tela pedindo correção' : 'telas pedindo correção', detalhe: `em ${plural(mapas.mapasPorStatus['CORREÇÃO'].length, 'mapa', 'mapas')}${piorCorrecao && !produtoFiltro ? ` · ${piorCorrecao.nome} concentra ${fmt(piorCorrecao.correcao)}` : ''}`, fonte: 'Confluence', ir: () => abrir('Mapas com telas em correção', mapas.mapasPorStatus['CORREÇÃO']) });
    if (gov.tagsSemMapa.length) out.push({ chave: 'tags', icone: 'tag', valor: gov.tagsSemMapa.length, texto: gov.tagsSemMapa.length === 1 ? 'tag de Custom Event sem mapa' : 'tags de Custom Event sem mapa', detalhe: 'implementação no ar sem documentação', fonte: 'Tag Manager', ir: ir(ROUTES.tags) });
    if (gov.foraDoMapa.length) out.push({ chave: 'eventos', icone: 'evento', valor: gov.foraDoMapa.length, texto: gov.foraDoMapa.length === 1 ? 'evento chegando no GA4 sem mapa' : 'eventos chegando no GA4 sem mapa', detalhe: `o maior: ${gov.foraDoMapa[0].nome} (${fmt(gov.foraDoMapa[0].total)} disparos)`, fonte: 'GA4', ir: ir(ROUTES.recebidos) });
    if (docs?.vencidos.length) out.push({ chave: 'docs', icone: 'documento', valor: docs.vencidos.length, texto: docs.vencidos.length === 1 ? 'documento com revisão vencida' : 'documentos com revisão vencida', detalhe: `${docs.vencidos[0].titulo}, vencido há ${plural(docs.vencidos[0].dias, 'dia', 'dias')}`, fonte: 'Documentos', ir: ir(ROUTES.documentos) });
    if (mapas.legadoIds.length) out.push({ chave: 'legado', icone: 'legado', valor: mapas.legadoIds.length, texto: mapas.legadoIds.length === 1 ? 'mapa ainda em Universal Analytics' : 'mapas ainda em Universal Analytics', detalhe: `${100 - mapas.migracaoGa4}% da base${piorLegado && !produtoFiltro ? `; ${piorLegado.nome} é o mais atrasado` : ''}`, fonte: 'Confluence', ir: () => abrir('Mapas com Universal Analytics', mapas.legadoIds) });
    if (mapas.divergentes.length) out.push({ chave: 'divergente', icone: 'divergente', valor: mapas.divergentes.length, texto: mapas.divergentes.length === 1 ? 'mapa com status divergente' : 'mapas com status divergente', detalhe: 'o cabeçalho diz uma coisa e as telas, outra', fonte: 'Confluence', ir: () => abrir('Mapas com status divergente', mapas.divergentes) });
    if (mapas.valoresSuspeitos) out.push({ chave: 'digitacao', icone: 'digitacao', valor: mapas.valoresSuspeitos, texto: mapas.valoresSuspeitos === 1 ? 'valor com possível erro de digitação' : 'valores com possível erro de digitação', detalhe: `em ${plural(mapas.digitacaoIds.length, 'mapa', 'mapas')}`, fonte: 'Confluence', ir: () => abrir('Mapas com possível erro de digitação', mapas.digitacaoIds) });
    return out.slice(0, 6);
  }, [mapas, gov.quedas, gov.tagsSemMapa, gov.foraDoMapa, docs, abrir, ir, produtoFiltro]);

  /* ---- painel de cada pessoa ---- */
  const chave = chavePainel(info?.email);
  const [ids, setIds] = useState<IdBloco[]>(() => lerPainel(chave));
  useEffect(() => { setIds(lerPainel(chave)); }, [chave]);
  const [editando, setEditando] = useState(false);
  const [arrastando, setArrastando] = useState<IdBloco | null>(null);
  const [alvo, setAlvo] = useState<IdBloco | 'fim' | null>(null);
  const salvar = (novos: IdBloco[]) => { setIds(novos); gravarPainel(chave, novos); };
  const mover = (id: IdBloco, antesDe: IdBloco | 'fim') => {
    if (id === antesDe) return;
    const sem = ids.filter((x) => x !== id);
    const i = antesDe === 'fim' ? sem.length : sem.indexOf(antesDe);
    salvar([...sem.slice(0, i), id, ...sem.slice(i)]);
  };
  const tirar = (id: IdBloco) => salvar(ids.filter((x) => x !== id));
  const adicionar = (id: IdBloco) => salvar([...ids, id]);
  const voltarAoPadrao = () => { setIds(PADRAO); gravarPainel(chave, null); };
  const personalizado = ids.join() !== PADRAO.join();

  /* ---- exportar ---- */
  const [exportando, setExportando] = useState(false);
  const [tipoRelatorio, setTipoRelatorio] = useState<'gestao' | 'ctas'>('gestao');
  const hoje = new Date();
  const mes = `${MESES_LONGOS[hoje.getMonth()]} de ${hoje.getFullYear()}`;
  const nomeUsuario = info?.email ? info.email.split('@')[0].replace(/[._]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : '';
  const fontesTexto = [
    `Confluence${sincronizadoEm ? ` (${sincronizadoEm})` : ''}`,
    gov.ga4.estado === 'pronto' ? `GA4 (${plural(gov.ga4.propriedades.length, 'propriedade', 'propriedades')})` : '',
    gov.gtm.estado === 'pronto' ? `Tag Manager (${plural(gov.gtm.conteineres.length, 'contêiner', 'contêineres')})` : '',
    docs?.total ? 'Documentos' : '',
  ].filter(Boolean).join(' · ');
  // Os nomes dos produtos saem da mesma conta do Painel (antes era refeita só para isso)
  const produtosLista = useMemo(() => mapasTodos.produtos.map((p) => p.nome), [mapasTodos]);

  const gerarHtml = useCallback((o: OpcoesRelatorio) => {
    const todos = artifacts.filter((a) => a.artifact_type !== 'RAIZ');
    const escolhidos = new Set(o.produtos);
    const base = o.produtos.length ? todos.filter((a) => escolhidos.has(String(a.produto || '').trim())) : todos;
    const um = o.produtos.length === 1 ? o.produtos[0] : '';
    const recorte = o.produtos.length === 0 ? '' : um || `${o.produtos.length} produtos`;
    const cab = { geradoEm: new Date(), geradoPor: nomeUsuario, fontes: fontesTexto };
    if (o.tipo === 'ctas') {
      const l = levantamentoDeCtas(base);
      if (!l) return '<!doctype html><p>Nenhum CTA nos mapas.</p>';
      return relatorioCtas({ ...cab, titulo: 'Levantamento de CTAs', subtitulo: `Valores de ${l.chave} documentados nos mapas${recorte ? ` · ${recorte}` : ''} · ${mes}` }, l, o.resumo);
    }
    // PR 80: relatório em páginas; um produto = visão do produto (por subproduto, comparada com o banco)
    const m = calcularPainelMapas(base, gov.cobertos);
    const ctas = levantamentoDeCtas(base);
    const ctasBanco = o.produtos.length ? levantamentoDeCtas(todos) : ctas;
    const totais = totaisDoRelatorio(base, um ? 'subproduto' : 'produto', ctas?.ocorrencias || []);
    const banco = o.produtos.length ? totaisDoRelatorio(todos, 'produto', ctasBanco?.ocorrencias || []) : totais;
    const ids = new Set(base.map((a) => String(a.id)));
    const doRecorte = (mapas: { mapa: Artifact }[]) => !o.produtos.length || mapas.some((x) => ids.has(String(x.mapa.id)));
    // Só eventos personalizados do banco: os que o GA4 traz prontos (session_start, purchase, view_item…) ficam fora
    const personalizado = (c: { nome: string; padrao: boolean }) => !c.padrao && !ehEventoDoGa4(c.nome);
    const conversoes: ConversaoRelatorio[] = gov.conversoes.filter((c) => personalizado(c) && doRecorte(c.mapas)).map((c) => ({
      nome: c.nome, propriedade: c.propriedadeNome, serie: c.serie, variacao: c.variacao, documentada: c.mapas.length > 0,
      alerta: c.situacao.aba === 'queda' ? c.situacao.texto : null,
    }));
    const quedaRecorte = gov.quedas.find((c) => personalizado(c) && doRecorte(c.mapas));
    const texto = o.resumo ? montarResumo({
      validadosEventos: totais.eventos ? validadosDe(totais) : null,
      correcaoEventos: um ? { [um]: totais.eventosStatus['CORREÇÃO'] } : Object.fromEntries(totais.grupos.map((g) => [g.nome, g.eventosStatus['CORREÇÃO']])),
      mapas: m, variacaoHomologacao: o.produtos.length ? null : v.homologacao, variacaoMigracao: o.produtos.length ? null : v.migracao, produto: um || undefined,
      conversaoEmQueda: quedaRecorte ? { nome: quedaRecorte.nome, texto: quedaRecorte.situacao.texto === 'Parou de chegar' ? 'parou de chegar nos últimos dias' : `caiu ${Math.abs(quedaRecorte.variacao || 0)}% na última semana` } : null,
      tagsSemMapa: o.produtos.length ? null : gov.tagsSemMapa.length,
    }) : null;
    // Saúde: a mesma análise da tela Saúde dos mapas, no recorte
    const saude = analyzeDocumentationHealth(base, DEFAULT_HEALTH_THRESHOLDS);
    const quem = new Map<string, { nome: string; mapas: number; correcaoEsquecida: number }>();
    for (const i of saude.items) {
      const k = i.responsavel || 'Sem responsável';
      const q = quem.get(k) || { nome: k, mapas: 0, correcaoEsquecida: 0 };
      q.mapas += 1; if (i.kind === 'CORRECAO_ESQUECIDA') q.correcaoEsquecida += 1;
      quem.set(k, q);
    }
    const alertaDe = new Map(saude.items.map((i) => [i.id, `${HEALTH_KIND_LABEL[i.kind]} há ${i.days} dias`]));
    const atencao: MapaAtencao[] = um ? base.filter((a) => a.artifact_type === 'MAPA' && (a.screens || []).length).map((a) => {
      const st = { VALIDADO: 0, 'CORREÇÃO': 0, NOVO: 0, EXCLUIR: 0, DESCONTINUAR: 0 } as MapaAtencao['status'];
      for (const t of a.screens || []) { const x = normalizarStatus(t.status); if (x) st[x] += 1; }
      const legado = ['GA3', 'HIBRIDO'].includes(resolveMeasurementClass(a));
      return { titulo: a.titulo, status: st, responsavel: String(a.responsavel || '').replace(/^[-—–\s]+$/, '').trim() || 'Sem responsável', alerta: alertaDe.get(String(a.id)) || (legado ? 'Ainda em UA (GA3)' : null) };
    }).filter((x) => x.status['CORREÇÃO'] || x.alerta).sort((a, b) => b.status['CORREÇÃO'] - a.status['CORREÇÃO']) : [];
    // Banco: as mesmas ações do Painel, mas contando só eventos personalizados (média por dia, nunca soma)
    const acoesBanco = () => acoes.flatMap((a) => {
      if (a.chave === 'queda') {
        const q = gov.quedas.filter(personalizado);
        return q.length ? [{ valor: q.length, texto: q.length === 1 ? 'conversão caiu ou parou' : 'conversões caíram ou pararam', detalhe: `${q[0].nome}: ${q[0].situacao.texto.toLowerCase()}`, fonte: a.fonte }] : [];
      }
      if (a.chave === 'eventos') {
        const f = gov.foraDoMapa.filter(personalizado).map((e) => ({ nome: e.nome, media: mediaDiaria(e.serie) })).sort((x, y) => y.media - x.media);
        return f.length ? [{ valor: f.length, texto: f.length === 1 ? 'evento personalizado chegando sem mapa' : 'eventos personalizados chegando sem mapa', detalhe: `o maior: ${f[0].nome} (${fmt(f[0].media)} por dia)`, fonte: a.fonte }] : [];
      }
      return [{ valor: a.valor, texto: a.texto, detalhe: a.detalhe, fonte: a.fonte }];
    });
    // Com produtos escolhidos, as ações saem dos mapas do recorte (GA4 e GTM não se separam por produto)
    const acoesRecorte = () => {
      const out: { valor: number; texto: string; detalhe: string; fonte: string }[] = [];
      const pior = [...totais.grupos].sort((a, b) => b.status['CORREÇÃO'] - a.status['CORREÇÃO'])[0];
      if (m.status['CORREÇÃO']) out.push({ valor: m.status['CORREÇÃO'], texto: m.status['CORREÇÃO'] === 1 ? 'tela pedindo correção' : 'telas pedindo correção', detalhe: `em ${plural(m.mapasPorStatus['CORREÇÃO'].length, 'mapa', 'mapas')}${pior && totais.grupos.length > 1 ? ` · ${pior.nome} concentra ${fmt(pior.status['CORREÇÃO'])}` : ''}`, fonte: 'Confluence' });
      if (quedaRecorte) out.push({ valor: conversoes.filter((c) => c.alerta).length, texto: 'conversões caíram ou pararam', detalhe: `${quedaRecorte.nome}: ${quedaRecorte.situacao.texto.toLowerCase()}`, fonte: 'GA4' });
      if (m.legadoIds.length) out.push({ valor: m.legadoIds.length, texto: m.legadoIds.length === 1 ? 'mapa ainda em Universal Analytics' : 'mapas ainda em Universal Analytics', detalhe: `${100 - m.migracaoGa4}% dos mapas ${um ? 'do produto' : 'do recorte'}`, fonte: 'Confluence' });
      if (m.divergentes.length) out.push({ valor: m.divergentes.length, texto: m.divergentes.length === 1 ? 'mapa com status divergente' : 'mapas com status divergente', detalhe: 'o cabeçalho diz uma coisa e as telas, outra', fonte: 'Confluence' });
      if (m.valoresSuspeitos) out.push({ valor: m.valoresSuspeitos, texto: m.valoresSuspeitos === 1 ? 'valor com possível erro de digitação' : 'valores com possível erro de digitação', detalhe: `em ${plural(m.digitacaoIds.length, 'mapa', 'mapas')}`, fonte: 'Confluence' });
      return out;
    };
    return relatorioCompleto({
      cab: { ...cab, titulo: 'Relatório de mensuração', subtitulo: `${um ? 'Resumo do produto' : 'Resumo de gestão'} · ${recorte || 'todos os produtos'} · ${mes}` },
      produto: um,
      paginas: o.paginas,
      resumo: texto,
      totais, banco,
      mapasHomologados: m.homologados.length,
      tags: o.produtos.length || gov.gtm.estado !== 'pronto' ? null : {
        documentadas: gov.tagsDocumentadas, custom: gov.tagsCustom, conteineres: gov.gtm.conteineres.length,
        semMapa: gov.tagsSemMapa.map((t: any) => ({ nome: t.nome, conteiner: t.conteiner?.nome || t.conteiner?.publicId || '', pausada: Boolean(t.pausada) })),
        pausadas: gov.tagsSemMapa.filter((t) => t.pausada).length,
      },
      eventosDocumentados: gov.eventosDocumentados,
      propriedades: gov.ga4.propriedades.length,
      conversoes,
      ctas,
      porTela: o.produtos.length ? null : gov.porTela,
      foraDoMapa: o.produtos.length ? [] : gov.foraDoMapa.filter(personalizado)
        .map((e) => ({ nome: e.nome, mediaDia: mediaDiaria(e.serie), propriedade: e.propriedadeNome })).sort((a, b) => b.mediaDia - a.mediaDia),
      acoes: o.produtos.length ? acoesRecorte() : acoesBanco(),
      saude: {
        avaliados: saude.evaluated, emDia: Math.max(0, saude.evaluated - saude.items.length),
        desperdicio: saude.wasteScreens, correcaoEsquecida: saude.byKind.CORRECAO_ESQUECIDA.ids.length, parados: saude.byKind.PARADO.screens,
        quem: [...quem.values()].sort((a, b) => b.mapas - a.mapas), atencao,
      },
      docsVencidos: o.produtos.length ? [] : (docs?.vencidos || []).map((x) => ({ titulo: x.titulo, dias: x.dias })),
    });
  }, [artifacts, nomeUsuario, fontesTexto, mes, gov, acoes, v.homologacao, v.migracao, docs]);

  const gerarCsv = useCallback((produtos: string[]) => {
    const escolhidos = new Set(produtos);
    const base = produtos.length ? artifacts.filter((a) => escolhidos.has(String(a.produto || '').trim())) : artifacts;
    const l = levantamentoDeCtas(base);
    return l ? csvCtas(l) : null;
  }, [artifacts]);
  const nomeArquivo = (o: OpcoesRelatorio) => `${o.tipo === 'ctas' ? 'levantamento-de-ctas' : 'relatorio-de-mensuracao'}${o.produtos.length === 1 ? `-${o.produtos[0]}` : o.produtos.length ? `-${o.produtos.length}-produtos` : ''}-${hojeIso()}`
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-');

  /* ---- render ---- */
  const variacaoProduto = (nome: string) => {
    if (filtrado) return null;
    const atual = mapasTodos.produtos.find((p) => p.nome === nome);
    return variacao30Dias(historico, atual ? atual.homologacao : null, (f) => f.produtos?.[nome]?.homologacao);
  };
  /* ---- Painel enxuto (PR 83): números dos blocos novos ---- */
  const idsDoProduto = useCallback((nome: string) => mapas.produtos.find((p) => p.nome === nome)?.ids || [], [mapas.produtos]);
  // Só eventos personalizados (os do GA4, como session_start e view_item, ficam fora)
  const personalizadoGa4 = (c: { nome: string; padrao: boolean }) => !c.padrao && !ehEventoDoGa4(c.nome);
  const conversoesPainel = useMemo(() => gov.conversoes.filter(personalizadoGa4), [gov.conversoes]);
  const foraPainel = useMemo(() => gov.foraDoMapa.filter(personalizadoGa4).sort((a, b) => mediaDiaria(b.serie) - mediaDiaria(a.serie)), [gov.foraDoMapa]);
  const quemAgir: QuemAgir[] = useMemo(() => {
    const quem = new Map<string, QuemAgir>();
    for (const i of analyzeDocumentationHealth(doFiltro, DEFAULT_HEALTH_THRESHOLDS).items) {
      const k = i.responsavel && i.responsavel !== '-' ? i.responsavel : 'Sem responsável';
      const q = quem.get(k) || { nome: k, mapas: 0, correcaoEsquecida: 0 };
      q.mapas += 1; if (i.kind === 'CORRECAO_ESQUECIDA') q.correcaoEsquecida += 1;
      quem.set(k, q);
    }
    return [...quem.values()].sort((a, b) => b.correcaoEsquecida - a.correcaoEsquecida || b.mapas - a.mapas);
  }, [doFiltro]);
  const caidasPainel = conversoesPainel.filter((c) => c.situacao.aba === 'queda').length;
  const resumoCurto = (
    <>
      {validadosDe(totaisPainel)}% dos eventos validados · {mapas.migracaoGa4}% dos mapas em GA4
      {caidasPainel > 0 && <> · <span className="text-[#B45309]">{caidasPainel} {caidasPainel === 1 ? 'conversão caiu' : 'conversões caíram'}</span></>}
    </>
  );
  const semGa4Texto = gov.ga4.estado === 'pronto' ? undefined : gov.ga4.estado === 'carregando' ? 'Lendo o GA4…' : 'Sem leitura do GA4 agora. Veja em Fontes, no topo.';
  const resumoDe: Record<string, React.ReactNode> = {
    conversoes: semGa4Texto || <>{plural(conversoesPainel.length, 'key event', 'key events')} em {plural(new Set(conversoesPainel.map((c) => c.propriedadeId)).size, 'propriedade', 'propriedades')}{caidasPainel > 0 && <> · <span className="text-[#B45309]">{caidasPainel} {caidasPainel === 1 ? 'caiu ou parou' : 'caíram ou pararam'}</span></>}</>,
    ga4gtm: [
      gov.porTela ? `${fmt(gov.porTela.telasNoAr)} de ${fmt(gov.porTela.telas)} telas no ar` : '',
      gov.ga4.estado === 'pronto' ? plural(foraPainel.length, 'evento sem mapa', 'eventos sem mapa') : '',
      gov.gtm.estado === 'pronto' ? plural(gov.tagsSemMapa.length, 'tag sem mapa', 'tags sem mapa') : '',
    ].filter(Boolean).join(' · ') || 'Sem leitura do GA4 e do Tag Manager agora',
    ctas: ctas ? `${plural(ctas.distintos, 'CTA documentado', 'CTAs documentados')} · ${fmt(ctas.paraPadronizar.length)} escritos de outro jeito` : 'Nenhum mapa usa element_name',
    documentacao: [
      docs ? `${plural(docs.vencidos.length, 'documento com revisão vencida', 'documentos com revisão vencida')}` : '',
      `${plural(quemAgir.filter((q) => q.correcaoEsquecida > 0).length, 'responsável', 'responsáveis')} com correção esquecida`,
    ].filter(Boolean).join(' · '),
    evolucao: historico.length >= 2 ? `homologação e mapas em GA4, desde ${new Date(historico[0].data).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}` : 'o histórico começou agora',
  };

  const bloco = (id: IdBloco): React.ReactNode => {
    const detalhe = (filho: React.ReactNode) => <Recolhivel id={id} titulo={INFO[id].titulo} resumo={resumoDe[id]}>{filho}</Recolhivel>;
    switch (id) {
      case 'resumo': return <ResumoRecolhivel texto={resumo} curto={resumoCurto} mes={MESES_LONGOS[hoje.getMonth()]} produto={produtoFiltro || undefined} />;
      case 'indicadores': return <FaixaIndicadores itens={indicadores} />;
      case 'ondeAgir': return <OndeAgirEnxuto acoes={acoes} />;
      case 'status': return <StatusEmBarra mapas={mapas} totais={totaisPainel} abrir={abrir} />;
      case 'produtos': return <TabelaProdutos totais={totaisPainel} idsDoProduto={idsDoProduto} abrir={abrir} />;
      case 'conversoes': return detalhe(<ConversoesEnxutas linhas={conversoesPainel} semGa4={semGa4Texto} irConversoes={ir(ROUTES.conversoes)} />);
      case 'ga4gtm': return detalhe(<Ga4ETagManager gov={gov} foraDoMapa={foraPainel} irRecebidos={ir(ROUTES.recebidos)} irTags={ir(ROUTES.tags)} />);
      case 'ctas': return detalhe(<CtasEnxutos ctas={ctas} irParametros={ir(`${ROUTES.parametros_analise}?modo=valor`)} />);
      case 'documentacao': return detalhe(<DocumentacaoEResponsaveis docs={docs} erro={docsErro} quem={quemAgir} irDocumentos={ir(ROUTES.documentos)} irSaude={ir(ROUTES.saude)} />);
      case 'evolucao': return detalhe(<BlocoEvolucao historico={historico} semCartao />);
    }
  };

  // Seções: o título aparece quando a seção muda (no painel padrão e no personalizado)
  // A tela inteira espera o GA4 e o Tag Manager: nada de pedaços carregando depois.
  // Com o pré-carregamento da abertura, a leitura já está guardada e isso passa direto.
  if (gov.ga4.estado === 'carregando' || gov.gtm.estado === 'carregando') return <ViewSkeleton kind="insights" />;

  let secaoAnterior: string | null = null;
  const faltando = CATALOGO.filter((b) => !ids.includes(b.id));

  return (
    <div className={`w-full min-w-0 ${editando ? 'lg:pr-[320px]' : ''}`}>
      <PageHeader title="Insights" caminho={['Painel', 'Visão geral']}
        subtitle={editando ? 'Personalizando: arraste os blocos, tire o que não usa e adicione o que falta. Fica salvo só para você.' : 'Como está a mensuração do banco: o que está documentado, o que está no ar e onde agir primeiro.'} />
      <AcoesDoTopo>
        {editando ? (
          <Botao tipo="primario" onClick={() => setEditando(false)}>Concluir</Botao>
        ) : (
          <>
            <Botao icone={LayoutGrid} onClick={() => setEditando(true)}>Personalizar</Botao>
            <BotaoExportar desabilitado={!mapasTodos.totalMapas} opcoes={[
              { id: 'gestao', rotulo: 'Relatório de mensuração (PDF)', detalhe: 'Para a gestão: números, homologação e onde agir', icone: FileText, acao: () => { setTipoRelatorio('gestao'); setExportando(true); } },
              { id: 'ctas', rotulo: 'Levantamento de CTAs (PDF ou Excel)', detalhe: 'Valores de CTA documentados nos mapas', icone: FileSpreadsheet, acao: () => { setTipoRelatorio('ctas'); setExportando(true); }, desabilitado: !temCtas },
            ]} />
          </>
        )}
      </AcoesDoTopo>

      {!editando && ids.includes('resumo') && <div className="mt-5">{bloco('resumo')}</div>}
      {!editando && (
        <>
          <h2 className="mt-6 mb-2.5 text-[12.5px] font-semibold text-omni-muted">Números da base</h2>
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
            {/* PR 85: em eventos (disparos), não em telas */}
            <NumeroDaBase icone={LayoutGrid} rotulo="Mapas" valor={fmt(totaisPainel.mapas)} detalhe={`${fmt(totaisPainel.mapasHomologados)} 100% homologados`} />
            <NumeroDaBase icone={Code} rotulo="Eventos" valor={fmt(totaisPainel.eventos)} detalhe="disparos documentados nos mapas" />
            <NumeroDaBase icone={Smartphone} rotulo="Validados" valor={fmt(totaisPainel.eventosStatus.VALIDADO)} detalhe={`${validadosDe(totaisPainel)}% dos eventos`} />
            {gov.porTela
              ? <NumeroDaBase icone={Activity} rotulo="No ar" valor={fmt(gov.porTela.telasNoAr)} detalhe={`de ${fmt(gov.porTela.telas)} conferidos no GA4`} />
              : <NumeroDaBase icone={Activity} rotulo="No ar" valor={gov.eventosNoAr === null ? '—' : fmt(gov.eventosNoAr)} detalhe={gov.eventosNoAr === null ? 'sem leitura do GA4' : `no GA4 em ${gov.ga4.dias} dias`} />}
            <NumeroDaBase icone={Tag} rotulo="Tags Custom Event" valor={gov.gtm.estado === 'pronto' ? fmt(gov.tagsCustom) : '—'} detalhe={gov.gtm.estado === 'pronto' ? `em ${plural(gov.gtm.conteineres.length, 'contêiner', 'contêineres')}` : 'sem leitura do Tag Manager'} />
            <NumeroDaBase icone={Layers} rotulo="Produtos" valor={fmt(produtosRecorte.produtos)} detalhe={plural(produtosRecorte.subprodutos, 'subproduto', 'subprodutos')} />
          </div>
        </>
      )}

      {editando && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#F5C7CF] bg-[#FFF5F6] px-4 py-2.5 text-[13px] text-omni-bordo">
          <span>Editando o painel. As mudanças ficam salvas só para você, neste navegador. Quando terminar, clique em Concluir, no topo.</span>
          <span className="flex gap-2">
            <Botao onClick={voltarAoPadrao} disabled={!personalizado}>Voltar ao padrão</Botao>
          </span>
        </div>
      )}

      {ids.length === 0 && (
        <div className="mt-6 rounded-2xl border-2 border-dashed border-[#D5D9E0] p-10 text-center">
          <p className="text-sm font-semibold text-omni-ink">O painel está vazio.</p>
          <p className="text-sm text-omni-muted mt-1">Adicione blocos pelo catálogo ou volte ao painel padrão.</p>
          <div className="mt-4 flex justify-center gap-2">
            {!editando && <Botao icone={LayoutGrid} onClick={() => setEditando(true)}>Personalizar</Botao>}
            <Botao tipo="primario" onClick={voltarAoPadrao}>Voltar ao padrão</Botao>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 mt-5 items-stretch">
        {ids.filter((id) => editando || id !== 'resumo').map((id) => {
          const b = INFO[id];
          const titulo = b.secao && b.secao !== secaoAnterior && !editando ? b.secao : null;
          secaoAnterior = b.secao;
          return (
            <React.Fragment key={id}>
              {titulo && (
                <p className="col-span-full flex items-center gap-3 text-[13px] font-bold text-omni-muted mt-5 first:mt-0 after:content-[''] after:flex-1 after:h-px after:bg-[#E3E6EB]">{titulo}</p>
              )}
              {editando ? (
                <div
                  className={`${COLUNAS[b.largura]} col-span-1 relative rounded-2xl transition-shadow ${arrastando === id ? 'opacity-60' : ''} ${alvo === id && arrastando !== id ? 'outline outline-2 outline-dashed outline-omni-rubi outline-offset-4' : 'outline outline-[1.5px] outline-dashed outline-[#C9CFD8] outline-offset-4'}`}
                  data-bloco={id}
                  draggable
                  onDragStart={(e) => { setArrastando(id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', id); }}
                  onDragEnd={() => { setArrastando(null); setAlvo(null); }}
                  onDragOver={(e) => { e.preventDefault(); if (alvo !== id) setAlvo(id); }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const de = (e.dataTransfer.getData('text/plain') || arrastando) as IdBloco;
                    if (de in INFO) ids.includes(de) ? mover(de, id) : salvar([...ids.slice(0, ids.indexOf(id)), de, ...ids.slice(ids.indexOf(id))]);
                    setAlvo(null); setArrastando(null);
                  }}>
                  <span className="absolute top-2.5 right-3 z-10 flex items-center gap-1 bg-white border border-[#E6E9EE] rounded-lg pl-1.5 pr-1 py-1 shadow-sm">
                    <GripVertical className="w-3.5 h-3.5 text-[#9AA1AD] cursor-grab" aria-hidden="true" />
                    <span className="text-[11px] text-omni-muted cursor-grab">arrastar</span>
                    <button type="button" onClick={() => tirar(id)} aria-label={`Tirar ${b.titulo} do painel`} className="ml-1 p-0.5 rounded text-[#9AA1AD] hover:text-omni-bordo hover:bg-omni-mist cursor-pointer"><X className="w-3.5 h-3.5" /></button>
                  </span>
                  <div className="pointer-events-none select-none h-full">{bloco(id)}</div>
                </div>
              ) : (
                <div className={`${COLUNAS[b.largura]} col-span-1 min-w-0`}>{bloco(id)}</div>
              )}
            </React.Fragment>
          );
        })}
        {editando && (
          <div className={`col-span-full h-20 rounded-2xl border-2 border-dashed flex items-center justify-center text-[13px] font-semibold ${alvo === 'fim' ? 'border-omni-rubi bg-[rgba(204,9,47,0.04)] text-omni-rubi' : 'border-[#D5D9E0] text-omni-muted'}`}
            onDragOver={(e) => { e.preventDefault(); setAlvo('fim'); }}
            onDragLeave={() => setAlvo(null)}
            onDrop={(e) => { e.preventDefault(); const de = (e.dataTransfer.getData('text/plain') || arrastando) as IdBloco; if (de in INFO) (ids.includes(de) ? mover(de, 'fim') : adicionar(de)); setAlvo(null); setArrastando(null); }}>
            Solte aqui para levar para o fim
          </div>
        )}
      </div>

      {/* PR 83: o convite para personalizar saiu do fim da tela (o botão Personalizar fica no topo) */}

      {editando && (
        <aside className="hidden lg:block fixed right-0 top-[60px] bottom-0 w-[300px] bg-white border-l border-[#E6E9EE] p-5 overflow-y-auto z-20" aria-label="Blocos do painel">
          <h3 className="text-base font-heading font-bold text-omni-ink">Blocos</h3>
          <p className="text-[12.5px] text-omni-muted mt-0.5 mb-4">Arraste para o painel ou clique em Adicionar.</p>
          <ul className="space-y-2">
            {CATALOGO.map((b) => {
              const noPainel = ids.includes(b.id);
              return (
                <li key={b.id} draggable={!noPainel}
                  onDragStart={(e) => { setArrastando(b.id); e.dataTransfer.setData('text/plain', b.id); }}
                  onDragEnd={() => { setArrastando(null); setAlvo(null); }}
                  className={`flex items-center gap-2.5 px-3 py-2.5 rounded-[10px] border border-[#E6E9EE] ${noPainel ? 'bg-[#F7F8FA]' : 'bg-white cursor-grab'}`}>
                  <GripVertical className="w-3.5 h-3.5 text-[#9AA1AD] shrink-0" aria-hidden="true" />
                  <span className={`flex-1 text-[13px] ${noPainel ? 'text-[#9AA1AD]' : 'text-omni-ink'}`}>{b.titulo}</span>
                  {noPainel ? <span className="text-[11.5px] text-[#9AA1AD]">no painel</span> : (
                    <button type="button" onClick={() => adicionar(b.id)} className="inline-flex items-center gap-1 text-[12px] font-semibold text-omni-rubi hover:text-omni-bordo cursor-pointer"><Plus className="w-3.5 h-3.5" />Adicionar</button>
                  )}
                </li>
              );
            })}
          </ul>
          {faltando.length === 0 && <p className="text-[12px] text-omni-muted mt-4">Todos os blocos estão no painel.</p>}
        </aside>
      )}

      <ExportarRelatorio aberto={exportando} onFechar={() => setExportando(false)} produtos={produtosLista} produtoInicial={produtoFiltro}
        mes={mes.charAt(0).toUpperCase() + mes.slice(1)} temCtas={temCtas}
        gerarHtml={gerarHtml} gerarCsv={gerarCsv} nomeArquivo={nomeArquivo} tipoInicial={tipoRelatorio} />
    </div>
  );
};
