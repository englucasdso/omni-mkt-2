import React, { useEffect, useMemo, useState } from 'react';
import { useParams, useSearchParams, Link } from 'react-router-dom';
import { registrarUso } from '../../services/uso';
import { ChevronDown, Copy, Check, Download, ExternalLink, ImageOff, Loader2 } from 'lucide-react';
import { Artifact, ScreenItem, SnippetItem } from '../../types';
import { fetchInventory } from '../../services/api';
import { getActiveWorkspaceId, setActiveWorkspaceId, FALLBACK_WORKSPACES } from '../../services/workspace';
import { getMapStatusMetrics, getStatusStyle } from '../../domain/status';
import { resolveMeasurementClass, getMeasurementLabel } from '../../domain/measurement/measurementResolver';
import {
  buildMapContract, mapHeader, snippetObject, toYaml, downloadText, fileSlug, screenImageUrl, localPrintUrl,
} from '../../domain/export/mapContract';
import { formatUltimaSincronizacao } from '../../utils/helpers';
import { normalizarStatus, rotuloContagemStatus } from '../../utils/statusUtils';
import { StatusCounts } from '../badges/StatusCounts';
import { useNoArDoMapa, type NoArDaTela } from '../../domain/governanca/mapaNoAr';
import { chaveEvento } from '../../domain/governanca/cruzamento';
import { CelulaGa4, CelulaGtm, FaixaNoAr, LinksNoAr, QuadroNoAr, BlocosDaTela } from './NoAr';
import { BotaoLink, classeBotao } from '../ui/Botao';
import { baixarRelatorioPdf } from '../../services/insights';
import { ehEventoDeTela, eventosDaTela, htmlDoMapa, rodapeDoMapa, urlPrintServidor } from './pdfDoMapa';

/**
 * Visão do mapa para leitura e exportação: página própria (/mapa/:id), com link
 * para compartilhar, Exportar JSON / YAML e PDF (capa e uma tela por página, gerado no servidor).
 */

type CodeTab = 'codigo' | 'json' | 'yaml';

const OS_LABEL: Record<string, string> = { android: 'Android', ios: 'iOS' };

