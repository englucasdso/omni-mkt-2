/**
 * Jornada de um mapa: as telas na ordem das etapas, da esquerda para a direita.
 * "Com telas" mostra o print de cada tela (baixado na sincronização do Confluence);
 * "Compacto" mostra só número, status e evento, em colunas por etapa.
 * Clicar numa tela abre aquela tela exata no detalhe do mapa.
 */
import React, { useMemo, useState } from 'react';
import { Info, Route, GitBranch, ImageOff } from 'lucide-react';
import { Artifact, ScreenItem } from '../types';
import { StatusBadge } from './badges/StatusBadge';
import { StatusCounts } from './badges/StatusCounts';
import { MeasurementBadge } from './badges/MeasurementBadge';
import { contarStatus } from '../utils/statusUtils';
import { buildLocalJourney } from '../domain/journey/localJourney';
import { resolveMeasurementClass } from '../domain/measurement';
import { getMapStatusMetrics } from '../domain/status';
import { localPrintUrl } from '../domain/export/mapContract';
import { resolveArtifactTaxonomy } from '../utils/taxonomyResolver';
import { classeBotao, Segmento } from './ui/Botao';

type Visao = 'telas' | 'compacto';
const CHAVE_VISAO = 'omni:jornada-visao';

interface Etapa {
  id: string;
  nome: string;
  excecao: boolean;
  telas: ScreenItem[];
}

const eventoDa = (s: any): string => {
  const sn = (s?.snippets || [])[0];
  return sn?.event_raw || sn?.event_normalized || sn?.base_key || '';
};

