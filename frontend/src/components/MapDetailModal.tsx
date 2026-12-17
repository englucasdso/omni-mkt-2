import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Check, ChevronDown, Copy, ExternalLink, Eye, FileText, Image as ImageIcon, MousePointerClick, Network, Route, X,
} from 'lucide-react';
import { Artifact, ParameterItem, ScreenItem, SnippetItem } from '../types';
import { isMap as checkIsMap, getArtifactTypeLabel } from '../domain/artifacts';
import { resolveMeasurementClass, getMeasurementLabel } from '../domain/measurement';
import { getMapStatusMetrics } from '../domain/status';
import { findArtifactValueIssues, type ValueIssue } from '../domain/quality/valueQuality';
import { mapHeader } from '../domain/export/mapContract';
import { tipoDoEvento } from '../domain/governanca/assinatura';
import { normalizarStatus, STATUS_CONFIGS, type OfficialStatus } from '../utils/statusUtils';
import { formatUltimaSincronizacao } from '../utils/helpers';
import { getActiveWorkspaceId } from '../services/workspace';
import { classeBotao, Segmento } from './ui/Botao';

/**
 * Detalhe do mapa (PR 73, aprovado em 16/12): cabeçalho enxuto, barra de homologação e duas
 * visões. "Telas" (o que o time mais usa): cada tela com situação, tipo e os valores que a
 * identificam; o snippet abre em fundo escuro. "Parâmetros": cada chave do mapa, em quantas telas
 * aparece, os valores e o que pede atenção (escrita fora do padrão, falta em parte das telas).
 */
interface MapDetailModalProps {
  item: Artifact | null;
  onClose: () => void;
  initialTab?: 'telas' | 'parametros' | 'padroes' | 'detalhes';
  initialScreenId?: string;
  initialSnippetIndex?: number;
  onViewInTree?: (id: string) => void;
  /** Abre a jornada deste mapa (tela Jornadas) */
  onViewJourney?: (item: Artifact) => void;
  /** Situação do mapa na Saúde dos mapas (ex.: Desperdício), quando aberto por lá */
  situations?: { label: string; hex: string }[];
}

const IDENTIFICAM = ['location', 'action', 'element_name', 'flow', 'index'] as const;
const ORDEM_STATUS: OfficialStatus[] = ['VALIDADO', 'CORREÇÃO', 'NOVO', 'EXCLUIR', 'DESCONTINUAR'];
const ROTULO_STATUS: Record<OfficialStatus, [string, string]> = {
  VALIDADO: ['validada', 'validadas'], 'CORREÇÃO': ['em correção', 'em correção'], NOVO: ['nova', 'novas'],
  EXCLUIR: ['para excluir', 'para excluir'], DESCONTINUAR: ['para descontinuar', 'para descontinuar'],
};

