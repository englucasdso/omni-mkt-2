import React, { useEffect, useMemo, useState } from 'react';
import { Search, Info } from 'lucide-react';
import { Artifact } from '../types';
import { StandardDoc } from '../domain/padroes/types';
import { buildParameterCatalog, mapsByParameter } from '../domain/padroes/standardsCatalog';
import { Skeleton } from './Skeleton';
import { fetchStandards, peekStandards, describeError } from '../services/api';
import { shortDocTitle } from '../domain/padroes/sanitize';
import { tituloDe, useOrdenacao } from './TabelaOrdenavel';

interface Props {
  artifacts: Artifact[];
  onDrillDown: (label: string, ids: string[], target: 'cards' | 'inventario') => void;
  /** Abre Governança › Documentos (onde os padrões são importados) */
  onOpenDocuments: () => void;
}

const fmt = (n: number) => n.toLocaleString('pt-BR');
const norm = (s: string) =>
  String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

const Panel: React.FC<{ title: string; right?: React.ReactNode; children: React.ReactNode }> = ({ title, right, children }) => (
  <section className="panel min-w-0 p-6 space-y-4">
    <div className="flex items-center justify-between gap-3">
      <h3 className="text-base font-heading font-bold text-omni-ink">{title}</h3>
      {right}
    </div>
    {children}
  </section>
);

