/**
 * PR 85: Mapas › Produtos (visão principal de Mapas). Os mapas organizados como pastas:
 * produto › subproduto › mapa, com Eventos, Validados, 100% homologados, Em GA4 e Em correção em cada nível.
 * Clicando no nome do mapa, abre o resumo ao lado (Visualizar mapa e Abrir no Confluence).
 * Substitui a antiga aba Painel › Produtos (ideia do Rafael: formato de pasta).
 */
import React, { useMemo, useState } from 'react';
import { ExternalLink, FileText, Folder, FolderOpen, X } from 'lucide-react';
import type { Artifact } from '../types';
import { PageHeader } from './PageHeader';
import { totaisDoRelatorio, ga4De, parte, validadosDe, type GrupoRelatorio } from '../domain/insights/relatorio';
import { normalizarStatus } from '../utils/statusUtils';
import { getActiveWorkspaceId } from '../services/workspace';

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

export const ProdutosPastasView: React.FC<{ artifacts: Artifact[]; busca?: string; onOpenMap?: (a: Artifact) => void }> = ({ artifacts, busca = '', onOpenMap }) => {
  const [abertos, setAbertos] = useState<Set<string>>(() => new Set());
  const [quantos, setQuantos] = useState<Record<string, number>>({});
  const [resumo, setResumo] = useState<Artifact | null>(null);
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
              <button type="button" aria-expanded={aberto(p.nome)} onClick={() => alternar(p.nome)} className={`${COLUNAS} w-full text-left px-3.5 py-2.5 border-t border-omni-line-subtle hover:bg-[#FAFBFC] cursor-pointer`}>
                <span className="flex items-center gap-2.5 font-semibold min-w-0">{aberto(p.nome) ? <FolderOpen className="w-[18px] h-[18px] text-omni-bordo shrink-0" /> : <Folder className="w-[18px] h-[18px] text-[#8A919C] shrink-0" />}<span className="truncate">{p.nome}</span></span>
                <Numeros g={p} />
              </button>
              {aberto(p.nome) && (p.subgrupos || []).map((s) => {
                const k = `${p.nome}|${s.nome}`;
                const lista = mapasDe.get(k) || [];
                const n = quantos[k] || MAPAS_POR_VEZ;
                return (
                  <React.Fragment key={k}>
                    <button type="button" aria-expanded={aberto(k)} onClick={() => alternar(k)} className={`${COLUNAS} w-full text-left pl-10 pr-3.5 py-2.5 border-t border-omni-line-subtle hover:bg-[#FAFBFC] cursor-pointer`}>
                      <span className="flex items-center gap-2.5 font-semibold min-w-0">{aberto(k) ? <FolderOpen className="w-[18px] h-[18px] text-omni-bordo shrink-0" /> : <Folder className="w-[18px] h-[18px] text-[#8A919C] shrink-0" />}<span className="truncate">{s.nome}</span></span>
                      <Numeros g={s} />
                    </button>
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
        {totais.mapas ? ` (${fmt(totais.mapasHomologados)} de ${fmt(totais.mapas)}, ${parte(totais.mapasHomologados, totais.mapas)}%)` : ''}. Clique na pasta para abrir; no nome do mapa, para ver o resumo ao lado.
      </p>
      {resumo && <ResumoDoMapa mapa={resumo} onFechar={() => setResumo(null)} onDetalhes={onOpenMap ? (a) => { setResumo(null); onOpenMap(a); } : undefined} />}
    </div>
  );
};