const nomeDoParametro = (p: ParameterItem) => String(p.name || String(p.path || '').split('.').pop() || '').trim();
const valorDe = (p: ParameterItem) => String(p.raw_value ?? p.value ?? p.normalized_value ?? '').trim().replace(/^(['"`])([\s\S]*)\1$/, '$2');
const ehDinamico = (p: ParameterItem) => p.value_type === 'PLACEHOLDER' || p.value_type === 'JAVASCRIPT_REFERENCE' || /\{\{.*\}\}/.test(valorDe(p));
const chaveDaTela = (s: ScreenItem, i: number) => String(s.screen_id || `screen-${i}`);

const SituacaoTela: React.FC<{ status: OfficialStatus | null }> = ({ status }) => {
  const cfg = status ? STATUS_CONFIGS[status] : null;
  return (
    <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-omni-ink-secondary whitespace-nowrap">
      <span className="w-2 h-2 rounded-full" style={{ background: cfg?.hex || '#cbd5e1' }} aria-hidden="true" />
      {cfg?.label || 'Sem status'}
    </span>
  );
};

/** Código em fundo escuro, com o padrão e "Copiar" */
const Codigo: React.FC<{ sn: SnippetItem; destaque?: boolean; ancora: string; indice: number }> = ({ sn, destaque, ancora, indice }) => {
  const [copiado, setCopiado] = useState(false);
  const copiar = async () => {
    try { await navigator.clipboard.writeText(sn.raw_code || ''); } catch { /* sem permissão */ }
    setCopiado(true);
    setTimeout(() => setCopiado(false), 1800);
  };
  return (
    <div data-screen-id={ancora} data-snippet-index={indice}
      className={`rounded-xl bg-[#1C1C1E] overflow-hidden transition-shadow ${destaque ? 'ring-2 ring-[#F59E0B]' : ''}`}>
      <div className="flex items-center justify-between gap-3 px-3.5 py-2 border-b border-white/10">
        <span className="text-[11.5px] text-white/60 font-mono truncate" title={sn.pattern_id}>{sn.event_raw || 'disparo'} · {sn.signature?.length || 0} parâmetros</span>
        <button type="button" onClick={copiar} className="inline-flex items-center gap-1 h-7 px-2.5 rounded-full text-[11.5px] font-semibold text-white/85 bg-white/10 hover:bg-white/15 cursor-pointer">
          {copiado ? <Check className="w-3.5 h-3.5 text-[#4ADE80]" /> : <Copy className="w-3.5 h-3.5" />}{copiado ? 'Copiado' : 'Copiar'}
        </button>
      </div>
      <pre className="px-3.5 py-3 text-[12px] leading-relaxed text-[#E5E7EB] font-mono overflow-x-auto whitespace-pre">{sn.raw_code}</pre>
    </div>
  );
};

export const MapDetailModal: React.FC<MapDetailModalProps> = ({
  item, onClose, initialTab, initialScreenId, initialSnippetIndex, onViewInTree, onViewJourney, situations,
}) => {
  const [visao, setVisao] = useState<'telas' | 'parametros'>(initialTab === 'parametros' ? 'parametros' : 'telas');
  const [abertas, setAbertas] = useState<Record<string, boolean>>({});
  const [paramAberto, setParamAberto] = useState<string | null>(null);
  const [soAtencao, setSoAtencao] = useState(false);
  const [destaque, setDestaque] = useState<string | null>(null);
  const corpo = useRef<HTMLDivElement>(null);

  const telas = useMemo(() => item?.screens || [], [item]);

  // Abrir já numa tela/snippet (vindo da busca, das Jornadas ou da Saúde)
  useEffect(() => {
    if (!item) return;
    setVisao(initialTab === 'parametros' ? 'parametros' : 'telas');
    setParamAberto(null);
    setSoAtencao(false);
    if (initialScreenId === undefined) { setAbertas({}); setDestaque(null); corpo.current?.scrollTo({ top: 0 }); return; }
    const i = telas.findIndex((s, k) => String(s.screen_id) === String(initialScreenId) || String(s.screen_index) === String(initialScreenId) || `screen-${k}` === String(initialScreenId));
    const chave = i >= 0 ? chaveDaTela(telas[i], i) : String(initialScreenId);
    const sn = initialSnippetIndex !== undefined ? Number(initialSnippetIndex) : 0;
    setAbertas({ [chave]: true });
    setDestaque(`${chave}:${sn}`);
    const t1 = setTimeout(() => {
      const el = corpo.current?.querySelector(`[data-screen-id="${CSS.escape(chave)}"][data-snippet-index="${sn}"]`)
        || corpo.current?.querySelector(`[data-tela="${CSS.escape(chave)}"]`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 250);
    const t2 = setTimeout(() => setDestaque(null), 3000);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [item?.id, initialTab, initialScreenId, initialSnippetIndex]); // eslint-disable-line react-hooks/exhaustive-deps

  // Esc fecha e a página de trás não rola
  useEffect(() => {
    if (!item) return;
    const antes = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); onClose(); } };
    window.addEventListener('keydown', tecla);
    return () => { document.body.style.overflow = antes; window.removeEventListener('keydown', tecla); };
  }, [item, onClose]);

  // Cada tela: situação, tipo e os valores que a identificam
  const linhas = useMemo(() => telas.map((s, i) => {
    const valores: Partial<Record<(typeof IDENTIFICAM)[number], string>> = {};
    let tipo: 'interacao' | 'visualizacao' | null = null;
    for (const sn of s.snippets || []) {
      tipo = tipo || tipoDoEvento(sn.event_raw || sn.event_normalized || '');
      for (const p of sn.parameters || []) {
        const n = nomeDoParametro(p).toLowerCase() as (typeof IDENTIFICAM)[number];
        if (IDENTIFICAM.includes(n) && !valores[n] && !ehDinamico(p) && valorDe(p)) valores[n] = valorDe(p);
      }
    }
    const nome = (s.section || s.instruction || '').replace(/\s+/g, ' ').trim();
    return { s, i, chave: chaveDaTela(s, i), status: normalizarStatus(s.status || s.status_raw), tipo, valores, nome };
  }), [telas]);

  // Telas agrupadas pela etapa (seção da página), na ordem em que aparecem no mapa
  const etapas = useMemo(() => {
    const out: { nome: string; linhas: typeof linhas }[] = [];
    for (const l of linhas) {
      const nome = (l.s.section || '').replace(/\s+/g, ' ').trim();
      const ult = out[out.length - 1];
      if (ult && ult.nome === nome) ult.linhas.push(l); else out.push({ nome, linhas: [l] });
    }
    return out;
  }, [linhas]);

  // Cada parâmetro do mapa: telas em que aparece, valores e o que pede atenção
  const parametros = useMemo(() => {
    if (!item) return [];
    const problemas = findArtifactValueIssues(item);
    const porNome = new Map<string, { nome: string; telas: Map<string, { indice: number; valores: Set<string>; dinamico: boolean }>; eventos: Set<string> }>();
    const telasDoEvento = new Map<string, Set<string>>();
    linhas.forEach(({ s, chave, i }) => {
      for (const sn of s.snippets || []) {
        const ev = sn.event_normalized || sn.event_raw || '';
        if (!telasDoEvento.has(ev)) telasDoEvento.set(ev, new Set());
        telasDoEvento.get(ev)!.add(chave);
        for (const p of sn.parameters || []) {
          const nome = nomeDoParametro(p);
          if (!nome) continue;
          if (!porNome.has(nome)) porNome.set(nome, { nome, telas: new Map(), eventos: new Set() });
          const r = porNome.get(nome)!;
          r.eventos.add(ev);
          if (!r.telas.has(chave)) r.telas.set(chave, { indice: (s.screen_index ?? i) + 1, valores: new Set(), dinamico: false });
          const t = r.telas.get(chave)!;
          if (ehDinamico(p)) t.dinamico = true; else if (valorDe(p)) t.valores.add(valorDe(p));
        }
      }
    });
    return [...porNome.values()].map((r) => {
      const issues: Map<string, ValueIssue> = problemas.get(r.nome) || new Map();
      const esperadas = new Set<string>();
      r.eventos.forEach((ev) => telasDoEvento.get(ev)?.forEach((t) => esperadas.add(t)));
      const faltam = [...esperadas].filter((t) => !r.telas.has(t));
      const todosDinamicos = [...r.telas.values()].every((t) => t.dinamico && t.valores.size === 0);
      const valores = new Map<string, number>();
      r.telas.forEach((t) => t.valores.forEach((v) => valores.set(v, (valores.get(v) || 0) + 1)));
      const situacao: 'ok' | 'fora' | 'falta' | 'placeholder' = issues.size > 0 ? 'fora' : faltam.length > 0 ? 'falta' : todosDinamicos ? 'placeholder' : 'ok';
      return { ...r, issues, faltam, valores, situacao };
    }).sort((a, b) => (a.situacao === 'ok' ? 1 : 0) - (b.situacao === 'ok' ? 1 : 0) || b.telas.size - a.telas.size || a.nome.localeCompare(b.nome));
  }, [item, linhas]);

  if (!item) return null;

  const ehMapa = checkIsMap(item);
  const m = getMapStatusMetrics(item);
  const total = m.totalScreens || 0;
  const cab = mapHeader(item);
  const mensuracao = ehMapa ? getMeasurementLabel(resolveMeasurementClass(item)) : getArtifactTypeLabel(item.artifact_type);
  const pct = m.homologationPercentage;
  const situacaoMapa = pct === null ? 'Sem telas' : pct === 100 ? 'Homologado' : pct > 0 ? `Parcial · ${Math.round(pct)}%` : 'Não homologado';
  const corSituacao = pct === null ? '#94a3b8' : pct === 100 ? '#10b981' : pct > 0 ? '#eab308' : '#ef4444';
  const atualizado = formatUltimaSincronizacao(item.ultima_atualizacao || (item as any).date || '');
  const linhaInfo = [cab.produto || item.produto, item.versao ? `versão ${item.versao}` : '', atualizado && atualizado !== '—' ? `atualizado no Confluence em ${atualizado}` : ''].filter(Boolean).join(' · ');
  const legenda = ORDEM_STATUS.filter((k) => m.counts[k] > 0).map((k) => `${m.counts[k]} ${ROTULO_STATUS[k][m.counts[k] === 1 ? 0 : 1]}`);
  const figma = cab.figma && /^https?:\/\//.test(cab.figma) ? cab.figma : '';
  const etiquetas = [
    cab.task && cab.task !== '-' ? { r: 'Task', v: cab.task } : null,
    cab.ga4 && cab.ga4 !== '-' ? { r: 'GA4', v: cab.ga4 } : null,
    cab.gtm && cab.gtm !== '-' ? { r: 'GTM', v: cab.gtm } : null,
  ].filter(Boolean) as { r: string; v: string }[];
  const pedemAtencao = parametros.filter((p) => p.situacao === 'fora' || p.situacao === 'falta').length;
  const paramsVisiveis = soAtencao ? parametros.filter((p) => p.situacao === 'fora' || p.situacao === 'falta') : parametros;
  const todasAbertas = linhas.length > 0 && linhas.every((l) => abertas[l.chave]);

  const irParaTela = (chave: string) => {
    setVisao('telas');
    setAbertas((a) => ({ ...a, [chave]: true }));
    setTimeout(() => corpo.current?.querySelector(`[data-tela="${CSS.escape(chave)}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 120);
  };

  const ROTULO_SITUACAO = {
    ok: { t: 'No padrão', cor: '#10b981' },
    fora: { t: 'Fora do padrão', cor: '#ef4444' },
    falta: { t: 'Diferente entre telas', cor: '#eab308' },
    placeholder: { t: 'Placeholder', cor: '#3B82F6' },
  } as const;

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-4 sm:p-6 bg-black/35 backdrop-blur-[2px]"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()} role="dialog" aria-modal="true" aria-labelledby="mapa-titulo">
      <motion.div initial={{ opacity: 0, y: 10, scale: 0.99 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.2, ease: [0.2, 0.8, 0.2, 1] }}
        className="relative w-full max-w-4xl max-h-[92vh] flex flex-col bg-white rounded-2xl shadow-[0_24px_80px_rgba(0,0,0,.22)] overflow-hidden">

        {/* Cabeçalho */}
        <div className="px-6 sm:px-7 pt-6 pb-4 border-b border-omni-line shrink-0">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 mb-2">
                <span className="inline-flex items-center h-6 px-2.5 rounded-full bg-[rgba(118,118,128,0.10)] text-[11.5px] font-semibold text-omni-ink-secondary">{mensuracao}</span>
                {ehMapa && (
                  <span className="inline-flex items-center gap-1.5 h-6 px-2.5 rounded-full bg-[rgba(118,118,128,0.10)] text-[11.5px] font-semibold text-omni-ink-secondary">
                    <span className="w-2 h-2 rounded-full" style={{ background: corSituacao }} aria-hidden="true" />{situacaoMapa}
                  </span>
                )}
                {situations?.map((s) => (
                  <span key={s.label} className="inline-flex items-center gap-1.5 h-6 px-2.5 rounded-full text-[11.5px] font-semibold" style={{ background: `${s.hex}1A`, color: s.hex }}>
                    <span className="w-2 h-2 rounded-full" style={{ background: s.hex }} aria-hidden="true" />{s.label}
                  </span>
                ))}
              </div>
              <h2 id="mapa-titulo" className="omni-titulo text-[24px] font-heading font-bold leading-tight">{item.titulo}</h2>
              {linhaInfo && <p className="mt-1 text-[13px] text-omni-ink-secondary">{linhaInfo}</p>}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {onViewInTree && (
                <button type="button" onClick={() => onViewInTree(item.id)} title="Ver na árvore" aria-label="Ver na árvore"
                  className="w-9 h-9 rounded-full flex items-center justify-center text-[#A30B2B] bg-white ring-1 ring-inset ring-[#A30B2B]/35 hover:bg-[#FFF1F3] cursor-pointer">
                  <Network className="w-4 h-4" />
                </button>
              )}
              {onViewJourney && ehMapa && total > 0 && (
                <button type="button" onClick={() => onViewJourney(item)} title="Ver jornada" aria-label="Ver jornada"
                  className="w-9 h-9 rounded-full flex items-center justify-center text-[#A30B2B] bg-white ring-1 ring-inset ring-[#A30B2B]/35 hover:bg-[#FFF1F3] cursor-pointer">
                  <Route className="w-4 h-4" />
                </button>
              )}
              {item.link && <a href={item.link} target="_blank" rel="noopener noreferrer" className={classeBotao('secundario')}><ExternalLink className="w-4 h-4" />Confluence</a>}
              {ehMapa && total > 0 && (
                <a href={`/mapa/${encodeURIComponent(item.id)}?espaco=${getActiveWorkspaceId()}`} target="_blank" rel="noopener noreferrer" className={classeBotao('primario')}>
                  <Eye className="w-4 h-4" />Visualizar mapa
                </a>
              )}
              <button type="button" onClick={onClose} aria-label="Fechar"
                className="w-9 h-9 rounded-full flex items-center justify-center text-omni-ink-secondary bg-[rgba(118,118,128,0.10)] hover:bg-[rgba(118,118,128,0.18)] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {ehMapa && total > 0 && (
            <div className="mt-4">
              <div className="flex h-2 rounded-full overflow-hidden bg-[rgba(118,118,128,0.12)] gap-[2px]" aria-hidden="true">
                {ORDEM_STATUS.filter((k) => m.counts[k] > 0).map((k) => (
                  <span key={k} style={{ width: `${(m.counts[k] / total) * 100}%`, background: STATUS_CONFIGS[k].hex }} />
                ))}
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-omni-ink-secondary">
                <span>{total} {total === 1 ? 'tela' : 'telas'}{legenda.length ? ` · ${legenda.join(' · ')}` : ''}</span>
                <span>{parametros.length} parâmetros</span>
              </div>
            </div>
          )}

          {(etiquetas.length > 0 || figma) && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              {etiquetas.map((e) => (
                <span key={e.r} className="inline-flex items-center gap-1 h-6 px-2.5 rounded-full ring-1 ring-inset ring-omni-line text-[11.5px] text-omni-ink-secondary max-w-[280px]">
                  <b className="font-semibold text-omni-ink">{e.r}</b><span className="truncate font-mono">{e.v}</span>
                </span>
              ))}
              {figma && <a href={figma} target="_blank" rel="noopener noreferrer" className={classeBotao('discreto')}><ImageIcon className="w-3.5 h-3.5" />Figma</a>}
            </div>
          )}
        </div>

        {/* Corpo */}
        <div ref={corpo} className="flex-1 overflow-y-auto omni-scroll px-6 sm:px-7 py-5">
          {!ehMapa || total === 0 ? (
            <div className="py-10 text-center">
              <FileText className="w-8 h-8 mx-auto text-omni-muted" aria-hidden="true" />
              <p className="mt-3 text-[14px] font-semibold text-omni-ink">{ehMapa ? 'Este mapa ainda não tem telas reconhecidas' : `Este artefato é ${getArtifactTypeLabel(item.artifact_type).toLowerCase()}`}</p>
              <p className="mt-1 text-[13px] text-omni-ink-secondary">Abra no Confluence para ver o conteúdo completo.</p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <Segmento<'telas' | 'parametros'> valor={visao} onChange={setVisao} rotulo="Visão do mapa"
                  opcoes={[{ id: 'telas', rotulo: `Telas · ${total}` }, { id: 'parametros', rotulo: `Parâmetros · ${parametros.length}` }]} />
                {visao === 'telas' ? (
                  <button type="button" className={classeBotao('discreto')}
                    onClick={() => setAbertas(todasAbertas ? {} : Object.fromEntries(linhas.map((l) => [l.chave, true])))}>
                    {todasAbertas ? 'Fechar todas' : 'Abrir todas'}
                  </button>
                ) : pedemAtencao > 0 && (
                  <label className="inline-flex items-center gap-2 text-[12.5px] text-omni-ink-secondary cursor-pointer select-none">
                    <span className="font-semibold text-[#B45309]">{pedemAtencao} {pedemAtencao === 1 ? 'pede' : 'pedem'} atenção</span>
                    <button type="button" role="switch" aria-checked={soAtencao} aria-label="Só o que pede atenção" onClick={() => setSoAtencao((v) => !v)}
                      className={`relative w-[38px] h-[22px] rounded-full transition-colors cursor-pointer ${soAtencao ? 'bg-[#A30B2B]' : 'bg-[rgba(120,120,128,0.32)]'}`}>
                      <span className={`absolute left-0 top-[2px] w-[18px] h-[18px] rounded-full bg-white shadow transition-transform ${soAtencao ? 'translate-x-[18px]' : 'translate-x-[2px]'}`} />
                    </button>
                    Só o que pede atenção
                  </label>
                )}
              </div>

              {visao === 'telas' ? (
                <div>
                  {etapas.map((et, k) => {
                    const comLinha = etapas.length > 1 || !!et.nome;
                    const ultima = k === etapas.length - 1;
                    const lista = (
                      <ul className="divide-y divide-omni-line rounded-xl ring-1 ring-inset ring-omni-line overflow-hidden">
                        {et.linhas.map((l) => {
                          const aberta = !!abertas[l.chave];
                          const valores = IDENTIFICAM.filter((c) => l.valores[c]);
                          return (
                            <li key={l.chave} data-tela={l.chave}>
                              <button type="button" onClick={() => setAbertas((a) => ({ ...a, [l.chave]: !a[l.chave] }))} aria-expanded={aberta}
                                className={`w-full flex items-center gap-4 px-4 py-2.5 text-left cursor-pointer ${aberta ? 'bg-[#FAFAFB]' : 'hover:bg-[#FAFAFB]'}`}>
                                <span className="w-9 shrink-0 text-[12px] font-semibold text-omni-muted tabular-nums">#{(l.s.screen_index ?? l.i) + 1}</span>
                                <span className="w-[110px] shrink-0"><SituacaoTela status={l.status} /></span>
                                <span className="flex-1 min-w-0 inline-flex items-center gap-1.5 text-[12.5px] text-omni-ink-secondary">
                                  {l.tipo === 'interacao' ? <MousePointerClick className="w-3.5 h-3.5" /> : l.tipo === 'visualizacao' ? <Eye className="w-3.5 h-3.5" /> : null}
                                  {l.tipo === 'interacao' ? 'Interação' : l.tipo === 'visualizacao' ? 'Visualização' : ''}
                                </span>
                                <ChevronDown className={`w-4 h-4 shrink-0 text-omni-muted transition-transform ${aberta ? 'rotate-180' : ''}`} aria-hidden="true" />
                              </button>
                              {aberta && (
                                <div className="px-4 pb-4 pl-[68px] space-y-2.5 bg-[#FAFAFB]">
                                  {(l.s.snippets || []).map((sn, j) => (
                                    <Codigo key={sn.snippet_id || j} sn={sn} ancora={l.chave} indice={j} destaque={destaque === `${l.chave}:${j}`} />
                                  ))}
                                  {(l.s.snippets || []).length === 0 && <p className="text-[12.5px] text-omni-muted">Esta tela não tem código de disparo.</p>}
                                  {/* Valores que identificam a tela, depois do código (a instrução genérica do mapa saiu: repetia o código) */}
                                  {valores.length > 0 && (
                                    <div className="flex flex-wrap gap-1">
                                      {valores.map((c) => (
                                        <span key={c} className="inline-flex items-center h-6 px-2 rounded-md bg-[rgba(118,118,128,0.08)] text-[11.5px] font-mono text-omni-ink-secondary">
                                          <span className="text-omni-muted">{c}:</span>&nbsp;<span className="text-omni-ink break-all">{l.valores[c]}</span>
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    );
                    if (!comLinha) return <div key={k}>{lista}</div>;
                    // Opção B (aprovada em 17/12): as etapas viram marcos de uma linha do tempo bordô
                    return (
                      <div key={k} className="flex gap-3.5">
                        <div className="flex flex-col items-center w-4 shrink-0" aria-hidden="true">
                          <span className="mt-[3px] w-3.5 h-3.5 rounded-full bg-white border-[3px] border-[#A30B2B]" />
                          <span className={`flex-1 w-[2px] ${ultima ? 'bg-transparent' : 'bg-[#F3C9D1]'}`} />
                        </div>
                        <div className="flex-1 min-w-0 pb-5">
                          <div className="flex items-baseline gap-2 mb-2">
                            <h4 className="text-[12.5px] font-bold tracking-[0.01em] text-[#A30B2B] uppercase">{et.nome || 'Sem etapa'}</h4>
                            <span className="text-[11.5px] text-omni-muted">{et.linhas.length} {et.linhas.length === 1 ? 'tela' : 'telas'}</span>
                          </div>
                          {lista}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <ul className="divide-y divide-omni-line rounded-xl ring-1 ring-inset ring-omni-line overflow-hidden">
                  {paramsVisiveis.map((p) => {
                    const aberto = paramAberto === p.nome;
                    const sit = ROTULO_SITUACAO[p.situacao];
                    const vals = [...p.valores.entries()].sort((a, b) => b[1] - a[1]);
                    // Toda linha abre (pedido do Lucas, 17/12): mostra todos os valores, escritos por inteiro, e tela a tela
                    const temDetalhe = true;
                    return (
                      <li key={p.nome}>
                        <button type="button" disabled={!temDetalhe} onClick={() => setParamAberto(aberto ? null : p.nome)} aria-expanded={temDetalhe ? aberto : undefined}
                          className={`w-full flex items-center gap-3 px-4 py-3 text-left ${temDetalhe ? 'cursor-pointer hover:bg-[#FAFAFB]' : 'cursor-default'} ${aberto ? 'bg-[#FAFAFB]' : ''}`}>
                          <span className="w-[170px] shrink-0 font-mono text-[12.5px] font-semibold text-omni-ink truncate" title={p.nome}>{p.nome}</span>
                          <span className="w-[90px] shrink-0 text-[12px] text-omni-ink-secondary tabular-nums">{p.telas.size} de {total} {total === 1 ? 'tela' : 'telas'}</span>
                          <span className="flex-1 min-w-0 flex flex-wrap gap-1">
                            {vals.slice(0, 3).map(([v]) => (
                              <span key={v} className="inline-flex h-6 items-center px-2 rounded-md bg-[rgba(118,118,128,0.08)] text-[11.5px] font-mono text-omni-ink max-w-[200px]"><span className="truncate">{v}</span></span>
                            ))}
                            {vals.length > 3 && <span className="text-[11.5px] text-omni-muted self-center">+{vals.length - 3}</span>}
                            {vals.length === 0 && <span className="text-[11.5px] text-omni-muted self-center">valor dinâmico</span>}
                          </span>
                          <span className="inline-flex items-center gap-1.5 shrink-0 text-[12px] font-semibold text-omni-ink-secondary whitespace-nowrap">
                            <span className="w-2 h-2 rounded-full" style={{ background: sit.cor }} aria-hidden="true" />{sit.t}
                          </span>
                          {temDetalhe && <ChevronDown className={`w-4 h-4 shrink-0 text-omni-muted transition-transform ${aberto ? 'rotate-180' : ''}`} aria-hidden="true" />}
                        </button>
                        {aberto && (
                          <div className="px-4 pb-4 pt-1 bg-[#FAFAFB] space-y-3">
                            {p.situacao === 'fora' && (
                              <p className="text-[12.5px] text-omni-ink-secondary">
                                Como deve ser escrito: {[...new Set([...p.issues.values()].map((i) => i.suggestion))].map((s) => (
                                  <code key={s} className="ml-1 px-1.5 py-0.5 rounded bg-[#ECFDF5] text-[#047857] font-mono text-[12px]">{s}</code>
                                ))}
                              </p>
                            )}
                            <div>
                              <p className="text-[12px] font-semibold text-omni-ink mb-1.5">Todos os valores · {vals.length}</p>
                              {vals.length > 0 ? (
                                <div className="flex flex-wrap gap-1">
                                  {vals.map(([v, n]) => (
                                    <span key={v} className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md font-mono text-[12px] break-all ${p.issues.has(v) ? 'bg-[#FEF2F2] text-[#B91C1C]' : 'bg-white ring-1 ring-inset ring-omni-line text-omni-ink'}`}>
                                      {v}<span className="font-sans text-[11px] text-omni-muted whitespace-nowrap">{n} {n === 1 ? 'tela' : 'telas'}</span>
                                    </span>
                                  ))}
                                </div>
                              ) : <p className="text-[12.5px] text-omni-muted">Só valor dinâmico (placeholder ou variável), sem texto fixo.</p>}
                            </div>
                            {p.situacao === 'falta' && (
                              <p className="text-[12.5px] text-omni-ink-secondary">
                                Aparece em {p.telas.size} das telas que disparam o mesmo evento; falta em {p.faltam.length}.
                              </p>
                            )}
                            <ul className="space-y-1">
                              {[...p.telas.entries()].sort((a, b) => a[1].indice - b[1].indice).map(([chave, t]) => (
                                <li key={chave} className="flex items-center gap-3 text-[12.5px]">
                                  <span className="w-14 text-omni-muted tabular-nums">Tela {t.indice}</span>
                                  <span className="flex-1 min-w-0 flex flex-wrap gap-1">
                                    {[...t.valores].map((v) => {
                                      const errado = p.issues.has(v);
                                      return <code key={v} className={`px-1.5 py-0.5 rounded font-mono text-[12px] ${errado ? 'bg-[#FEF2F2] text-[#B91C1C]' : 'bg-[#ECFDF5] text-[#047857]'}`}>{v}</code>;
                                    })}
                                    {t.valores.size === 0 && <span className="text-omni-muted">valor dinâmico</span>}
                                  </span>
                                  <button type="button" onClick={() => irParaTela(chave)} className={classeBotao('discreto')}>Ver a tela {t.indice}</button>
                                </li>
                              ))}
                              {p.faltam.map((chave) => {
                                const l = linhas.find((x) => x.chave === chave);
                                const n = l ? (l.s.screen_index ?? l.i) + 1 : '?';
                                return (
                                  <li key={`f-${chave}`} className="flex items-center gap-3 text-[12.5px]">
                                    <span className="w-14 text-omni-muted tabular-nums">Tela {n}</span>
                                    <span className="flex-1 text-[#B45309]">não tem {p.nome}</span>
                                    <button type="button" onClick={() => irParaTela(chave)} className={classeBotao('discreto')}>Ver a tela {n}</button>
                                  </li>
                                );
                              })}
                            </ul>
                          </div>
                        )}
                      </li>
                    );
                  })}
                  {paramsVisiveis.length === 0 && <li className="px-4 py-6 text-center text-[13px] text-omni-muted">Nada pede atenção neste mapa.</li>}
                </ul>
              )}
            </>
          )}
        </div>
      </motion.div>
    </div>
  );
};
