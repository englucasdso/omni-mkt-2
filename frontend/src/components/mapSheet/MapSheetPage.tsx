import React, { useEffect, useMemo, useState } from 'react';
import { useParams, useSearchParams, Link } from 'react-router-dom';
import { ArrowLeft, Copy, Check, ExternalLink, FileJson, FileText, ImageOff, Loader2, Printer } from 'lucide-react';
import { Artifact, ScreenItem, SnippetItem } from '../../types';
import { fetchInventory } from '../../services/api';
import { getActiveWorkspaceId, setActiveWorkspaceId, FALLBACK_WORKSPACES } from '../../services/workspace';
import { getMapStatusMetrics, getStatusStyle } from '../../domain/status';
import { resolveMeasurementClass, getMeasurementLabel } from '../../domain/measurement/measurementResolver';
import {
  buildMapContract, mapHeader, snippetObject, toYaml, downloadText, fileSlug, screenImageUrl, localPrintUrl,
} from '../../domain/export/mapContract';
import { formatUltimaSincronizacao } from '../../utils/helpers';

/**
 * Visão do mapa para leitura e exportação: página própria (/mapa/:id), com link
 * para compartilhar, Exportar JSON / YAML e PDF (pela impressão do navegador).
 */

type CodeTab = 'codigo' | 'json' | 'yaml';

const OS_LABEL: Record<string, string> = { android: 'Android', ios: 'iOS' };

