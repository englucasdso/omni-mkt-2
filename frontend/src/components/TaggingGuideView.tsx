import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Copy, Check, ExternalLink, BookOpen, ArrowLeft, ArrowRight, Circle, CircleDot } from 'lucide-react';
import { Artifact } from '../types';
import { StandardBlock, StandardDoc } from '../domain/padroes/types';
import { isParameterTable, mapsByParameter, parameterName } from '../domain/padroes/standardsCatalog';
import { shortDocTitle } from '../domain/padroes/sanitize';
import { fetchStandards, fetchDocuments, peekStandards, peekDocuments, describeError } from '../services/api';
import { Skeleton } from './Skeleton';
import { ControlledDoc, DOC_STATUS, docDeadline, formatShortDate, montarTrilhas } from '../domain/documentos/status';
import { tituloDe, useOrdenacao } from './TabelaOrdenavel';

interface Props {
  artifacts: Artifact[];
  /** Busca do cabeçalho (procura em todos os documentos) */
  query: string;
  onQueryChange: (q: string) => void;
  /** Abre Conhecimento › Documentos */
  onOpenDocuments: () => void;
  onDrillDown: (label: string, ids: string[], target: 'cards' | 'inventario') => void;
}

const fmt = (n: number) => n.toLocaleString('pt-BR');
const norm = (s: string) =>
  String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
const blockId = (docId: string, i: number) => `guia-${docId}-${i}`;

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

/** Texto pesquisável de um bloco */
function blockText(b: StandardBlock): string {
  switch (b.type) {
    case 'heading':
    case 'paragraph':
      return b.text;
    case 'list':
      return b.items.join('\n');
    case 'code':
      return `${b.title}\n${b.text}`;
    case 'table':
      return [b.headers.join(' '), ...b.rows.map((r) => r.join(' '))].join('\n');
  }
}

/** Trecho curto em volta do termo encontrado */
function excerpt(text: string, q: string): { before: string; hit: string; after: string } {
  const flat = text.replace(/\s+/g, ' ').trim();
  const i = norm(flat).indexOf(q);
  if (i < 0) return { before: flat.slice(0, 140), hit: '', after: '' };
  const start = Math.max(0, i - 60);
  return {
    before: (start > 0 ? '...' : '') + flat.slice(start, i),
    hit: flat.slice(i, i + q.length),
    after: flat.slice(i + q.length, i + q.length + 80) + (i + q.length + 80 < flat.length ? '...' : ''),
  };
}

