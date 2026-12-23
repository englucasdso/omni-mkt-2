/**
 * PR 85: Mapas › Produtos (visão principal de Mapas). Os mapas organizados como pastas:
 * produto › subproduto › mapa, com Eventos, Validados, 100% homologados, Em GA4 e Em correção em cada nível.
 * Clicando no nome do mapa, abre o resumo ao lado (Visualizar mapa e Abrir no Confluence).
 * Clicando na pasta, abre e fecha; no nome do produto (ou do subproduto), abre o compilado do produto ao lado.
 * Substitui a antiga aba Painel › Produtos (ideia do Rafael: formato de pasta).
 */
import React, { useMemo, useState } from 'react';
import { ExternalLink, FileText, Folder, FolderOpen, X } from 'lucide-react';
import type { Artifact } from '../types';
import { PageHeader } from './PageHeader';
import { totaisDoRelatorio, eventosComStatus, ga4De, parte, validadosDe, type GrupoRelatorio } from '../domain/insights/relatorio';
import { normalizarStatus } from '../utils/statusUtils';
import { getActiveWorkspaceId } from '../services/workspace';
import { useNoArDosMapas } from '../domain/governanca/noArDosMapas';
import { resolveMeasurementClass } from '../domain/measurement/measurementResolver';

const fmt = (n: number) => n.toLocaleString('pt-BR');
const nomeProduto = (a: Artifact) => String(a.produto || '').trim() || 'Sem produto';
const nomeSub = (a: Artifact) => String(a.subproduto || '').trim() || 'Sem subproduto';
const MAPAS_POR_VEZ = 50;
const COLUNAS = 'grid grid-cols-[minmax(0,1fr)_84px_92px_130px_84px_100px] items-center';

const Numeros: React.FC<{ g: GrupoRelatorio }> = ({ g }) => (
  <>
    <span className="text-right tabular-nums">{fmt(g.eventos)}</span>
    <span className="text-right tabular-nums font-semibold text-[#15803D]">{validadosDe(g)}%</span>
    <span className="text-right tabular-nums">{fmt(g.mapasHomologados)} de {fmt(g.mapas)}</span>
    <span className="text-right tabular-nums">{g.mapasClassificados ? `${ga4De(g)}%` : '—'}</span>
    <span className={`text-right tabular-nums ${g.eventosStatus['CORREÇÃO'] ? 'text-[#B91C1C]' : 'text-omni-muted'}`}>{fmt(g.eventosStatus['CORREÇÃO'])}</span>
  </>
);

/** Números de um mapa só (mesma régua das pastas) */
function numerosDoMapa(a: Artifact) {
  return totaisDoRelatorio([a], 'produto').grupos[0] || null;
}

/** "No GA4": a mesma conferência do Visualizar mapa, só contada */
const NoGa4: React.FC<{ mapas: Artifact[] }> = ({ mapas }) => {
  const r = useNoArDosMapas(mapas);
  if (!r) return null;
  return (
    <div className="mb-4">
      <p className="text-[13px] font-semibold text-omni-ink mb-1">No GA4</p>
      {r.estado === 'carregando' && <p className="text-[13px] text-omni-muted">Conferindo no GA4…</p>}
      {r.estado === 'sem_fonte' && <p className="text-[13px] text-omni-muted">Sem leitura do GA4 para {mapas.length === 1 ? 'este mapa' : 'estes mapas'}.</p>}
      {r.estado === 'pronto' && (r.conferidos ? (
        <>
          <p className="text-[13px] text-omni-ink">
            {fmt(r.noAr)} de {fmt(r.conferidos)} {r.conferidos === 1 ? 'evento' : 'eventos'} no ar
            {r.parcial > 0 && <> · <span className="text-[#B45309]">{fmt(r.parcial)} {r.parcial === 1 ? 'parcial' : 'parciais'}</span></>}
            {r.semDisparo > 0 && <> · <span className="text-omni-muted">{fmt(r.semDisparo)} sem disparo</span></>}
          </p>
          {r.propriedades.length > 0 && <p className="text-[11.5px] text-omni-muted mt-0.5">conferido em {r.propriedades.slice(0, 2).join(', ')}{r.propriedades.length > 2 ? ` e mais ${r.propriedades.length - 2}` : ''}</p>}
        </>
      ) : <p className="text-[13px] text-omni-muted">Nenhum evento dá para conferir: faltam as dimensões no GA4 ou os valores no mapa.</p>)}
    </div>
  );
};