/* ---------- Peças ---------- */
const StatusPill: React.FC<{ status?: string | null }> = ({ status }) => {
  const s = getStatusStyle(status);
  return (
    <span className={`inline-flex items-center gap-1.5 pl-2 pr-2.5 py-0.5 rounded-full text-[11.5px] font-medium ${s.bg} ${s.text}`}>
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

/** Evidência da homologação: o texto, as "Informações Evidência" e a imagem, na própria página. */
const EvidenciaDaTela: React.FC<{ tela: ScreenItem }> = ({ tela }) => {
  const [falhou, setFalhou] = useState(false);
  const local = localPrintUrl(tela.evidence_image);
  const original = screenImageUrl(tela.evidence_image);
  return (
    <div className="bg-[#FFF6F7] border border-[#F6D3D9] rounded-xl px-4 py-3 break-inside-avoid">
      <div className="text-xs font-semibold text-[#A3122E] mb-1.5">Evidência da homologação</div>
      <div className="flex flex-wrap gap-4 items-start">
        {(local || original) && (
          <div className="flex-[0_0_auto] max-w-full">
            {local && !falhou ? (
              <a href={original || local} target="_blank" rel="noreferrer" title="Abrir a imagem em tamanho original">
                <img src={local} alt={`Evidência da tela ${tela.screen_index + 1}`} loading="lazy" onError={() => setFalhou(true)}
                  className="max-h-[520px] w-auto rounded-lg border border-[#F6D3D9] bg-white" />
              </a>
            ) : (
              <p className="text-xs text-omni-muted max-w-[260px]">
                A imagem da evidência ainda não foi baixada para o OMNI. Ela chega na próxima atualização do Confluence.
                {original && <> <a href={original} target="_blank" rel="noreferrer" className="font-semibold text-omni-bordo hover:underline">Ver no Confluence</a></>}
              </p>
            )}
          </div>
        )}
        {(tela.evidence || tela.evidence_info) && (
          <div className="flex-[1_1_220px] min-w-0 space-y-2">
            {tela.evidence && <p className="text-xs text-omni-ink-secondary whitespace-pre-line leading-relaxed">{tela.evidence}</p>}
            {tela.evidence_info && (
              <div>
                <div className="text-[11px] font-semibold text-omni-ink">Informações da evidência</div>
                <p className="text-xs text-omni-ink-secondary whitespace-pre-line leading-relaxed">{tela.evidence_info}</p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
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

/* ---------- Índice da jornada: telas por evento ---------- */
const isScreenEvent = ehEventoDeTela;

interface EtapaIndice {
  title: string;
  firstIndex: number;
  count: number;
  /** Telas da etapa por status oficial (VALIDADO, CORREÇÃO, NOVO...) */
  status: Record<string, number>;
  grupos: { evento: string; telas: { n: number; rotulo: string; status?: string | null }[] }[];
}

/** Etapas na ordem do mapa; dentro de cada uma, as telas separadas por evento (Screen_Data, Event_Data...). */
function montarIndice(screens: ScreenItem[]): EtapaIndice[] {
  const etapas: EtapaIndice[] = [];
  screens.forEach((s, i) => {
    const t = s.section || '';
    let etapa = etapas[etapas.length - 1];
    if (!etapa || etapa.title !== t) { etapa = { title: t, firstIndex: i, count: 0, status: {}, grupos: [] }; etapas.push(etapa); }
    etapa.count += 1;
    const st = normalizarStatus(s.status) || 'SEM STATUS';
    etapa.status[st] = (etapa.status[st] || 0) + 1;
    for (const { evento, rotulo } of eventosDaTela(s)) {
      let g = etapa.grupos.find((x) => x.evento === evento);
      if (!g) { g = { evento, telas: [] }; etapa.grupos.push(g); }
      g.telas.push({ n: s.screen_index + 1, rotulo, status: s.status });
    }
  });
  const rank = (ev: string) => (ev === 'Sem evento' ? 3 : isScreenEvent(ev) ? 0 : /event_?data/i.test(ev) ? 1 : 2);
  etapas.forEach((e) => e.grupos.sort((a, b) => rank(a.evento) - rank(b.evento) || a.evento.localeCompare(b.evento)));
  return etapas;
}

const STATUS_ORDEM = ['VALIDADO', 'CORREÇÃO', 'NOVO', 'EXCLUIR', 'DESCONTINUAR', 'SEM STATUS'];

/** Barra de status da etapa (mesmas cores da barra do topo), com a contagem escrita por extenso. */
const BarraEtapa: React.FC<{ status: Record<string, number>; total: number }> = ({ status, total }) => {
  const partes = STATUS_ORDEM.filter((k) => status[k]).map((k) => ({ k, n: status[k], cor: k === 'SEM STATUS' ? '#CBD5E1' : getStatusStyle(k).hex }));
  return (
    <div className="flex items-center gap-2 shrink-0">
      <div className="flex h-2 w-28 rounded-full overflow-hidden gap-[2px] bg-omni-mist">
        {partes.map((p) => <div key={p.k} style={{ flex: p.n / Math.max(1, total), background: p.cor }} />)}
      </div>
      <StatusCounts status={status} />
    </div>
  );
};

const nomeEtapa = (e: EtapaIndice, unica: boolean) => e.title || (unica ? 'Todas as telas' : 'Sem etapa');

/** Na tela: tudo recolhido; clicar na etapa mostra os eventos, clicar no evento mostra as telas. Só clicar na tela leva até ela. */
const IndiceJornada: React.FC<{ etapas: EtapaIndice[]; noAr?: Map<number, NoArDaTela> | null }> = ({ etapas, noAr }) => {
  const [abertos, setAbertos] = useState<Record<string, boolean>>({});
  const toggle = (k: string) => setAbertos((cur) => ({ ...cur, [k]: !cur[k] }));
  const unica = etapas.length === 1;
  return (
    <>
      <ol className="space-y-0.5 text-[13px] print:hidden">
        {etapas.map((e) => {
          const ek = `e${e.firstIndex}`;
          const etapaAberta = !!abertos[ek];
          return (
            <li key={e.firstIndex}>
              <button type="button" aria-expanded={etapaAberta}
                onClick={() => toggle(ek)}
                className={`w-full flex gap-2 px-2 py-1.5 rounded-lg text-left font-semibold hover:bg-omni-mist cursor-pointer ${etapaAberta ? 'text-omni-bordo' : 'text-omni-ink'}`}>
                <span className="flex-1">{nomeEtapa(e, unica)}</span><span className="text-omni-muted font-normal">{e.count}</span>
              </button>
              <StatusCounts status={e.status} className="px-2 pb-1.5 -mt-0.5" />
              {etapaAberta && (
                <ul className="ml-2 mb-1 space-y-0.5">
                  {e.grupos.map((g) => {
                    const key = `${e.firstIndex}:${g.evento}`;
                    const open = !!abertos[key];
                    return (
                      <li key={key}>
                        <button type="button" onClick={() => toggle(key)} aria-expanded={open}
                          className={`w-full flex items-center gap-1.5 px-2 py-1 rounded-md text-left text-[12px] hover:bg-omni-mist hover:text-omni-ink cursor-pointer ${open ? 'text-omni-ink font-semibold' : 'text-omni-ink-secondary'}`}>
                          <span className="flex-1 font-mono truncate">{g.evento}</span>
                          <span className="text-omni-muted">{g.telas.length}</span>
                        </button>
                        {open && (
                          <ul className="ml-3 mb-1 space-y-0.5">
                            {g.telas.map((t) => (
                              <li key={t.n}>
                                <a href={`#tela-${t.n}`} title={t.rotulo || undefined}
                                  className="flex items-center gap-1.5 px-1.5 py-0.5 rounded text-[12px] text-omni-ink-secondary hover:text-omni-bordo hover:bg-omni-mist">
                                  <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: getStatusStyle(t.status).hex }}
                                    title={getStatusStyle(t.status).label} aria-label={getStatusStyle(t.status).label} />
                                  <span className="shrink-0 font-semibold">Tela {t.n}</span>
                                  {t.rotulo && <span className="truncate text-omni-muted">{t.rotulo}</span>}
                                  {noAr?.get(t.n - 1) && (
                                    <span className={`ml-auto shrink-0 w-1.5 h-1.5 rounded-full ring-2 ${noAr.get(t.n - 1)!.chega ? 'bg-emerald-500 ring-emerald-100' : 'bg-slate-300 ring-slate-100'}`}
                                      title={noAr.get(t.n - 1)!.chega ? 'Chega no GA4' : 'Sem disparo no GA4 em 30 dias'} />
                                  )}
                                </a>
                              </li>
                            ))}
                          </ul>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </li>
          );
        })}
      </ol>

      {/* No PDF: só as etapas, cada uma com a barra de status (clicável para a etapa) */}
      <ol className="hidden print:block space-y-1.5 text-[12px]">
        {etapas.map((e) => (
          <li key={e.firstIndex} className="break-inside-avoid">
            <a href={`#etapa-${e.firstIndex}`} className="flex items-center gap-4 text-omni-ink">
              <span className="flex-1 font-semibold">{nomeEtapa(e, unica)}</span>
              <BarraEtapa status={e.status} total={e.count} />
            </a>
          </li>
        ))}
      </ol>
    </>
  );
};

/* ---------- Página ---------- */
export const MapSheetPage: React.FC = () => {
  const { id = '' } = useParams();
  const [search] = useSearchParams();
  const [map, setMap] = useState<Artifact | null>(null);
  const [todos, setTodos] = useState<Artifact[]>([]);
  const [state, setState] = useState<'loading' | 'ok' | 'notfound' | 'error'>('loading');
  const [error, setError] = useState('');
  const [linkCopied, setLinkCopied] = useState(false);

  const noAr = useNoArDoMapa(map, todos);
  const carregandoNoAr = noAr.estado === 'carregando';
  const semDimensao = (tela: number, caminho: string) => {
    const lista = noAr.porTela.get(tela)?.semDimensao;
    if (!lista?.length) return false;
    const k = chaveEvento(String(caminho).split('.').pop() || '');
    return lista.some((n) => chaveEvento(n) === k);
  };

  // O espaço vem do link (?espaco=be); sem ele, o espaço ativo
  const espaco = search.get('espaco');
  useEffect(() => {
    if (espaco && FALLBACK_WORKSPACES.some((w) => w.id === espaco) && espaco !== getActiveWorkspaceId()) {
      setActiveWorkspaceId(espaco);
    }
    fetchInventory()
      .then((d) => {
        const found = d.resultados.find((a: Artifact) => String(a.id) === String(id));
        setTodos(d.resultados || []);
        if (found) {
          setMap(found); setState('ok'); document.title = `${found.titulo} · OMNI`;
          // PR 82: uso do OMNI
          const tela = window.location.hash.match(/tela-(\d+)/)?.[1];
          registrarUso('mapa', found.titulo, [found.produto, tela ? `Tela ${tela}` : ''].filter(Boolean).join(' · '));
        } else setState('notfound');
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
        <Link to="/" className={classeBotao('secundario', 'mt-2')}>Voltar ao OMNI</Link>
      </div>
    );
  }

  const metrics = getMapStatusMetrics(map);
  const header = mapHeader(map);
  const screens = map.screens || [];
  const total = Math.max(1, metrics.recognizedScreens);
  const sections = montarIndice(screens);
  const hasSections = sections.some((s) => s.title);
  const showIndex = screens.length > 0;
  const slug = fileSlug(map.titulo);
  const shareUrl = `${window.location.origin}/mapa/${map.id}?espaco=${espaco || getActiveWorkspaceId()}`;

  const exportJson = () => downloadText(JSON.stringify(buildMapContract(map), null, 2), `${slug}.json`, 'application/json');
  const exportYaml = () => downloadText(toYaml(buildMapContract(map)), `${slug}.yaml`, 'application/yaml');
  const exportPdf = async () => {
    const opcoes = { geradoEm: new Date(), linkDoMapa: shareUrl };
    const html = htmlDoMapa(map, { ...opcoes, urlDoPrint: urlPrintServidor });
    // Se o servidor não conseguir, a impressão do navegador usa os prints pelo próprio OMNI
    const htmlImpressao = htmlDoMapa(map, { ...opcoes, urlDoPrint: (c) => { const u = localPrintUrl(c); return u ? `${window.location.origin}${u}` : null; } });
    return baixarRelatorioPdf(html, slug, { rodape: rodapeDoMapa(map), htmlImpressao });
  };
  const copyLink = () => navigator.clipboard?.writeText(shareUrl).then(() => { setLinkCopied(true); setTimeout(() => setLinkCopied(false), 1500); }).catch(() => {});

  const headerCards: [string, React.ReactNode][] = [
    ['Produto', header.produto],
    ['Nº da task', header.task],
    ['Propriedade GA4 / Stream', header.ga4 ? <CelulaGa4 bruto={header.ga4} fontes={noAr.fontes} carregando={carregandoNoAr} /> : ''],
    ['GTM', header.gtm ? <CelulaGtm bruto={header.gtm} fontes={noAr.fontes} versao={noAr.versao} carregando={carregandoNoAr} /> : ''],
    ['Firebase', header.firebase],
    ['Domínio', header.dominio],
    ['Figma', header.figma ? <a href={header.figma} target="_blank" rel="noreferrer" className={classeBotao('discreto', '!h-8')}><ExternalLink className="w-3.5 h-3.5" />Abrir no Figma</a> : ''],
  ];

  const btn = 'h-9 px-3.5 rounded-[10px] text-[13px] font-semibold inline-flex items-center gap-1.5 transition-colors';

  return (
    <div className="omni-sheet min-h-screen bg-omni-mist print:bg-white">
      {/* Barra superior */}
      <header className="bg-white border-b border-omni-line px-4 sm:px-8 py-3 flex flex-wrap items-center gap-3 print:hidden sticky top-0 z-10">
        <div className="flex-1" />
        {map.link && <BotaoLink href={map.link} target="_blank" rel="noreferrer" icone={ExternalLink}>Abrir no Confluence</BotaoLink>}
        <button type="button" onClick={copyLink} className={classeBotao('secundario')}>
          {linkCopied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}{linkCopied ? 'Link copiado' : 'Copiar link'}
        </button>
        <MenuExportar btn={btn} onPdf={exportPdf} onJson={exportJson} onYaml={exportYaml} />
      </header>

      {/* Capa / resumo */}
      <section className="bg-white border-b border-omni-line px-4 sm:px-8 py-7 print:border-0 print:px-0 print:py-0">
        <div className="max-w-[1280px] mx-auto space-y-5">
          <div>
            <div className="flex flex-wrap gap-2 mb-2">
              <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium pl-2 pr-2.5 py-0.5 rounded-full bg-[#EEF2FB] text-[#2E5C9E]"><span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-current" />{getMeasurementLabel(resolveMeasurementClass(map))}</span>
              {metrics.homologationPercentage !== null && (
                <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-omni-mist text-omni-ink-secondary">{metrics.homologationPercentage}% homologado</span>
              )}
            </div>
            <h1 className="omni-titulo text-2xl sm:text-[32px] font-heading font-bold leading-tight pb-0.5">{map.titulo}</h1>
            <p className="text-xs text-omni-muted mt-1.5">
              Versão {map.versao} · atualizado em {formatUltimaSincronizacao(map.ultima_atualizacao)}
              {map.responsavel && map.responsavel !== '-' ? ` por ${map.responsavel}` : ''}
            </p>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-px bg-omni-line border border-omni-line rounded-xl overflow-hidden">
            {headerCards.map(([label, value], i) => (
              <div key={label} className={`bg-white px-4 py-2.5 ${i === headerCards.length - 1 ? 'col-span-2' : ''}`}>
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
                  <b className="text-emerald-700">{rotuloContagemStatus('VALIDADO', metrics.validated)}</b> · <b className="text-rose-700">{rotuloContagemStatus('CORREÇÃO', metrics.correction)}</b> · <b className="text-yellow-700">{rotuloContagemStatus('NOVO', metrics.new)}</b>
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
          {map.screens?.length ? (
            noAr.estado === 'pronto'
              ? <FaixaNoAr temGa4={noAr.temGa4} temGtm={noAr.temGtm} ga4Bruto={header.ga4} gtmBruto={header.gtm} resumo={noAr.resumo} origemGa4={noAr.origemGa4} avisoCabecalho={noAr.avisoCabecalho} />
              : noAr.estado === 'sem_fonte' && (
                <p className="text-[12.5px] text-omni-muted border border-omni-line rounded-xl bg-[#FBFBFC] px-3.5 py-2.5 print:hidden">
                  {noAr.erro || (!header.ga4 && !header.gtm
                    ? 'O mapa não informa o GA4 nem o GTM no cabeçalho e o produto dele não tem propriedade apontada (Configurações › Propriedades), então o OMNI não mostra o que está no ar.'
                    : 'O GA4 e o GTM informados no cabeçalho não estão entre os que o OMNI acessa.')}
                </p>
              )
          ) : null}
        </div>
      </section>

      <div className="max-w-[1280px] mx-auto px-4 sm:px-8 py-6 flex flex-wrap gap-6 items-start print:px-0 print:block">
        {/* Índice: no PDF vira índice clicável */}
        {showIndex && (
          <nav aria-label="Etapas da jornada" className="flex-[1_1_240px] max-w-[290px] bg-white border border-omni-line rounded-2xl p-4 sticky top-20 max-h-[calc(100vh-6rem)] overflow-y-auto omni-no-scrollbar print:static print:overflow-visible print:max-w-none print:max-h-none print:border-0 print:p-0 print:mb-6">
            <div className="text-sm font-semibold text-omni-ink mb-2">Jornada</div>
            <IndiceJornada etapas={sections} noAr={noAr.estado === 'pronto' && noAr.temGa4 ? noAr.porTela : null} />
            <LinksNoAr fontes={noAr.fontes} />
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
                    {/* PR 82: no ar (todos os parâmetros juntos) e key event, ao lado dos status */}
                    {noAr.estado === 'pronto' && noAr.temGa4 && noAr.porTela.get(s.screen_index) && (
                      <BlocosDaTela noAr={noAr.porTela.get(s.screen_index)!} conferidas={noAr.resumo.conferencia ? (noAr.conferencia.get(s.screen_index) || []) : null} dias={noAr.diasCombinacoes} />
                    )}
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
                                      <td className="px-3 py-1.5 font-mono text-omni-ink">{p.path || p.name}
                                        {semDimensao(s.screen_index, p.path || p.name) && (
                                          <span className="ml-2 font-sans text-[10.5px] font-semibold text-[#B45309] bg-[#FFF7ED] rounded px-1.5 py-px print:hidden" title="Não está registrado como dimensão personalizada no GA4: o dado chega, mas não aparece nos relatórios">sem dimensão</span>
                                        )}
                                      </td>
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
                      {(s.instruction || s.additional_information || noAr.porTela.get(s.screen_index)) && (
                        <div className="grid gap-3 sm:grid-cols-2">
                          {s.instruction && (
                            <div className="bg-omni-mist rounded-xl px-4 py-3">
                              <div className="text-xs font-semibold text-omni-ink mb-1">Instrução</div>
                              <p className="text-xs text-omni-ink-secondary whitespace-pre-line leading-relaxed">{s.instruction}</p>
                            </div>
                          )}
                          {s.additional_information && (
                            <div className="bg-omni-mist rounded-xl px-4 py-3">
                              <div className="text-xs font-semibold text-omni-ink mb-1">Informações adicionais</div>
                              <p className="text-xs text-omni-ink-secondary whitespace-pre-line leading-relaxed">{s.additional_information}</p>
                            </div>
                          )}
                          {noAr.porTela.get(s.screen_index) && (
                            <QuadroNoAr noAr={noAr.porTela.get(s.screen_index)!} temGa4={noAr.temGa4} temGtm={noAr.temGtm} conferidas={noAr.resumo.conferencia ? (noAr.conferencia.get(s.screen_index) || []) : null} dias={noAr.diasCombinacoes} avisoGa4={noAr.avisoGa4} />
                          )}
                        </div>
                      )}
                      {(s.evidence || s.evidence_info || s.evidence_image) && <EvidenciaDaTela tela={s} />}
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

/** Um botão vermelho "Exportar" que abre os formatos: PDF (gerado no servidor), JSON e YAML. */
const MenuExportar: React.FC<{ btn: string; onPdf: () => Promise<'baixado' | 'impressao'>; onJson: () => void; onYaml: () => void }> = ({ btn, onPdf, onJson, onYaml }) => {
  const [aberto, setAberto] = useState(false);
  const [gerando, setGerando] = useState(false);
  const [aviso, setAviso] = useState('');
  const ref = React.useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setAberto(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setAberto(false); };
    document.addEventListener('mousedown', fora);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', fora); document.removeEventListener('keydown', esc); };
  }, [aberto]);
  useEffect(() => { if (!aviso) return; const t = setTimeout(() => setAviso(''), 6000); return () => clearTimeout(t); }, [aviso]);
  const pdf = async () => {
    setGerando(true);
    setAviso('');
    try {
      const como = await onPdf();
      if (como === 'impressao') setAviso('O servidor não conseguiu gerar o PDF; abrimos a impressão. Escolha "Salvar como PDF".');
    } catch (e: any) {
      setAviso(String(e?.message || 'Não foi possível gerar o PDF.'));
    } finally {
      setGerando(false);
    }
  };
  const opcoes: [string, string, string, () => void][] = [
    ['PDF', 'Capa e uma tela por página, para mandar', 'bg-[#FBE9EC] text-[#A3122E]', pdf],
    ['JSON', 'Para sistemas e automação', 'bg-[#EFF4FF] text-[#1D4ED8]', onJson],
    ['YAML', 'Para revisar o contrato do mapa', 'bg-[#ECFDF3] text-[#15803D]', onYaml],
  ];
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setAberto((v) => !v)} aria-haspopup="menu" aria-expanded={aberto} disabled={gerando}
        className={classeBotao('primario', 'disabled:opacity-80 disabled:cursor-wait')}>
        {gerando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
        {gerando ? 'Gerando o PDF…' : 'Exportar'}
        {!gerando && <ChevronDown className={`w-4 h-4 transition-transform ${aberto ? 'rotate-180' : ''}`} />}
      </button>
      {aberto && (
        <div role="menu" className="absolute right-0 top-11 z-20 w-[280px] bg-white border border-omni-line rounded-xl shadow-overlay p-1.5">
          {opcoes.map(([nome, desc, cor, acao]) => (
            <button key={nome} type="button" role="menuitem" onClick={() => { setAberto(false); acao(); }}
              className="w-full flex items-center gap-3 px-2.5 py-2 rounded-lg text-left hover:bg-omni-mist cursor-pointer">
              <span className={`w-9 h-9 rounded-lg flex items-center justify-center text-[10px] font-extrabold shrink-0 ${cor}`}>{nome}</span>
              <span><span className="block text-[13px] font-semibold text-omni-ink">{nome}</span><span className="block text-[11.5px] text-omni-muted">{desc}</span></span>
            </button>
          ))}
        </div>
      )}
      {aviso && <p role="status" className="absolute right-0 top-11 z-20 w-[300px] text-[12.5px] bg-white border border-omni-line rounded-xl shadow-overlay px-3 py-2.5 text-omni-ink">{aviso}</p>}
    </div>
  );
};