// Os valores que identificam a tela (os mesmos do modal do mapa), nesta ordem
const IDENTIFICAM = ['location', 'action', 'element_name', 'flow', 'index'];
const nomeParam = (p: any) => String(p?.name || String(p?.path || '').split('.').pop() || '').trim();
const valorParam = (p: any) => String(p?.raw_value ?? p?.value ?? p?.normalized_value ?? '').trim().replace(/^(['"`])([\s\S]*)\1$/, '$2');
const dinamico = (p: any) => p?.value_type === 'PLACEHOLDER' || p?.value_type === 'JAVASCRIPT_REFERENCE' || /\{\{.*\}\}/.test(valorParam(p));

/** Parâmetros da tela: primeiro os que identificam, depois os demais (sem `event`). */
function parametrosDa(s: any): { principais: [string, string][]; outros: [string, string][] } {
  const vistos = new Map<string, string>();
  const variaveis = new Set<string>();
  for (const sn of s?.snippets || []) {
    for (const p of sn?.parameters || []) {
      const n = nomeParam(p);
      const v = valorParam(p);
      if (!n || /^event$/i.test(n) || !v || vistos.has(n.toLowerCase())) continue;
      vistos.set(n.toLowerCase(), v);
      if (dinamico(p)) variaveis.add(n.toLowerCase());
    }
  }
  // Valor variável ({{...}}) não identifica a tela: fica no "+N"
  const principais: [string, string][] = [];
  IDENTIFICAM.forEach((k) => {
    const v = vistos.get(k);
    if (v && !variaveis.has(k)) principais.push([k, v]);
  });
  const outros = Array.from(vistos.entries()).filter(([k]) => !principais.some(([n]) => n === k));
  return { principais, outros };
}

/**
 * O que identifica a tela: em destaque o element_name (interação) ou, sem ele, o
 * location ou o flow (visualização); embaixo, a ficha nome · valor dos outros.
 * "+N parâmetros" abre o resto na mesma ficha.
 */
const Parametros: React.FC<{ tela: any }> = ({ tela }) => {
  const [aberto, setAberto] = useState(false);
  const { principais, outros } = useMemo(() => parametrosDa(tela), [tela]);
  const destaque =
    principais.find(([n]) => n === 'element_name') || principais.find(([n]) => n === 'location') || principais.find(([n]) => n === 'flow') || null;
  const resto = principais.filter((p) => p !== destaque);
  const ficha = aberto ? [...resto, ...outros] : resto.slice(0, 3);
  const faltam = resto.length + outros.length - ficha.length;
  if (!destaque && !ficha.length && !faltam) return null;
  return (
    <div className="mt-2">
      {destaque && (
        <p className="text-[12.5px] font-semibold text-omni-ink truncate" title={`${destaque[0]}: ${destaque[1]}`}>
          {destaque[1]}
        </p>
      )}
      {ficha.length > 0 && (
        <dl className="mt-1 grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 gap-y-0.5 text-[11px]">
          {ficha.map(([n, v]) => (
            <React.Fragment key={n}>
              <dt className="text-omni-muted">{n}</dt>
              <dd className="text-omni-ink-secondary truncate" title={v}>
                {v}
              </dd>
            </React.Fragment>
          ))}
        </dl>
      )}
      {(faltam > 0 || aberto) && (
        <button
          type="button"
          onClick={() => setAberto((x) => !x)}
          className="mt-1 text-[11px] font-semibold text-omni-bordo hover:underline cursor-pointer"
          aria-expanded={aberto}
        >
          {aberto ? 'Mostrar menos' : `+${faltam} ${faltam === 1 ? 'parâmetro' : 'parâmetros'}`}
        </button>
      )}
    </div>
  );
};

/** Formato do print: largura, altura e quanto da altura tem conteúdo (o resto é branco no fim da imagem). */
interface Formato {
  w: number;
  h: number;
  util: number;
}

/**
 * Quanto da altura da imagem tem conteúdo. Prints do Confluence costumam ter
 * uma faixa branca embaixo; ela é cortada para a tela não ficar com espaço vazio.
 */
function alturaUtil(img: HTMLImageElement): number {
  try {
    const W = 48;
    const H = Math.max(8, Math.round((img.naturalHeight / img.naturalWidth) * W));
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (!ctx) return 1;
    ctx.drawImage(img, 0, 0, W, H);
    const d = ctx.getImageData(0, 0, W, H).data;
    // Só corta se o fim da imagem for branco; qualquer pixel que fuja do branco é conteúdo
    const branco = (k: number) => d[k + 3] < 10 || (d[k] > 250 && d[k + 1] > 250 && d[k + 2] > 250);
    for (let y = H - 1; y > 0; y--) {
      for (let x = 0; x < W; x++) {
        if (!branco((y * W + x) * 4)) return y >= H - 2 ? 1 : Math.min(1, (y + 2) / H);
      }
    }
    return 1;
  } catch {
    return 1; // imagem de outro endereço (Confluence): não dá para ler os pixels; mostra inteira
  }
}

/** Print da tela guardado no OMNI; sem ele, o evento no lugar. */
const Print: React.FC<{ caminho?: string; evento: string; numero: number; primeiras: boolean; formato: Formato | null; onFormato: (f: Formato) => void }> = ({
  caminho,
  evento,
  numero,
  primeiras,
  formato,
  onFormato,
}) => {
  // Só o print guardado no OMNI: buscar no Confluence passa pelo login e deixa a jornada lenta
  const fontes = useMemo(() => [localPrintUrl(caminho)].filter(Boolean) as string[], [caminho]);
  const [i, setI] = useState(0);
  if (i >= fontes.length) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 px-3 text-center bg-omni-mist/70">
        <ImageOff className="w-4 h-4 text-omni-muted" aria-hidden="true" />
        <span className="text-[11px] font-mono text-omni-bordo break-all line-clamp-2">{evento || 'Sem snippet'}</span>
        <span className="text-[10px] text-omni-muted">{caminho ? 'Print ainda não baixado' : 'Tela sem print'}</span>
      </div>
    );
  }
  // Caixa de altura única (todas as telas alinham); a imagem preenche a partir do topo
  return (
    <img
      src={fontes[i]}
      alt={`Print da tela ${numero}`}
      // As primeiras telas carregam já; as outras quando chegam perto ao rolar
      loading={primeiras ? 'eager' : 'lazy'}
      {...({ fetchpriority: primeiras ? 'high' : 'low' } as any)}
      decoding="async"
      onError={() => setI((n) => n + 1)}
      onLoad={(e) => {
        const img = e.currentTarget;
        if (img.naturalWidth && !formato) onFormato({ w: img.naturalWidth, h: img.naturalHeight, util: alturaUtil(img) });
      }}
      className="block w-full h-full object-cover object-top bg-white"
    />
  );
};

const CodigoEscuro: React.FC<{ codigo?: string }> = ({ codigo }) =>
  codigo ? (
    <pre className="mt-2 max-h-[120px] overflow-auto custom-scrollbar bg-slate-950 rounded-lg p-2 text-[10px] leading-snug font-mono text-emerald-300 whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-left">
      {codigo}
    </pre>
  ) : null;

/** Uma tela na trilha. Todas com a mesma altura; celular estreito, computador largo (mapa híbrido tem os dois). */
const TelaComPrint: React.FC<{ tela: any; n: number; ev: string; extras: number; showCode: boolean; primeiras: boolean; onAbrir: () => void }> = ({
  tela: t,
  n,
  ev,
  extras,
  showCode,
  primeiras,
  onAbrir,
}) => {
  const [formato, setFormato] = useState<Formato | null>(null);
  const deitado = formato ? formato.w > formato.h * formato.util * 1.1 : false;
  return (
    <div className={`${deitado ? 'w-[420px]' : 'w-[184px]'} shrink-0 rounded-2xl border border-omni-line bg-white dark:bg-slate-900 overflow-hidden`}>
      <button
        type="button"
        onClick={onAbrir}
        title="Abrir esta tela no detalhe do mapa"
        className="block w-full h-[280px] border-b border-omni-line overflow-hidden bg-white cursor-pointer hover:opacity-90 transition-opacity"
      >
        <Print caminho={t.image_name} evento={ev} numero={n} primeiras={primeiras} formato={formato} onFormato={setFormato} />
      </button>
      <div className="p-3">
        <button type="button" onClick={onAbrir} className="w-full text-left cursor-pointer group">
          <span className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-omni-ink tabular-nums group-hover:text-omni-bordo">Tela {n}</span>
            {t.status && <StatusBadge status={t.status} className="!text-[10px] !px-1.5" />}
          </span>
          {ev && (
            <span className="block text-[11px] font-mono text-omni-bordo truncate mt-0.5" title={ev}>
              {ev}
              {extras > 0 && <span className="text-omni-muted font-ui"> +{extras}</span>}
            </span>
          )}
        </button>
        <Parametros tela={t} />
        {showCode && <CodigoEscuro codigo={(t.snippets || [])[0]?.raw_code} />}
      </div>
    </div>
  );
};

interface JourneysCanvasProps {
  artifacts: Artifact[];
  selectedMapId: string | null;
  showCode?: boolean;
  onOpenScreen: (map: Artifact, target?: { screenId?: string; snippetIndex?: number }) => void;
  onOpenInTree?: (mapId: string) => void;
  onOpenMap?: (map: Artifact) => void;
}

export const JourneysCanvas: React.FC<JourneysCanvasProps> = ({
  artifacts,
  selectedMapId,
  onOpenScreen,
  onOpenInTree,
  onOpenMap,
  showCode = false,
}) => {
  const [visao, setVisaoState] = useState<Visao>(() => {
    try {
      return localStorage.getItem(CHAVE_VISAO) === 'compacto' ? 'compacto' : 'telas';
    } catch {
      return 'telas';
    }
  });
  const setVisao = (v: Visao) => {
    setVisaoState(v);
    try {
      localStorage.setItem(CHAVE_VISAO, v);
    } catch {
      /* sem armazenamento: só não lembra */
    }
  };

  const mapa = useMemo(() => artifacts.find((a) => String(a.id) === selectedMapId), [artifacts, selectedMapId]);

  const telas = useMemo(() => {
    if (!mapa || !Array.isArray(mapa.screens)) return [];
    return [...mapa.screens].sort((a: any, b: any) => (a.screen_index ?? 9999) - (b.screen_index ?? 9999));
  }, [mapa]);

  const analise = useMemo(() => (mapa && telas.length ? buildLocalJourney(mapa) : null), [mapa, telas.length]);

  // Etapas: as seções do próprio mapa (as mesmas do modal), na ordem do documento.
  // Só quando o mapa não tem seções é que entra a classificação automática.
  const temSecoes = useMemo(() => telas.some((t: any) => String(t.section || '').trim()), [telas]);

  const etapas = useMemo<Etapa[]>(() => {
    if (temSecoes) {
      const l: Etapa[] = [];
      let atual = '';
      telas.forEach((t: any, i) => {
        const nome = String(t.section || '').replace(/\s+/g, ' ').trim() || atual || 'Sem seção';
        atual = nome;
        const ult = l[l.length - 1];
        if (ult && ult.nome === nome) ult.telas.push(t);
        else l.push({ id: `secao-${i}`, nome, excecao: false, telas: [t] });
      });
      return l;
    }
    if (!analise) return [];
    const porId = new Map(telas.map((t: any) => [String(t.screen_id), t]));
    const usadas = new Set<string>();
    const l: Etapa[] = analise.stages.map((st) => {
      const membros = st.screenIds.map((id) => porId.get(String(id))).filter(Boolean) as ScreenItem[];
      membros.forEach((m: any) => usadas.add(String(m.screen_id)));
      return { id: st.id, nome: st.name, excecao: st.kind === 'exception', telas: membros };
    });
    const sobras = telas.filter((t: any) => !usadas.has(String(t.screen_id)));
    if (sobras.length) l.push({ id: 'outras', nome: 'Outras telas', excecao: false, telas: sobras });
    // Exceções por último, para a fila principal ler da esquerda para a direita
    return l.filter((e) => e.telas.length).sort((a, b) => Number(a.excecao) - Number(b.excecao));
  }, [analise, telas, temSecoes]);

  if (!selectedMapId) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-10 text-center rounded-2xl border border-omni-line bg-omni-mist/40 min-h-[360px]">
        <div className="w-12 h-12 rounded-2xl bg-white border border-omni-line flex items-center justify-center mb-3 text-omni-bordo">
          <Route className="w-6 h-6" />
        </div>
        <p className="text-base font-semibold text-omni-ink">Busque um mapa para ver a jornada</p>
        <p className="text-xs text-omni-ink-secondary mt-1 max-w-md">
          Digite o nome, o ID ou o produto no campo acima. As telas aparecem na ordem das etapas, com o print de cada uma.
        </p>
      </div>
    );
  }

  if (!mapa || telas.length === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-10 text-center rounded-2xl border border-omni-line">
        <p className="text-sm font-semibold text-omni-ink">Este mapa não tem telas estruturadas.</p>
        <p className="text-xs text-omni-ink-secondary mt-1">O artefato pode conter apenas documentação, sem blocos de tela e snippet.</p>
      </div>
    );
  }

  const m = getMapStatusMetrics(mapa);
  const pct = m.homologationPercentage;
  const situacao = pct === null ? '' : pct === 100 ? 'Homologado' : pct > 0 ? `Parcial · ${Math.round(pct)}%` : 'Não homologado';
  const tax = resolveArtifactTaxonomy(mapa);
  const caminho = [tax.produto_nome !== 'Sem Produto' ? tax.produto_nome : '', tax.subproduto_nome !== 'Sem Subproduto' ? tax.subproduto_nome : '']
    .filter(Boolean)
    .join(' › ');
  const principais = etapas.filter((e) => !e.excecao).length;
  const semEtapa = telas.length - (analise?.classifiedCount ?? 0);
  const abrir = (t: any) => onOpenScreen(mapa, { screenId: t.screen_id, snippetIndex: 0 });
  const numero = (t: any, i: number) => (Number.isInteger(t.screen_index) ? t.screen_index + 1 : i + 1);

  return (
    <div className="flex flex-col gap-3 min-w-0">
      {/* Cabeçalho do mapa */}
      <div className="rounded-2xl border border-omni-line bg-white dark:bg-slate-900 px-5 py-4 flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold text-omni-ink leading-tight">{mapa.titulo}</h3>
            <MeasurementBadge measurementClass={resolveMeasurementClass(mapa)} />
            {situacao && <span className="text-[11px] text-omni-ink-secondary border border-omni-line rounded-md px-2 py-0.5">{situacao}</span>}
          </div>
          <p className="text-xs text-omni-muted mt-1">
            {[caminho, `${telas.length} ${telas.length === 1 ? 'tela' : 'telas'}`, `${principais} ${principais === 1 ? 'etapa' : 'etapas'}`].filter(Boolean).join(' · ')}
          </p>
        </div>
        <Segmento<Visao>
          valor={visao}
          onChange={setVisao}
          rotulo="Como ver a jornada"
          opcoes={[
            { id: 'telas', rotulo: 'Com telas' },
            { id: 'compacto', rotulo: 'Compacto' },
          ]}
        />
        <div className="flex items-center gap-2">
          {onOpenInTree && (
            <button type="button" className={classeBotao('secundario')} onClick={() => onOpenInTree(String(mapa.id))}>
              <GitBranch className="w-3.5 h-3.5" /> Ver na árvore
            </button>
          )}
          {onOpenMap && (
            <button type="button" className={classeBotao('secundario')} onClick={() => onOpenMap(mapa)}>
              Ver mapa
            </button>
          )}
        </div>
      </div>

      <p className="flex items-start gap-2 text-xs text-omni-ink-secondary px-1">
        <Info className="w-3.5 h-3.5 text-omni-muted shrink-0 mt-0.5" />
        <span>
          {temSecoes ? (
            'Etapas pelas seções do mapa, na ordem do documento.'
          ) : (
            <>
              Este mapa não tem seções; as etapas foram definidas pelo texto, evento e parâmetros de cada tela.
              {semEtapa > 0 && ` ${semEtapa} ${semEtapa === 1 ? 'tela não tinha' : 'telas não tinham'} pista de etapa e ${semEtapa === 1 ? 'ficou' : 'ficaram'} junto da anterior.`}
            </>
          )}
        </span>
      </p>

      {/* Jornada */}
      <div className="overflow-x-auto custom-scrollbar pb-4">
        <div className="flex items-start gap-6 min-w-fit pr-2">
          {etapas.map((e) => (
            <section key={e.id} className={`shrink-0 ${e.excecao ? 'rounded-2xl border border-dashed border-omni-line p-3 -mt-3' : ''}`} aria-label={e.nome}>
              <header className={`pb-1.5 mb-3 border-b-2 ${e.excecao ? 'border-omni-line' : 'border-omni-bordo'}`}>
                <div className="flex items-baseline gap-2">
                  <span className="text-[13px] font-semibold text-omni-ink">{e.nome}</span>
                  <span className="text-[11px] text-omni-muted tabular-nums">
                    {e.telas.length} {e.telas.length === 1 ? 'tela' : 'telas'}
                  </span>
                </div>
                <StatusCounts status={contarStatus(e.telas.map((t: any) => t.status))} className="mt-0.5" />
              </header>

              {visao === 'telas' ? (
                <div className="flex items-stretch gap-3.5">
                  {e.telas.map((t: any, i) => {
                    const n = numero(t, i);
                    const ev = eventoDa(t);
                    const extras = Math.max(0, (t.snippets || []).length - 1);
                    return (
                      <TelaComPrint key={t.screen_id ?? i} tela={t} n={n} ev={ev} extras={extras} showCode={showCode} primeiras={n <= 12} onAbrir={() => abrir(t)} />
                    );
                  })}
                </div>
              ) : (
                <div className="w-[260px] flex flex-col gap-2">
                  {e.telas.map((t: any, i) => {
                    const ev = eventoDa(t);
                    return (
                      <button
                        key={t.screen_id ?? i}
                        type="button"
                        onClick={() => abrir(t)}
                        title="Abrir esta tela no detalhe do mapa"
                        className="w-full text-left rounded-xl border border-omni-line bg-white dark:bg-slate-900 px-3 py-2 hover:border-omni-bordo/60 cursor-pointer"
                      >
                        <span className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-omni-ink tabular-nums">Tela {numero(t, i)}</span>
                          {t.status && <StatusBadge status={t.status} className="!text-[10px] !px-1.5" />}
                        </span>
                        <span className="block text-[11px] font-mono text-omni-bordo truncate mt-0.5">{ev || 'Sem snippet'}</span>
                        {showCode && <CodigoEscuro codigo={(t.snippets || [])[0]?.raw_code} />}
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
};