export const StandardsBaseView: React.FC<Props> = ({ artifacts, onDrillDown, onOpenDocuments }) => {
  const [docs, setDocs] = useState<StandardDoc[]>(() => peekStandards() || []);
  const [loading, setLoading] = useState(() => !peekStandards());
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [docFilter, setDocFilter] = useState<string>('');

  useEffect(() => {
    fetchStandards()
      .then((d) => setDocs(d))
      .catch((e) => setError(describeError(e)))
      .finally(() => setLoading(false));
  }, []);

  const catalog = useMemo(() => buildParameterCatalog(docs), [docs]);
  const usage = useMemo(() => mapsByParameter(artifacts), [artifacts]);
  const coverage = useMemo(() => {
    const names = Array.from(usage.keys());
    const documented = new Set(catalog.map((p) => p.name));
    return { inMaps: names.length, documented: names.filter((n) => documented.has(n)).length };
  }, [usage, catalog]);

  const filtered = useMemo(() => {
    const q = norm(query.trim());
    return catalog.filter(
      (p) =>
        (!docFilter || p.sources.some((s) => s.docId === docFilter)) &&
        (!q || [p.name, ...p.descriptions, ...p.types, ...p.examples].some((v) => norm(v).includes(q)))
    );
  }, [catalog, query, docFilter]);
  // Ordenar clicando no título da coluna
  const ordem = useOrdenacao(filtered, {
    parametro: (p) => p.name, escopo: (p) => p.types.join(', '), descricao: (p) => p.descriptions[0], exemplos: (p) => p.examples[0],
    documentos: (p) => new Set(p.sources.map((x) => x.docId)).size, uso: (p) => (usage.get(p.name) || []).length,
  });
  const titulo = tituloDe(ordem);

  const hasDocs = docs.length > 0;

  const goDocs = (
    <button type="button" onClick={onOpenDocuments} className="font-semibold text-omni-bordo hover:underline cursor-pointer">
      Governança › Documentos
    </button>
  );

  return (
    <div className="space-y-6 pb-16">
      {/* Cabeçalho */}
      <div className="max-w-2xl">
        <h2 className="text-xl font-heading font-bold text-omni-ink">Padrões</h2>
        <p className="text-sm text-omni-ink-secondary mt-1 leading-relaxed">
          Regras de parâmetros tiradas {hasDocs ? `de ${fmt(docs.length)} ${docs.length === 1 ? 'documento importado' : 'documentos importados'}` : 'dos documentos importados'} do Confluence.
        </p>
      </div>

      <div role="note" className="flex items-center gap-2.5 rounded-xl border border-[#F6D3D9] bg-[#FFF6F7] px-4 py-2.5 text-sm text-omni-ink-secondary">
        <Info className="w-4 h-4 text-omni-bordo shrink-0" />
        <p>Para subir ou atualizar um padrão, use {goDocs}. Para ler os documentos, use Conhecimento › Trilhas.</p>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">{error}</div>
      )}

      {loading ? (
        <div role="status" className="space-y-3"><span className="sr-only">Carregando padrões…</span><Skeleton className="h-4 w-1/3" /><Skeleton className="h-24 w-full rounded-xl" /><Skeleton className="h-24 w-full rounded-xl" /></div>
      ) : !hasDocs ? (
        <Panel title="Nenhum padrão importado ainda">
          <p className="text-sm text-omni-ink-secondary">Importe as páginas de padrões do Confluence em {goDocs}. As tabelas de parâmetros aparecem aqui sozinhas.</p>
        </Panel>
      ) : (
        <>
          {/* Catálogo de parâmetros */}
          <Panel
            title="Parâmetros cadastrados"
            right={
              <div className="flex items-center gap-2">
                {docs.length > 1 && (
                  <select
                    value={docFilter}
                    onChange={(e) => setDocFilter(e.target.value)}
                    className="h-8 max-w-[220px] rounded-lg border border-omni-line bg-white text-xs px-2.5 text-omni-ink truncate"
                    aria-label="Documento"
                  >
                    <option value="">Todos os documentos</option>
                    {docs.map((d) => (
                      <option key={d.id} value={d.id}>
                        {shortDocTitle(d.title)}
                      </option>
                    ))}
                  </select>
                )}
                <div className="relative w-[240px]">
                  <Search className="w-3.5 h-3.5 text-omni-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Buscar parâmetro, descrição ou exemplo..."
                    className="w-full pl-8 pr-2 h-8 bg-white border border-omni-line rounded-lg text-xs text-omni-ink placeholder:text-omni-muted focus:outline-none focus:ring-2 focus:ring-omni-rubi/20 focus:border-omni-rubi"
                  />
                </div>
              </div>
            }
          >
            <p className="text-xs text-omni-muted -mt-2">
              {fmt(catalog.length)} parâmetros. Os que têm o mesmo nome exato aparecem uma vez só; maiúsculas e minúsculas contam como nomes diferentes.{' '}
              {fmt(coverage.documented)} de {fmt(coverage.inMaps)} nomes de parâmetro usados nos mapas estão cadastrados.
            </p>
            {filtered.length === 0 ? (
              <p className="text-sm text-omni-muted py-6 text-center">
                {catalog.length === 0
                  ? 'Nenhuma tabela de parâmetros encontrada nos documentos importados. As tabelas precisam ter a primeira coluna "Parameters" (ou "Parâmetro").'
                  : 'Nenhum parâmetro com esse filtro.'}
              </p>
            ) : (
              <div className="overflow-x-auto -mx-2">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-omni-muted border-b border-omni-line">
                      {titulo('parametro', 'Parâmetro', { className: 'font-medium py-2 px-2' })}
                      {titulo('escopo', 'Escopo', { className: 'font-medium py-2 px-2' })}
                      {titulo('descricao', 'Descrição', { className: 'font-medium py-2 px-2' })}
                      {titulo('exemplos', 'Exemplos', { className: 'font-medium py-2 px-2' })}
                      {titulo('documentos', 'Documentos', { className: 'font-medium py-2 px-2' })}
                      {titulo('uso', 'Usado em', { className: 'font-medium py-2 px-2 text-right whitespace-nowrap', direita: true })}
                    </tr>
                  </thead>
                  <tbody>
                    {ordem.ordenada.map((p) => {
                      const ids = usage.get(p.name) || [];
                      const docsTip = p.sources.map((x) => `${shortDocTitle(x.docTitle)}${x.section ? ` > ${x.section}` : ''}`).join('\n');
                      const docCount = new Set(p.sources.map((x) => x.docId)).size;
                      return (
                        <tr key={p.name} className="border-b border-omni-line-subtle align-top">
                          <td className="py-2.5 px-2 font-mono font-semibold text-omni-ink whitespace-nowrap">{p.name}</td>
                          <td className="py-2.5 px-2 text-omni-ink-secondary whitespace-nowrap">{p.types.join(', ')}</td>
                          <td className="py-2.5 px-2 text-omni-ink-secondary min-w-[220px] max-w-[360px]">
                            <span className="whitespace-pre-line">{p.descriptions[0] || ''}</span>
                            {p.descriptions.length > 1 && (
                              <span className="block text-[11px] text-omni-muted mt-1" title={p.descriptions.slice(1).join('\n\n')}>
                                +{p.descriptions.length - 1} {p.descriptions.length === 2 ? 'descrição diferente' : 'descrições diferentes'}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-2">
                            <div className="flex flex-wrap gap-1 max-w-[260px]">
                              {p.examples.slice(0, 4).map((ex) => (
                                <code key={ex} className="px-1.5 py-0.5 rounded bg-omni-mist text-[11px] text-omni-ink-secondary">
                                  {ex}
                                </code>
                              ))}
                              {p.examples.length > 4 && (
                                <span className="text-[11px] text-omni-muted" title={p.examples.slice(4).join('\n')}>
                                  +{p.examples.length - 4}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-2.5 px-2 text-omni-muted max-w-[200px]">
                            <span className="block truncate" title={docsTip}>
                              {docCount === 1 ? shortDocTitle(p.sources[0].docTitle) : `${fmt(docCount)} documentos`}
                            </span>
                          </td>
                          <td className="py-2.5 px-2 text-right whitespace-nowrap">
                            {ids.length > 0 ? (
                              <button
                                type="button"
                                onClick={() => onDrillDown(`Mapas com o parâmetro ${p.name}`, ids, 'cards')}
                                className="font-semibold text-omni-ink hover:text-omni-bordo cursor-pointer tabular-nums"
                                title="Abrir esses mapas em Cards"
                              >
                                {fmt(ids.length)} {ids.length === 1 ? 'mapa' : 'mapas'}
                              </button>
                            ) : (
                              <span className="text-omni-muted">nenhum mapa</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </>
      )}
    </div>
  );
};