const ResumoDoMapa: React.FC<{ mapa: Artifact; onFechar: () => void; onDetalhes?: (a: Artifact) => void }> = ({ mapa, onFechar, onDetalhes }) => {
  const g = numerosDoMapa(mapa);
  const st = { VALIDADO: 0, 'CORREÇÃO': 0, NOVO: 0 } as Record<string, number>;
  for (const t of mapa.screens || []) { const s = normalizarStatus(t.status); if (s && s in st) st[s] += (t.snippets || []).length; }
  const params = new Map<string, number>();
  for (const t of mapa.screens || []) for (const sn of t.snippets || []) for (const p of sn.parameters || []) {
    const k = String(p.path || p.name || '').split('.').pop() || '';
    if (k) params.set(k, (params.get(k) || 0) + 1);
  }
  const topo = [...params.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  const quando = Date.parse(mapa.ultima_atualizacao || '');
  return (
    <>
      <div className="fixed inset-0 bg-black/25 z-[60]" onClick={onFechar} aria-hidden="true" />
      <aside className="fixed top-0 right-0 bottom-0 w-full max-w-[440px] bg-white z-[61] shadow-[-20px_0_40px_-20px_rgba(0,0,0,0.3)] px-6 py-5 overflow-y-auto" aria-label="Resumo do mapa">
        <div className="flex items-center"><p className="flex-1 text-[12px] text-omni-muted">Mapa</p>
          <button type="button" onClick={onFechar} aria-label="Fechar" className="p-1 rounded-full text-[#9AA1AD] hover:text-omni-bordo hover:bg-omni-mist cursor-pointer"><X className="w-4 h-4" /></button></div>
        <p className="text-[20px] font-bold text-omni-ink leading-snug mt-0.5">{mapa.titulo}</p>
        <p className="text-[12.5px] text-omni-muted mt-0.5">
          {nomeProduto(mapa)} › {nomeSub(mapa)} · {fmt(g?.eventos || 0)} eventos
          {Number.isFinite(quando) ? ` · atualizado em ${new Date(quando).toLocaleDateString('pt-BR')}` : ''}{mapa.responsavel && mapa.responsavel !== '-' ? ` por ${mapa.responsavel}` : ''}
        </p>
        <div className="flex flex-wrap gap-1.5 my-4">
          {([[['validado', 'validados'], st.VALIDADO, 'bg-[#ECFDF3] text-[#15803D]'], [['em correção', 'em correção'], st['CORREÇÃO'], 'bg-[#FEF2F2] text-[#B91C1C]'], [['novo', 'novos'], st.NOVO, 'bg-[#FFFBEB] text-[#B45309]']] as [string[], number, string][]).map(([t, n, c]) => (
            <span key={t[1]} className={`text-[12px] font-semibold rounded-full px-2.5 py-1 ${c}`}>{fmt(n)} {n === 1 ? t[0] : t[1]}</span>
          ))}
          {g && g.mapasHomologados > 0 && <span className="text-[12px] font-semibold rounded-full px-2.5 py-1 bg-[#ECFDF3] text-[#15803D]">100% homologado</span>}
        </div>
        <NoGa4 mapas={[mapa]} />
        {topo.length > 0 && (
          <>
            <p className="text-[13px] font-semibold text-omni-ink mb-2">Parâmetros mais usados</p>
            <div className="flex flex-wrap gap-1.5">
              {topo.map(([k, n]) => <span key={k} className="font-mono text-[12px] border border-omni-line rounded-lg px-2 py-0.5">{k} <span className="text-omni-muted">{n}×</span></span>)}
            </div>
          </>
        )}
        <div className="flex flex-wrap gap-2 mt-5">
          <a href={`/mapa/${mapa.id}?espaco=${getActiveWorkspaceId()}`} target="_blank" rel="noreferrer"
            className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-white bg-omni-bordo hover:bg-omni-rubi rounded-full px-4 py-2">Visualizar mapa</a>
          {mapa.link && <a href={mapa.link} target="_blank" rel="noreferrer"
            className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-omni-bordo border border-[#F0C5CD] rounded-full px-4 py-2 hover:bg-[#FFF5F6]"><ExternalLink className="w-3.5 h-3.5" />Abrir no Confluence</a>}
          {onDetalhes && <button type="button" onClick={() => onDetalhes(mapa)} className="text-[13px] font-semibold text-omni-rubi hover:text-omni-bordo px-2 py-2 cursor-pointer">Ver detalhes</button>}
        </div>
      </aside>
    </>
  );
};

const COR_STATUS: [string, string, string][] = [
  ['VALIDADO', 'Validado', 'bg-[#ECFDF3] text-[#15803D]'], ['CORREÇÃO', 'Correção', 'bg-[#FEF2F2] text-[#B91C1C]'], ['NOVO', 'Novo', 'bg-[#FFFBEB] text-[#B45309]'],
  ['EXCLUIR', 'Excluir', 'bg-[#F3F4F6] text-[#4A505C]'], ['DESCONTINUAR', 'Descontinuar', 'bg-[#EFF6FF] text-[#1D4ED8]'],
];

/** Compilado do produto (com escolha de subproduto), na lateral */
const ResumoDoProduto: React.FC<{ produto: string; mapas: Artifact[]; subInicial: string | null; onFechar: () => void; onAbrirMapa: (a: Artifact) => void; onAbrirPasta: () => void }> = ({ produto, mapas, subInicial, onFechar, onAbrirMapa, onAbrirPasta }) => {
  const [sub, setSub] = useState<string | null>(subInicial);
  const subs = useMemo(() => [...new Set(mapas.map(nomeSub))].sort((a, b) => a.localeCompare(b, 'pt-BR')), [mapas]);
  const lista = useMemo(() => (sub ? mapas.filter((m) => nomeSub(m) === sub) : mapas), [mapas, sub]);
  const g = useMemo(() => {
    const t = totaisDoRelatorio(lista, 'produto');
    return t.grupos[0] || null;
  }, [lista]);
  const classes = useMemo(() => {
    const c = { GA4: 0, GA3: 0, HIBRIDO: 0, outro: 0 };
    for (const m of lista) { const k = String(resolveMeasurementClass(m)); if (k === 'GA4' || k === 'GA3' || k === 'HIBRIDO') c[k] += 1; else c.outro += 1; }
    return c;
  }, [lista]);
  const params = useMemo(() => {
    const m = new Map<string, number>();
    for (const a of lista) for (const t of a.screens || []) for (const sn of t.snippets || []) for (const p of sn.parameters || []) {
      const k = String(p.path || p.name || '').split('.').pop() || '';
      if (k) m.set(k, (m.get(k) || 0) + 1);
    }
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  }, [lista]);
  const atencao = useMemo(() => lista.map((a) => ({ a, n: numerosDoMapa(a)?.eventosStatus['CORREÇÃO'] || 0 })).filter((x) => x.n > 0).sort((x, y) => y.n - x.n).slice(0, 5), [lista]);
  const total = g ? eventosComStatus(g) : 0;
  const homolog = g ? parte(g.mapasHomologados, g.mapas) : 0;
  const chip = (ativo: boolean) => `text-[12px] rounded-full px-3 py-1 cursor-pointer ${ativo ? 'bg-[#1D1D1F] text-white' : 'bg-[#F3F4F6] text-[#4A505C] hover:bg-[#E8EAEE]'}`;
  return (
    <>
      <div className="fixed inset-0 bg-black/25 z-[60]" onClick={onFechar} aria-hidden="true" />
      <aside className="fixed top-0 right-0 bottom-0 w-full max-w-[470px] bg-white z-[61] shadow-[-20px_0_40px_-20px_rgba(0,0,0,0.3)] px-6 py-5 overflow-y-auto" aria-label="Resumo do produto">
        <div className="flex items-center"><p className="flex-1 text-[12px] text-omni-muted">Produto</p>
          <button type="button" onClick={onFechar} aria-label="Fechar" className="p-1 rounded-full text-[#9AA1AD] hover:text-omni-bordo hover:bg-omni-mist cursor-pointer"><X className="w-4 h-4" /></button></div>
        <p className="text-[22px] font-bold text-omni-ink leading-snug mt-0.5">{produto}</p>
        <p className="text-[12.5px] text-omni-muted mt-0.5">{fmt(lista.length)} {lista.length === 1 ? 'mapa' : 'mapas'} · {fmt(g?.eventos || 0)} eventos{!sub ? ` · ${fmt(subs.length)} ${subs.length === 1 ? 'subproduto' : 'subprodutos'}` : ''}</p>
        {subs.length > 1 && (
          <div className="flex flex-wrap gap-1.5 mt-3.5">
            <button type="button" onClick={() => setSub(null)} className={chip(!sub)}>Todos</button>
            {subs.map((s) => <button key={s} type="button" onClick={() => setSub(s)} className={chip(sub === s)}>{s}</button>)}
          </div>
        )}
        <p className="text-[13px] font-semibold text-omni-ink mt-5 mb-2">Status dos eventos</p>
        <div className="grid grid-cols-5 gap-1.5">
          {COR_STATUS.map(([k, rot, c]) => {
            const n = g?.eventosStatus[k as keyof GrupoRelatorio['eventosStatus']] || 0;
            return <div key={k} className={`rounded-xl py-2 text-center ${c}`}><b className="block text-[17px] tabular-nums">{fmt(n)}</b><span className="block text-[11px]">{rot}</span><span className="block text-[10.5px] opacity-75">{parte(n, total)}%</span></div>;
          })}
        </div>
        <p className="flex justify-between text-[13px] font-semibold text-omni-ink mt-5 mb-2"><span>Mapas 100% homologados</span><span className="text-[#15803D]">{homolog}%</span></p>
        <div className="h-2 rounded-full bg-[#EAF6EF]"><div className="h-2 rounded-full bg-[#6CC79A]" style={{ width: `${homolog}%` }} /></div>
        <p className="text-[11.5px] text-omni-muted mt-1">{fmt(g?.mapasHomologados || 0)} de {fmt(lista.length)} mapas com todas as telas validadas</p>
        <p className="text-[13px] font-semibold text-omni-ink mt-5 mb-2">Mensuração</p>
        <div className="grid grid-cols-4 gap-1.5 text-center mb-5">
          {([['GA4', classes.GA4], ['GA3', classes.GA3], ['Híbrido', classes.HIBRIDO], ['Não classif.', classes.outro]] as [string, number][]).map(([r, n]) => (
            <div key={r} className="border border-omni-line rounded-xl py-2"><b className="block text-[16px] tabular-nums">{fmt(n)}</b><span className="block text-[11px] text-omni-muted">{r}</span></div>
          ))}
        </div>
        <NoGa4 mapas={lista} />
        {params.length > 0 && (
          <>
            <p className="text-[13px] font-semibold text-omni-ink mb-2">Parâmetros mais usados</p>
            <div className="flex flex-wrap gap-1.5">
              {params.map(([k, n]) => <span key={k} className="font-mono text-[12px] border border-omni-line rounded-lg px-2 py-0.5">{k} <span className="text-omni-muted">{fmt(n)}×</span></span>)}
            </div>
          </>
        )}
        {atencao.length > 0 && (
          <>
            <p className="text-[13px] font-semibold text-omni-ink mt-5 mb-1">Mapas que pedem atenção</p>
            {atencao.map(({ a, n }) => (
              <button key={a.id} type="button" onClick={() => onAbrirMapa(a)} className="w-full flex justify-between gap-3 py-2 border-t border-omni-line-subtle text-left text-[13px] hover:text-omni-bordo cursor-pointer">
                <span className="truncate">{a.titulo}</span><span className="shrink-0 text-[#B91C1C]">{fmt(n)} {n === 1 ? 'evento' : 'eventos'} em correção</span>
              </button>
            ))}
          </>
        )}
        <div className="mt-5">
          <button type="button" onClick={onAbrirPasta} className="inline-flex items-center text-[13px] font-semibold text-white bg-omni-bordo hover:bg-omni-rubi rounded-full px-4 py-2 cursor-pointer">Abrir os mapas do produto</button>
        </div>
      </aside>
    </>
  );
};

export const ProdutosPastasView: React.FC<{ artifacts: Artifact[]; busca?: string; onOpenMap?: (a: Artifact) => void }> = ({ artifacts, busca = '', onOpenMap }) => {
  const [abertos, setAbertos] = useState<Set<string>>(() => new Set());
  const [quantos, setQuantos] = useState<Record<string, number>>({});
  const [resumo, setResumo] = useState<Artifact | null>(null);
  const [produto, setProduto] = useState<{ nome: string; sub: string | null } | null>(null);
  const termo = busca.trim().toLowerCase();
  const mapas = useMemo(() => artifacts.filter((a) => a.artifact_type === 'MAPA' && (!termo || `${a.titulo} ${a.produto} ${a.subproduto}`.toLowerCase().includes(termo))), [artifacts, termo]);
  const totais = useMemo(() => totaisDoRelatorio(mapas, 'produto'), [mapas]);
  const mapasDe = useMemo(() => {
    const m = new Map<string, Artifact[]>();
    for (const a of mapas) {
      const k = `${nomeProduto(a)}|${nomeSub(a)}`;
      m.set(k, [...(m.get(k) || []), a]);
    }
    for (const l of m.values()) l.sort((x, y) => String(x.titulo).localeCompare(String(y.titulo), 'pt-BR'));
    return m;
  }, [mapas]);
  const alternar = (k: string) => setAbertos((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const aberto = (k: string) => Boolean(termo) || abertos.has(k);

  return (
    <div className="w-full max-w-[1200px] mx-auto px-4 sm:px-8 pb-16">
      <PageHeader title="Produtos" caminho={['Mapas', 'Produtos']} subtitle="Os mapas organizados como no Confluence: produto › subproduto › mapa." />
      <div className="bg-white border border-omni-line rounded-2xl px-1.5 py-1 mt-4 overflow-x-auto">
        <div className="min-w-[760px] text-[13px] text-omni-ink">
          <div className={`${COLUNAS} px-3.5 py-2 text-[12px] text-omni-muted`}>
            <span>Produto › subproduto › mapa</span><span className="text-right">Eventos</span><span className="text-right">Validados</span>
            <span className="text-right">100% homologados</span><span className="text-right">Em GA4</span><span className="text-right">Em correção</span>
          </div>
          {totais.grupos.length === 0 && <p className="px-3.5 py-6 text-center text-omni-muted">Nenhum mapa{termo ? ' para essa busca' : ''}.</p>}
          {totais.grupos.map((p) => (
            <React.Fragment key={p.nome}>
              <div onClick={() => alternar(p.nome)} className={`${COLUNAS} w-full text-left px-3.5 py-2.5 border-t border-omni-line-subtle hover:bg-[#FAFBFC] cursor-pointer ${produto?.nome === p.nome ? 'bg-[#FFF5F6]' : ''}`}>
                <span className="flex items-center gap-2.5 font-semibold min-w-0">
                  <button type="button" aria-expanded={aberto(p.nome)} aria-label={`${aberto(p.nome) ? 'Fechar' : 'Abrir'} a pasta ${p.nome}`} onClick={(e) => { e.stopPropagation(); alternar(p.nome); }} className="shrink-0 cursor-pointer">{aberto(p.nome) ? <FolderOpen className="w-[18px] h-[18px] text-omni-bordo" /> : <Folder className="w-[18px] h-[18px] text-[#8A919C]" />}</button>
                  <button type="button" onClick={(e) => { e.stopPropagation(); setProduto({ nome: p.nome, sub: null }); }} title="Ver o resumo do produto" className="truncate text-left hover:text-omni-bordo cursor-pointer">{p.nome}</button>
                </span>
                <Numeros g={p} />
              </div>
              {aberto(p.nome) && (p.subgrupos || []).map((s) => {
                const k = `${p.nome}|${s.nome}`;
                const lista = mapasDe.get(k) || [];
                const n = quantos[k] || MAPAS_POR_VEZ;
                return (
                  <React.Fragment key={k}>
                    <div onClick={() => alternar(k)} className={`${COLUNAS} w-full text-left pl-10 pr-3.5 py-2.5 border-t border-omni-line-subtle hover:bg-[#FAFBFC] cursor-pointer`}>
                      <span className="flex items-center gap-2.5 font-semibold min-w-0">
                        <button type="button" aria-expanded={aberto(k)} aria-label={`${aberto(k) ? 'Fechar' : 'Abrir'} a pasta ${s.nome}`} onClick={(e) => { e.stopPropagation(); alternar(k); }} className="shrink-0 cursor-pointer">{aberto(k) ? <FolderOpen className="w-[18px] h-[18px] text-omni-bordo" /> : <Folder className="w-[18px] h-[18px] text-[#8A919C]" />}</button>
                        <button type="button" onClick={(e) => { e.stopPropagation(); setProduto({ nome: p.nome, sub: s.nome }); }} title="Ver o resumo do subproduto" className="truncate text-left hover:text-omni-bordo cursor-pointer">{s.nome}</button>
                      </span>
                      <Numeros g={s} />
                    </div>
                    {aberto(k) && lista.slice(0, n).map((a) => {
                      const g = numerosDoMapa(a);
                      return (
                        <div key={a.id} className={`${COLUNAS} pl-16 pr-3.5 py-2 border-t border-omni-line-subtle ${resumo?.id === a.id ? 'bg-[#FFF5F6]' : ''}`}>
                          <button type="button" onClick={() => setResumo(a)} className="flex items-center gap-2.5 text-left min-w-0 hover:text-omni-bordo cursor-pointer">
                            <FileText className="w-[15px] h-[15px] text-[#9AA1AD] shrink-0" /><span className="truncate">{a.titulo}</span>
                          </button>
                          {g ? <>
                            <span className="text-right tabular-nums">{fmt(g.eventos)}</span>
                            <span className={`text-right tabular-nums font-semibold ${validadosDe(g) ? 'text-[#15803D]' : 'text-omni-muted'}`}>{validadosDe(g)}%</span>
                            <span className="text-right">{g.mapasHomologados ? 'sim' : 'não'}</span>
                            <span className="text-right whitespace-nowrap">{g.mapasGa4 ? 'GA4' : g.mapasLegado ? 'GA3' : '—'}</span>
                            <span className={`text-right tabular-nums ${g.eventosStatus['CORREÇÃO'] ? 'text-[#B91C1C]' : 'text-omni-muted'}`}>{fmt(g.eventosStatus['CORREÇÃO'])}</span>
                          </> : <span className="col-span-5" />}
                        </div>
                      );
                    })}
                    {aberto(k) && lista.length > n && (
                      <button type="button" onClick={() => setQuantos((q) => ({ ...q, [k]: n + MAPAS_POR_VEZ }))} className="block w-full text-left pl-16 py-2 border-t border-omni-line-subtle text-[12.5px] font-semibold text-omni-rubi hover:text-omni-bordo cursor-pointer">
                        Mostrar mais {fmt(Math.min(MAPAS_POR_VEZ, lista.length - n))} de {fmt(lista.length - n)}
                      </button>
                    )}
                  </React.Fragment>
                );
              })}
            </React.Fragment>
          ))}
        </div>
      </div>
      <p className="text-[11.5px] text-omni-muted mt-3">
        Eventos: disparos documentados nos mapas. Validados: % dos eventos com status Validado. 100% homologados: mapas com todas as telas validadas
        {totais.mapas ? ` (${fmt(totais.mapasHomologados)} de ${fmt(totais.mapas)}, ${parte(totais.mapasHomologados, totais.mapas)}%)` : ''}. Clique na pasta para abrir; no nome do produto ou do mapa, para ver o resumo ao lado.
      </p>
      {produto && (
        <ResumoDoProduto key={`${produto.nome}|${produto.sub}`} produto={produto.nome} subInicial={produto.sub}
          mapas={mapas.filter((a) => nomeProduto(a) === produto.nome)}
          onFechar={() => setProduto(null)}
          onAbrirMapa={(a) => { setProduto(null); setResumo(a); }}
          onAbrirPasta={() => {
            const n = produto;
            // Com subproduto escolhido (ou um só), já abre a pasta dele também
            const subs = [...new Set(mapas.filter((a) => nomeProduto(a) === n.nome).map(nomeSub))];
            const sub = n.sub || (subs.length === 1 ? subs[0] : null);
            setProduto(null);
            setAbertos((s) => { const x = new Set(s); x.add(n.nome); if (sub) x.add(`${n.nome}|${sub}`); return x; });
          }} />
      )}
      {resumo && <ResumoDoMapa mapa={resumo} onFechar={() => setResumo(null)} onDetalhes={onOpenMap ? (a) => { setResumo(null); onOpenMap(a); } : undefined} />}
    </div>
  );
};