const CodeBlock: React.FC<{ block: Extract<StandardBlock, { type: 'code' }> }> = ({ block }) => {
  const [copied, setCopied] = useState(false);
  return (
    <figure className="rounded-xl overflow-hidden border border-black/10 bg-[#1A1D24]">
      <figcaption className="flex items-center justify-between gap-3 px-4 h-9 border-b border-white/10">
        <span className="text-xs font-medium text-gray-300 truncate">{block.title || block.language || 'Código'}</span>
        <button
          type="button"
          onClick={async () => {
            if (await copyText(block.text)) {
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            }
          }}
          className="inline-flex items-center gap-1.5 text-[11px] font-medium text-gray-400 hover:text-white cursor-pointer"
        >
          {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          {copied ? 'Copiado' : 'Copiar'}
        </button>
      </figcaption>
      <pre className="px-4 py-3 text-[12.5px] leading-relaxed font-mono text-gray-100 overflow-x-auto custom-scrollbar whitespace-pre">
        {block.text}
      </pre>
    </figure>
  );
};

const TableBlock: React.FC<{
  block: Extract<StandardBlock, { type: 'table' }>;
  usage: Map<string, string[]>;
  onDrillDown: Props['onDrillDown'];
}> = ({ block, usage, onDrillDown }) => {
  const paramTable = isParameterTable(block.headers);
  // Ordenar clicando no título da coluna (as colunas vêm do documento)
  const usoDe = (row: string[]) => { const n = paramTable ? parameterName(String(row[0] || '').split('\n')[0]) : ''; return n ? (usage.get(n) || []).length : 0; };
  const getters: Record<string, (row: string[]) => string | number> = Object.fromEntries(block.headers.map((_, i) => [String(i), (row: string[]) => String(row[i] ?? '')]));
  getters.uso = usoDe;
  const ordem = useOrdenacao(block.rows as string[][], getters);
  const titulo = tituloDe(ordem);
  return (
    <div className="rounded-xl border border-omni-line overflow-hidden">
      <div className="overflow-x-auto custom-scrollbar">
        <table className="w-full text-[13px]">
          {block.headers.length > 0 && (
            <thead className="bg-omni-mist">
              <tr>
                {block.headers.map((h, i) => titulo(String(i), h, { className: 'text-left font-semibold text-omni-ink px-3.5 py-2.5 border-b border-omni-line whitespace-nowrap' }))}
                {paramTable && titulo('uso', 'Nos mapas', { className: 'text-right font-semibold text-omni-ink px-3.5 py-2.5 border-b border-omni-line whitespace-nowrap', direita: true })}
              </tr>
            </thead>
          )}
          <tbody>
            {ordem.ordenada.map((row, r) => {
              const name = paramTable ? parameterName(String(row[0] || '').split('\n')[0]) : '';
              const ids = name ? usage.get(name) || [] : [];
              return (
                <tr key={r} className="align-top border-b border-omni-line-subtle last:border-0">
                  {row.map((cell, c) => (
                    <td
                      key={c}
                      className={`px-3.5 py-2.5 whitespace-pre-line ${
                        paramTable && c === 0 ? 'font-mono font-semibold text-omni-ink whitespace-nowrap' : 'text-omni-ink-secondary'
                      }`}
                    >
                      {cell}
                    </td>
                  ))}
                  {paramTable && (
                    <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                      {ids.length > 0 ? (
                        <button
                          type="button"
                          onClick={() => onDrillDown(`Mapas com o parâmetro ${name}`, ids, 'cards')}
                          title="Abrir esses mapas em Cards"
                          className="text-xs font-semibold text-omni-ink hover:text-omni-bordo tabular-nums cursor-pointer"
                        >
                          {fmt(ids.length)} {ids.length === 1 ? 'mapa' : 'mapas'}
                        </button>
                      ) : (
                        <span className="text-xs text-omni-muted">nenhum</span>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

/** Item de leitura: o cadastro (trilha, revisão) com o conteúdo importado, se houver */
interface ReadingItem {
  id: string;
  titulo: string;
  doc: ControlledDoc | null;
  content: StandardDoc | null;
}

/** Trilhas: leitura dos documentos importados, organizados em trilhas (como no Confluence) */
export const TaggingGuideView: React.FC<Props> = ({ artifacts, query, onQueryChange, onOpenDocuments, onDrillDown }) => {
  const [params, setParams] = useSearchParams();
  const [contents, setContents] = useState<StandardDoc[]>(() => peekStandards() || []);
  const [docs, setDocs] = useState<ControlledDoc[]>(() => (peekDocuments()?.documentos as ControlledDoc[]) || []);
  const [loading, setLoading] = useState(() => !(peekStandards() && peekDocuments()));
  const [error, setError] = useState<string | null>(null);
  const [focusBlock, setFocusBlock] = useState<number | null>(null);
  const articleRef = useRef<HTMLDivElement>(null);
  const cameFromDocs = params.get('de') === 'documentos';

  useEffect(() => {
    Promise.all([fetchStandards(), fetchDocuments().then((d) => d.documentos).catch(() => [] as ControlledDoc[])])
      .then(([std, cad]) => { setContents(std); setDocs(cad); })
      .catch((e) => setError(describeError(e)))
      .finally(() => setLoading(false));
  }, []);

  // Trilhas a partir do cadastro; conteúdo sem cadastro vai para "Outros documentos"
  const trilhas = useMemo(() => {
    const byId = new Map(contents.map((c) => [c.id, c]));
    const used = new Set<string>();
    const out = montarTrilhas(docs).map((t) => ({
      nome: t.nome,
      itens: t.docs.map((d): ReadingItem => {
        const content = d.conteudo_id ? byId.get(d.conteudo_id) || null : null;
        if (content) used.add(content.id);
        return { id: d.id, titulo: d.titulo, doc: d, content };
      }),
    }));
    const soltos = contents.filter((c) => !used.has(c.id)).map((c): ReadingItem => ({ id: c.id, titulo: shortDocTitle(c.title), doc: null, content: c }));
    if (soltos.length) {
      const outros = out.find((t) => t.nome === 'Outros documentos');
      if (outros) outros.itens.push(...soltos); else out.push({ nome: 'Outros documentos', itens: soltos });
    }
    return out;
  }, [docs, contents]);

  const legiveis = useMemo(() => trilhas.flatMap((t) => t.itens.filter((i) => i.content)), [trilhas]);
  const wanted = params.get('doc') || '';
  const item = legiveis.find((i) => i.id === wanted || i.content?.id === wanted) || legiveis[0];
  const content = item?.content || null;
  const trilha = item ? trilhas.find((t) => t.itens.some((i) => i.id === item.id)) : undefined;
  const naTrilha = trilha ? trilha.itens.filter((i) => i.content) : [];
  const pos = item ? naTrilha.findIndex((i) => i.id === item.id) : -1;
  const anterior = pos > 0 ? naTrilha[pos - 1] : null;
  const proximo = pos >= 0 && pos < naTrilha.length - 1 ? naTrilha[pos + 1] : null;

  const usage = useMemo(() => mapsByParameter(artifacts), [artifacts]);

  // Ao abrir um documento (ou um resultado da busca), leva até o ponto certo
  useEffect(() => {
    if (!content) return;
    if (focusBlock === null) {
      articleRef.current?.scrollIntoView({ block: 'start' });
      return;
    }
    const el = document.getElementById(blockId(content.id, focusBlock));
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    const t = setTimeout(() => setFocusBlock(null), 2200);
    return () => clearTimeout(t);
  }, [content?.id, focusBlock]);

  const q = norm(query.trim());
  const results = useMemo(() => {
    if (q.length < 2) return [];
    const out: { item: ReadingItem; index: number; context: string; text: string }[] = [];
    for (const it of legiveis) {
      let context = '';
      it.content!.blocks.forEach((b, i) => {
        if (b.type === 'heading') context = b.text;
        const text = blockText(b);
        if (norm(text).includes(q)) out.push({ item: it, index: i, context: b.type === 'heading' ? '' : context, text });
      });
    }
    return out;
  }, [legiveis, q]);

  const toc = useMemo(
    () =>
      (content?.blocks || [])
        .map((b, i) => ({ b, i }))
        .filter((x): x is { b: Extract<StandardBlock, { type: 'heading' }>; i: number } => x.b.type === 'heading' && x.b.level <= 3),
    [content]
  );
  const minLevel = toc.reduce((m, x) => Math.min(m, x.b.level), 6);

  const openItem = (id: string, index: number | null = null) => {
    const next = new URLSearchParams(params);
    next.set('doc', id);
    setParams(next, { replace: true });
    setFocusBlock(index);
    if (query) onQueryChange('');
  };

  if (loading) return <div role="status" className="space-y-3"><span className="sr-only">Carregando as trilhas…</span><Skeleton className="h-6 w-48" /><Skeleton className="h-4 w-2/3" /><Skeleton className="h-32 w-full rounded-xl" /></div>;
  if (error)
    return (
      <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
        {error}
      </div>
    );
  if (!item || !content)
    return (
      <section className="flex-1 flex items-center justify-center py-24">
        <div className="max-w-md text-center space-y-3">
          <div className="w-12 h-12 mx-auto rounded-xl bg-omni-mist border border-omni-line text-omni-muted flex items-center justify-center">
            <BookOpen className="w-5 h-5" />
          </div>
          <h2 className="text-lg font-heading font-bold text-omni-ink">Nenhum documento para ler ainda</h2>
          <p className="text-sm text-omni-ink-secondary leading-relaxed">
            As trilhas mostram os documentos com conteúdo importado do Confluence. A importação é feita em Conhecimento › Documentos.
          </p>
          <button
            type="button"
            onClick={onOpenDocuments}
            className="h-9 px-4 rounded-lg bg-omni-rubi text-white text-xs font-semibold hover:bg-omni-bordo cursor-pointer"
          >
            Ir para Documentos
          </button>
        </div>
      </section>
    );

  const dl = item.doc ? docDeadline(item.doc) : null;
  const revisado = item.doc
    ? `Revisado ${formatShortDate(item.doc.ultima_revisao)}${item.doc.revisado_por ? ` por ${item.doc.revisado_por}` : ''}`
    : content.meta['Data da Revisão'] ? `Revisão: ${content.meta['Data da Revisão']}` : '';
  const link = item.doc?.link || content.url;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[240px_minmax(0,1fr)] xl:grid-cols-[240px_minmax(0,1fr)_200px] gap-8 pb-16">
      {/* Trilhas */}
      <nav aria-label="Trilhas" className="lg:sticky lg:top-4 self-start space-y-4">
        {cameFromDocs && (
          <button type="button" onClick={onOpenDocuments}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-omni-bordo hover:underline cursor-pointer px-1">
            <ArrowLeft className="w-3.5 h-3.5" />Voltar para Documentos
          </button>
        )}
        <div className="bg-white border border-omni-line rounded-2xl p-2.5 space-y-3">
          {trilhas.map((t) => (
            <div key={t.nome}>
              <p className="text-[11px] font-semibold text-omni-muted px-2 pt-1 pb-1">{t.nome}</p>
              <ul className="space-y-0.5">
                {t.itens.map((it, i) => {
                  const active = it.id === item.id && !q;
                  if (!it.content) {
                    return (
                      <li key={it.id} title="Ainda sem conteúdo importado"
                        className="flex items-center gap-2 px-2 py-1.5 rounded-lg text-[13px] text-omni-muted/70 cursor-default">
                        <Circle className="w-3.5 h-3.5 shrink-0 opacity-50" /><span className="flex-1 truncate">{i + 1}. {it.titulo}</span>
                        <span className="text-[10px] font-semibold bg-omni-mist rounded px-1.5 py-0.5 shrink-0">sem conteúdo</span>
                      </li>
                    );
                  }
                  return (
                    <li key={it.id}>
                      <button type="button" onClick={() => openItem(it.id)} title={it.titulo} aria-current={active ? 'page' : undefined}
                        className={`w-full flex items-center gap-2 text-left px-2 py-1.5 rounded-lg text-[13px] leading-snug transition-colors cursor-pointer ${
                          active ? 'bg-[#FBE9EC] text-[#A3122E] font-semibold' : 'text-omni-ink-secondary hover:text-omni-ink hover:bg-omni-mist'
                        }`}>
                        {active ? <CircleDot className="w-3.5 h-3.5 shrink-0" /> : <Circle className="w-3.5 h-3.5 shrink-0 opacity-60" />}
                        <span className="flex-1 truncate">{i + 1}. {shortDocTitle(it.titulo)}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      </nav>

      {q.length >= 2 ? (
        /* Resultados da busca */
        <section className="min-w-0 space-y-4" aria-live="polite">
          <div>
            <h2 className="text-xl font-heading font-bold text-omni-ink">Resultados para "{query.trim()}"</h2>
            <p className="text-sm text-omni-muted mt-1">
              {results.length === 0
                ? 'Nada encontrado nos documentos das trilhas. Tente outro termo, como o nome de um parâmetro ou evento.'
                : `${fmt(results.length)} ${results.length === 1 ? 'trecho' : 'trechos'} em ${fmt(new Set(results.map((r) => r.item.id)).size)} ${
                    new Set(results.map((r) => r.item.id)).size === 1 ? 'documento' : 'documentos'
                  }`}
            </p>
          </div>
          <div className="space-y-2">
            {results.slice(0, 200).map((r) => {
              const ex = excerpt(r.text, q);
              return (
                <button
                  key={`${r.item.id}-${r.index}`}
                  type="button"
                  onClick={() => openItem(r.item.id, r.index)}
                  className="panel w-full text-left p-4 hover:border-omni-bordo/30 transition-colors cursor-pointer block"
                >
                  <p className="text-xs text-omni-muted truncate">
                    {[shortDocTitle(r.item.titulo), r.context].filter(Boolean).join(' > ')}
                  </p>
                  <p className="text-sm text-omni-ink-secondary mt-1 leading-relaxed">
                    {ex.before}
                    <mark className="bg-red-100 text-omni-bordo rounded px-0.5">{ex.hit}</mark>
                    {ex.after}
                  </p>
                </button>
              );
            })}
          </div>
        </section>
      ) : (
        /* Documento */
        <article ref={articleRef} className="min-w-0 max-w-[880px] scroll-mt-6">
          <header className="pb-6 mb-6 border-b border-omni-line">
            {trilha && <p className="text-xs text-omni-muted mb-1.5">Trilha {trilha.nome} · {pos + 1} de {naTrilha.length}</p>}
            <h1 className="text-2xl font-heading font-bold text-omni-ink leading-tight">{shortDocTitle(item.titulo)}</h1>
            <div className="flex flex-wrap items-center gap-2 mt-3 text-xs">
              {revisado && <span className="px-2 py-0.5 rounded-full bg-omni-mist text-omni-ink-secondary font-medium">{revisado}</span>}
              {dl && (
                <span style={{ background: DOC_STATUS[dl.key].bg, color: DOC_STATUS[dl.key].fg }} className="px-2 py-0.5 rounded-full font-semibold">
                  {DOC_STATUS[dl.key].label}
                </span>
              )}
              {link && (
                <a href={link} target="_blank" rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-omni-mist font-medium text-omni-ink-secondary hover:text-omni-bordo">
                  Abrir no Confluence <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          </header>

          <div className="space-y-4">
            {content.blocks.map((b, i) => {
              const focused = focusBlock === i;
              const wrap = (child: React.ReactNode, extra = '') => (
                <div
                  key={i}
                  id={blockId(content.id, i)}
                  className={`scroll-mt-6 rounded-xl transition-shadow duration-500 ${focused ? 'ring-2 ring-omni-bordo/40 ring-offset-4' : ''} ${extra}`}
                >
                  {child}
                </div>
              );
              switch (b.type) {
                case 'heading': {
                  const size = b.level <= minLevel ? 'text-lg' : b.level === minLevel + 1 ? 'text-base' : 'text-sm';
                  return wrap(
                    <h2 className={`${size} font-heading font-bold text-omni-ink`}>{b.text}</h2>,
                    b.level <= minLevel ? 'pt-6' : 'pt-3'
                  );
                }
                case 'paragraph':
                  return wrap(<p className="text-sm text-omni-ink-secondary leading-relaxed whitespace-pre-line max-w-[72ch]">{b.text}</p>);
                case 'list':
                  return wrap(
                    <ul className="list-disc pl-5 space-y-1 text-sm text-omni-ink-secondary leading-relaxed max-w-[72ch]">
                      {b.items.map((it, k) => (
                        <li key={k} className="whitespace-pre-line">
                          {it}
                        </li>
                      ))}
                    </ul>
                  );
                case 'code':
                  return wrap(<CodeBlock block={b} />);
                case 'table':
                  return wrap(<TableBlock block={b} usage={usage} onDrillDown={onDrillDown} />);
              }
            })}
          </div>

          {(anterior || proximo) && (
            <nav aria-label="Navegar na trilha" className="flex flex-wrap justify-between gap-3 mt-10 pt-6 border-t border-omni-line">
              {anterior ? (
                <button type="button" onClick={() => openItem(anterior.id)}
                  className="h-10 px-4 rounded-lg border border-omni-line bg-white text-sm font-semibold text-omni-ink hover:bg-omni-mist inline-flex items-center gap-2 cursor-pointer max-w-[48%]">
                  <ArrowLeft className="w-4 h-4 shrink-0" /><span className="truncate">{shortDocTitle(anterior.titulo)}</span>
                </button>
              ) : <span />}
              {proximo && (
                <button type="button" onClick={() => openItem(proximo.id)}
                  className="h-10 px-4 rounded-lg bg-omni-rubi text-white text-sm font-semibold hover:bg-omni-bordo inline-flex items-center gap-2 cursor-pointer max-w-[48%]">
                  <span className="truncate">{shortDocTitle(proximo.titulo)}</span><ArrowRight className="w-4 h-4 shrink-0" />
                </button>
              )}
            </nav>
          )}
        </article>
      )}

      {/* Nesta página */}
      {!q && toc.length > 1 && (
        <aside aria-label="Nesta página" className="hidden xl:block xl:sticky xl:top-4 self-start">
          <p className="text-xs font-medium text-omni-muted mb-2">Nesta página</p>
          <ul className="space-y-1 border-l border-omni-line">
            {toc.map(({ b, i }) => (
              <li key={i}>
                <button
                  type="button"
                  onClick={() => document.getElementById(blockId(content.id, i))?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                  style={{ paddingLeft: `${12 + (b.level - minLevel) * 10}px` }}
                  className="w-full text-left py-1 pr-2 text-xs leading-snug text-omni-ink-secondary hover:text-omni-bordo -ml-px border-l border-transparent hover:border-omni-bordo cursor-pointer"
                >
                  {b.text}
                </button>
              </li>
            ))}
          </ul>
        </aside>
      )}
    </div>
  );
};