/* ---------- Peças ---------- */
const StatusPill: React.FC<{ status?: string | null }> = ({ status }) => {
  const s = getStatusStyle(status);
  return (
    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-semibold border ${s.bg} ${s.text} ${s.border}`}>
      <span className="w-1.5 h-1.5 rounded-full" style={{ background: s.hex }} />{s.label}
    </span>
  );
};

/** Android e iOS lado a lado, cada um num bloco próprio com o seu status. */
const OsBlocks: React.FC<{ screen: ScreenItem }> = ({ screen }) => {
  if (!screen.status_by_os) return <StatusPill status={screen.status} />;
  return (
    <div className="flex gap-2 flex-wrap">
      {(['android', 'ios'] as const).filter((k) => screen.status_by_os?.[k]).map((k) => {
        const s = getStatusStyle(screen.status_by_os?.[k]);
        return (
          <div key={k} className={`flex flex-col rounded-lg border px-3 py-1.5 min-w-[104px] ${s.bg} ${s.border}`}>
            <span className="text-[10px] font-semibold uppercase tracking-wide text-omni-muted">{OS_LABEL[k]}</span>
            <span className={`text-xs font-bold ${s.text}`}>{s.label}</span>
          </div>
        );
      })}
    </div>
  );
};

/** Print da tela: vem do OMNI (baixado na sincronização); clicar abre o original no Confluence. */
const ScreenPrint: React.FC<{ imageName?: string; index: number }> = ({ imageName, index }) => {
  const [failed, setFailed] = useState(false);
  const local = localPrintUrl(imageName);
  const original = screenImageUrl(imageName);
  if (!local && !original) {
    return (
      <div className="w-full h-full min-h-[200px] flex flex-col items-center justify-center gap-2 text-omni-muted text-xs">
        <ImageOff className="w-6 h-6 opacity-50" aria-hidden="true" />Sem print nesta tela
      </div>
    );
  }
  if (failed || !local) {
    return (
      <div className="w-full h-full min-h-[200px] flex flex-col items-center justify-center gap-2 text-center px-4 text-xs text-omni-muted">
        <ImageOff className="w-6 h-6 opacity-50" aria-hidden="true" />
        O print ainda não foi baixado para o OMNI. Ele chega na próxima atualização do Confluence.
        {original && <a href={original} target="_blank" rel="noreferrer" className="font-semibold text-omni-bordo hover:underline">Ver print no Confluence</a>}
      </div>
    );
  }
  const img = (
    <img src={local} alt={`Tela ${index}`} loading="lazy" onError={() => setFailed(true)}
      className="max-h-[420px] w-auto mx-auto rounded-lg shadow-sm print:max-h-[300px]" />
  );
  return original
    ? <a href={original} target="_blank" rel="noreferrer" title="Abrir o original no Confluence">{img}</a>
    : img;
};

const SnippetCode: React.FC<{ snippet: SnippetItem }> = ({ snippet }) => {
  const [tab, setTab] = useState<CodeTab>('codigo');
  const [copied, setCopied] = useState(false);
  const obj = useMemo(() => snippetObject(snippet), [snippet]);
  const text = tab === 'codigo' ? snippet.raw_code : tab === 'json' ? JSON.stringify(obj, null, 2) : toYaml(obj).trimEnd();
  const codeLabel = snippet.code_kind === 'firebase' ? 'Firebase' : snippet.code_kind === 'datalayer' ? 'dataLayer' : 'Código';
  const copy = () => {
    navigator.clipboard?.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }).catch(() => {});
  };
  return (
    <div className="rounded-xl bg-[#16181D] overflow-hidden break-inside-avoid">
      <div className="flex items-center gap-1 px-2 py-1.5 border-b border-white/10 print:hidden">
        {([['codigo', codeLabel], ['json', 'JSON'], ['yaml', 'YAML']] as const).map(([id, label]) => (
          <button key={id} type="button" onClick={() => setTab(id)} aria-pressed={tab === id}
            className={`h-7 px-2.5 rounded-md text-xs font-semibold ${tab === id ? 'bg-white/15 text-white' : 'text-white/60 hover:text-white'}`}>
            {label}
          </button>
        ))}
        <div className="flex-1" />
        {snippet.event_raw && <span className="text-[11px] text-white/50 mr-2">evento: <b className="text-white/80">{snippet.event_raw}</b></span>}
        <button type="button" onClick={copy} className="h-7 px-2.5 rounded-md text-xs font-semibold text-white/70 hover:text-white inline-flex items-center gap-1">
          {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}{copied ? 'Copiado' : 'Copiar'}
        </button>
      </div>
      <pre className="m-0 px-4 py-3 text-[12px] leading-relaxed text-[#E6E8EC] font-mono overflow-x-auto whitespace-pre print:hidden">{text}</pre>
      {/* No PDF vai sempre o código original, como está no Confluence */}
      <pre className="hidden print:block m-0 px-4 py-3 text-[10px] leading-relaxed text-[#E6E8EC] font-mono whitespace-pre-wrap">{snippet.raw_code}</pre>
    </div>
  );
};

/* ---------- Página ---------- */
export const MapSheetPage: React.FC = () => {
  const { id = '' } = useParams();
  const [search] = useSearchParams();
  const [map, setMap] = useState<Artifact | null>(null);
  const [state, setState] = useState<'loading' | 'ok' | 'notfound' | 'error'>('loading');
  const [error, setError] = useState('');
  const [linkCopied, setLinkCopied] = useState(false);

  // O espaço vem do link (?espaco=be); sem ele, o espaço ativo
  const espaco = search.get('espaco');
  useEffect(() => {
    if (espaco && FALLBACK_WORKSPACES.some((w) => w.id === espaco) && espaco !== getActiveWorkspaceId()) {
      setActiveWorkspaceId(espaco);
    }
    fetchInventory()
      .then((d) => {
        const found = d.resultados.find((a: Artifact) => String(a.id) === String(id));
        if (found) { setMap(found); setState('ok'); document.title = `${found.titulo} · OMNI`; } else setState('notfound');
      })
      .catch((e) => { setError(e?.message || 'Erro ao carregar a base.'); setState('error'); });
  }, [id, espaco]);

  if (state === 'loading') {
    return <div className="min-h-screen flex items-center justify-center text-omni-muted gap-2 text-sm"><Loader2 className="w-5 h-5 animate-spin" />Carregando o mapa…</div>;
  }
  if (state !== 'ok' || !map) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 text-center px-6">
        <p className="text-base font-semibold text-omni-ink">{state === 'notfound' ? 'Mapa não encontrado neste espaço.' : 'Não foi possível abrir o mapa.'}</p>
        <p className="text-sm text-omni-muted max-w-md">{state === 'notfound' ? 'Confira se o link é do espaço certo (Salla ou BE) ou se o mapa ainda existe no Confluence.' : error}</p>
        <Link to="/" className="mt-2 text-sm font-semibold text-omni-bordo hover:underline">Voltar ao OMNI</Link>
      </div>
    );
  }

  const metrics = getMapStatusMetrics(map);
  const header = mapHeader(map);
  const screens = map.screens || [];
  const total = Math.max(1, metrics.recognizedScreens);
  const sections: { title: string; firstIndex: number; count: number }[] = [];
  screens.forEach((s, i) => {
    const t = s.section || '';
    const last = sections[sections.length - 1];
    if (!last || last.title !== t) sections.push({ title: t, firstIndex: i, count: 1 });
    else last.count += 1;
  });
  const hasSections = sections.some((s) => s.title);
  const path = map.full_path || (map.ancestor_titles || []).join(' › ');
  const slug = fileSlug(map.titulo);
  const shareUrl = `${window.location.origin}/mapa/${map.id}?espaco=${espaco || getActiveWorkspaceId()}`;

  const exportJson = () => downloadText(JSON.stringify(buildMapContract(map), null, 2), `${slug}.json`, 'application/json');
  const exportYaml = () => downloadText(toYaml(buildMapContract(map)), `${slug}.yaml`, 'application/yaml');
  const copyLink = () => navigator.clipboard?.writeText(shareUrl).then(() => { setLinkCopied(true); setTimeout(() => setLinkCopied(false), 1500); }).catch(() => {});

  const headerCards: [string, React.ReactNode][] = [
    ['Produto', header.produto],
    ['Nº da task', header.task],
    ['Propriedade GA4 / Stream', header.ga4],
    ['GTM', header.gtm],
    ['Firebase', header.firebase],
    ['Domínio', header.dominio],
    ['Figma', header.figma ? <a href={header.figma} target="_blank" rel="noreferrer" className="text-omni-bordo hover:underline">Abrir no Figma</a> : ''],
  ];

  const btn = 'h-9 px-3.5 rounded-lg text-sm font-semibold inline-flex items-center gap-1.5 transition-colors';

  return (
    <div className="omni-sheet min-h-screen bg-omni-mist print:bg-white">
      {/* Barra superior */}
      <header className="bg-white border-b border-omni-line px-4 sm:px-8 py-3 flex flex-wrap items-center gap-3 print:hidden sticky top-0 z-10">
        <Link to="/cards" className="inline-flex items-center gap-1.5 text-sm text-omni-ink-secondary hover:text-omni-ink"><ArrowLeft className="w-4 h-4" />OMNI</Link>
        <div className="flex-1" />
        <button type="button" onClick={copyLink} className={`${btn} border border-omni-line text-omni-ink hover:bg-omni-mist`}>
          {linkCopied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}{linkCopied ? 'Link copiado' : 'Copiar link'}
        </button>
        <button type="button" onClick={exportJson} className={`${btn} border border-omni-line text-omni-ink hover:bg-omni-mist`}><FileJson className="w-4 h-4" />JSON</button>
        <button type="button" onClick={exportYaml} className={`${btn} border border-omni-line text-omni-ink hover:bg-omni-mist`}><FileText className="w-4 h-4" />YAML</button>
        <button type="button" onClick={() => window.print()} className={`${btn} bg-omni-rubi text-white hover:bg-omni-bordo`} title="Abre a impressão: escolha &quot;Salvar como PDF&quot;">
          <Printer className="w-4 h-4" />PDF
        </button>
      </header>

      {/* Capa / resumo */}
      <section className="bg-white border-b border-omni-line px-4 sm:px-8 py-7 print:border-0 print:px-0 print:py-0">
        <div className="max-w-[1280px] mx-auto space-y-5">
          {path && <p className="text-xs text-omni-muted">{path}</p>}
          <div>
            <div className="flex flex-wrap gap-2 mb-2">
              <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-omni-mist text-omni-ink-secondary">{getMeasurementLabel(resolveMeasurementClass(map))}</span>
              {metrics.homologationPercentage !== null && (
                <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-omni-mist text-omni-ink-secondary">{metrics.homologationPercentage}% homologado</span>
              )}
            </div>
            <h1 className="text-2xl sm:text-3xl font-heading font-bold text-omni-ink leading-tight">{map.titulo}</h1>
            <p className="text-xs text-omni-muted mt-1.5">
              Versão {map.versao} · atualizado em {formatUltimaSincronizacao(map.ultima_atualizacao)}
              {map.responsavel && map.responsavel !== '-' ? ` por ${map.responsavel}` : ''} ·{' '}
              <a href={map.link} target="_blank" rel="noreferrer" className="text-omni-bordo hover:underline inline-flex items-center gap-0.5">Abrir no Confluence<ExternalLink className="w-3 h-3" /></a>
            </p>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-px bg-omni-line border border-omni-line rounded-xl overflow-hidden">
            {headerCards.map(([label, value], i) => (
              <div key={label} className={`bg-white px-4 py-2.5 ${i === headerCards.length - 1 ? 'md:col-span-2' : ''}`}>
                <div className="text-[11px] text-omni-muted">{label}</div>
                <div className={`text-sm font-semibold mt-0.5 break-words ${value ? 'text-omni-ink' : 'text-omni-muted font-normal'}`}>{value || 'Não informado'}</div>
              </div>
            ))}
          </div>

          {metrics.hasScreens && (
            <div>
              <div className="flex flex-wrap justify-between gap-2 text-sm mb-2">
                <span className="font-semibold text-omni-ink">{metrics.totalScreens} telas</span>
                <span className="text-omni-muted">
                  <b className="text-emerald-700">{metrics.validated} validadas</b> · <b className="text-rose-700">{metrics.correction} em correção</b> · <b className="text-yellow-700">{metrics.new} novas</b>
                  {metrics.exclude + metrics.discontinue > 0 && <> · {metrics.exclude + metrics.discontinue} excluir/descontinuar</>}
                  {metrics.unrecognized > 0 && <> · {metrics.unrecognized} sem status</>}
                </span>
              </div>
              <div className="flex h-2.5 rounded-full overflow-hidden gap-[2px] bg-omni-mist">
                {[
                  [metrics.validated, '#10b981'], [metrics.correction, '#ef4444'], [metrics.new, '#eab308'],
                  [metrics.exclude, '#94a3b8'], [metrics.discontinue, '#3b82f6'],
                ].filter(([n]) => (n as number) > 0).map(([n, c], i) => (
                  <div key={i} style={{ flex: (n as number) / total, background: c as string }} />
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      <div className="max-w-[1280px] mx-auto px-4 sm:px-8 py-6 flex flex-wrap gap-6 items-start print:px-0 print:block">
        {/* Índice: no PDF vira índice clicável */}
        {hasSections && (
          <nav aria-label="Etapas da jornada" className="flex-[1_1_220px] max-w-[260px] bg-white border border-omni-line rounded-2xl p-4 sticky top-20 max-h-[calc(100vh-6rem)] overflow-y-auto print:static print:max-w-none print:max-h-none print:border-0 print:p-0 print:mb-6">
            <div className="text-sm font-semibold text-omni-ink mb-2">Jornada</div>
            <ol className="space-y-0.5 text-[13px]">
              {sections.map((s) => (
                <li key={s.firstIndex}>
                  <a href={`#etapa-${s.firstIndex}`} className="flex gap-2 px-2 py-1.5 rounded-lg text-omni-ink-secondary hover:bg-omni-mist hover:text-omni-ink">
                    <span className="flex-1">{s.title || 'Sem etapa'}</span><span className="text-omni-muted">{s.count}</span>
                  </a>
                </li>
              ))}
            </ol>
          </nav>
        )}

        <main className="flex-[999_1_640px] min-w-0 space-y-5">
          {screens.length === 0 && (
            <div className="bg-white border border-omni-line rounded-2xl p-10 text-center text-sm text-omni-muted">
              Nenhuma tela reconhecida neste artefato. Confira no Confluence se ele segue a estrutura de mapa.
            </div>
          )}
          {screens.map((s, i) => {
            const startsSection = hasSections && (i === 0 || s.section !== screens[i - 1].section);
            return (
              <React.Fragment key={s.screen_id || i}>
                {startsSection && (
                  <h2 id={`etapa-${i}`} className="text-base font-bold text-omni-bordo pt-2 scroll-mt-20 break-after-avoid">{s.section || 'Sem etapa'}</h2>
                )}
                <article id={`tela-${s.screen_index + 1}`} className="bg-white border border-omni-line rounded-2xl overflow-hidden scroll-mt-20 break-inside-avoid-page print:rounded-none print:border-x-0">
                  <div className="px-5 py-3.5 border-b border-omni-line flex flex-wrap gap-3 items-center">
                    <h3 className="flex-1 min-w-[120px] text-base font-bold text-omni-ink">Tela {s.screen_index + 1}</h3>
                    <OsBlocks screen={s} />
                  </div>
                  <div className="p-5 flex flex-wrap gap-5">
                    <div className="flex-[0_0_260px] max-w-full bg-omni-mist rounded-xl p-3 flex items-start justify-center self-start print:flex-[0_0_200px]">
                      <ScreenPrint imageName={s.image_name} index={s.screen_index + 1} />
                    </div>
                    <div className="flex-[999_1_320px] min-w-0 space-y-4">
                      {(s.snippets || []).map((sn, k) => (
                        <div key={sn.snippet_id || k} className="space-y-2">
                          {(sn.parameters || []).length > 0 && (
                            <div className="overflow-x-auto border border-omni-line rounded-lg">
                              <table className="w-full text-xs border-collapse">
                                <thead><tr className="bg-omni-mist text-left text-omni-muted">
                                  <th className="px-3 py-1.5 font-semibold">Parâmetro</th><th className="px-3 py-1.5 font-semibold">Valor esperado</th>
                                </tr></thead>
                                <tbody>
                                  {sn.parameters.map((p, pi) => (
                                    <tr key={pi} className="border-t border-omni-line-subtle">
                                      <td className="px-3 py-1.5 font-mono text-omni-ink">{p.path || p.name}</td>
                                      <td className="px-3 py-1.5 font-mono text-omni-ink-secondary break-all">{String(p.normalized_value ?? p.raw_value ?? '')}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                          <SnippetCode snippet={sn} />
                        </div>
                      ))}
                      {(s.instruction || s.additional_information || s.evidence || s.evidence_image) && (
                        <div className="grid gap-3 sm:grid-cols-2">
                          {s.instruction && (
                            <div className="bg-omni-mist rounded-xl px-4 py-3">
                              <div className="text-xs font-semibold text-omni-ink mb-1">Instrução</div>
                              <p className="text-xs text-omni-ink-secondary whitespace-pre-line leading-relaxed">{s.instruction}</p>
                            </div>
                          )}
                          {s.additional_information && (
                            <div className="bg-omni-mist rounded-xl px-4 py-3">
                              <div className="text-xs font-semibold text-omni-ink mb-1">Para o dev</div>
                              <p className="text-xs text-omni-ink-secondary whitespace-pre-line leading-relaxed">{s.additional_information}</p>
                            </div>
                          )}
                          {(s.evidence || s.evidence_image) && (
                            <div className="bg-[#FFF6F7] border border-[#F6D3D9] rounded-xl px-4 py-3">
                              <div className="text-xs font-semibold text-[#A3122E] mb-1">Homologação</div>
                              {s.evidence && <p className="text-xs text-omni-ink-secondary whitespace-pre-line leading-relaxed">{s.evidence}</p>}
                              {screenImageUrl(s.evidence_image) && (
                                <a href={screenImageUrl(s.evidence_image)!} target="_blank" rel="noreferrer"
                                  className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-omni-bordo hover:underline">
                                  Ver evidência da homologação<ExternalLink className="w-3 h-3" />
                                </a>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </article>
              </React.Fragment>
            );
          })}
          <p className="text-[11px] text-omni-muted text-center pt-2 hidden print:block">
            Gerado pelo OMNI em {new Date().toLocaleString('pt-BR')} · {shareUrl}
          </p>
        </main>
      </div>
    </div>
  );
};
