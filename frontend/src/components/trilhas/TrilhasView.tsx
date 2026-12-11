import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowDown, ArrowLeft, ArrowUp, BadgeCheck, BookOpen, Check, Clock, Code2, ExternalLink, Map as MapIcon,
  Pencil, Plus, Shapes, User, X,
} from 'lucide-react';
import type { StandardBlock, StandardDoc } from '../../domain/padroes/types';
import { ControlledDoc, formatShortDate, montarTrilhas, trilhaDoDoc } from '../../domain/documentos/status';
import { describeError, fetchDocuments, fetchStandards, peekDocuments, peekStandards, updateDocument } from '../../services/api';
import { fetchTrilhas, marcarLido, ordenarTrilha, salvarTrilha, type TrilhaMeta } from '../../services/trilhas';
import { Skeleton } from '../Skeleton';
import { Botao } from '../ui/Botao';
import { PageHeader } from '../PageHeader';
import { FileCheck2 } from 'lucide-react';

/**
 * Trilhas: caminhos de leitura pela documentação do time. O texto fica no Confluence,
 * com os autores; aqui a pessoa segue a ordem e marca o que leu. O conteúdo importado
 * pelo extrator serve só de índice (tempo de leitura, seções e busca).
 * Montar e reorganizar: editor ou admin.
 */

const norm = (s: string) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const fmt = (n: number) => n.toLocaleString('pt-BR');

/* ---------- Seções: cor e ícone ---------- */
const SECOES: Record<string, { cor: string; fundo: string; icone: React.ComponentType<{ className?: string; style?: React.CSSProperties }> }> = {
  padroes: { cor: '#2563EB', fundo: '#EEF4FF', icone: Code2 },
  taxonomia: { cor: '#7C3AED', fundo: '#F4EFFF', icone: Shapes },
  mapas: { cor: '#0F766E', fundo: '#E8F6F3', icone: MapIcon },
  homologacao: { cor: '#BE185D', fundo: '#FDF0F6', icone: BadgeCheck },
};
const PALETA = [
  { cor: '#0369A1', fundo: '#E8F4FB' }, { cor: '#4F46E5', fundo: '#EEF0FF' }, { cor: '#9333EA', fundo: '#F6EEFE' }, { cor: '#0E7490', fundo: '#E7F6F9' },
];
function estiloSecao(nome: string) {
  const k = norm(nome).replace(/[^a-z]/g, '');
  if (SECOES[k]) return SECOES[k];
  let h = 0;
  for (const c of k) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return { ...PALETA[h % PALETA.length], icone: BookOpen };
}
const secaoDoDoc = (d: ControlledDoc) => (d.secao || '').trim() || trilhaDoDoc({ trilha: '', tipo: d.tipo });

/* ---------- Conteúdo importado: índice ---------- */
const palavras = (b: StandardBlock): number => {
  const t = b.type === 'list' ? b.items.join(' ') : b.type === 'table' ? b.rows.flat().join(' ') : b.text;
  return String(t || '').split(/\s+/).filter(Boolean).length;
};
const minutosDe = (c: StandardDoc | null) => (c ? Math.max(1, Math.round(c.blocks.reduce((n, b) => n + palavras(b), 0) / 200)) : null);
const secoesDe = (c: StandardDoc | null) => {
  if (!c) return [];
  const hs = c.blocks.filter((b): b is Extract<StandardBlock, { type: 'heading' }> => b.type === 'heading');
  const topo = Math.min(...hs.map((h) => h.level), 9);
  return [...new Set(hs.filter((h) => h.level <= topo + 1).map((h) => h.text.trim()).filter(Boolean))].slice(0, 8);
};
const textoDe = (c: StandardDoc | null) =>
  c ? c.blocks.map((b) => (b.type === 'list' ? b.items.join(' ') : b.type === 'table' ? b.rows.flat().join(' ') : b.text)).join(' ') : '';
const linkDe = (d: ControlledDoc, c: StandardDoc | null) => (d.link && /^https?:/i.test(d.link) ? d.link : c && /^https?:/i.test(c.url) ? c.url : '');

interface Passo { doc: ControlledDoc; conteudo: StandardDoc | null; minutos: number | null; secao: string; secoes: string[]; link: string }

/* ---------- Anel de progresso ---------- */
const Anel: React.FC<{ feito: number; total: number; tamanho?: number; espessura?: number; cor?: string; texto?: boolean }> = ({
  feito, total, tamanho = 62, espessura = 5, cor = '#A3122E', texto = true,
}) => {
  const r = (tamanho - espessura) / 2 - 1;
  const c = 2 * Math.PI * r;
  const f = total ? (c * feito) / total : 0;
  return (
    <svg width={tamanho} height={tamanho} viewBox={`0 0 ${tamanho} ${tamanho}`} className="shrink-0" aria-label={`${feito} de ${total} lidos`}>
      <circle cx={tamanho / 2} cy={tamanho / 2} r={r} fill="none" stroke="#EEF0F3" strokeWidth={espessura} />
      {f > 0 && (
        <circle cx={tamanho / 2} cy={tamanho / 2} r={r} fill="none" stroke={cor} strokeWidth={espessura} strokeLinecap="round"
          strokeDasharray={`${f} ${c}`} transform={`rotate(-90 ${tamanho / 2} ${tamanho / 2})`} />
      )}
      {texto && <text x="50%" y="50%" textAnchor="middle" dominantBaseline="central" fontSize={tamanho / 3.6} fontWeight={700} fill="#1A1D24">{feito}/{total}</text>}
    </svg>
  );
};

export const TrilhasView: React.FC<{ query: string; onOpenDocuments: () => void }> = ({ query, onOpenDocuments }) => {
  const [params, setParams] = useSearchParams();
  const [docs, setDocs] = useState<ControlledDoc[]>(() => (peekDocuments()?.documentos as ControlledDoc[]) || []);
  const [conteudos, setConteudos] = useState<StandardDoc[]>(() => peekStandards() || []);
  const [meta, setMeta] = useState<Record<string, TrilhaMeta>>({});
  const [lidos, setLidos] = useState<Set<string>>(new Set());
  const [podeEditar, setPodeEditar] = useState(false);
  const [carregando, setCarregando] = useState(() => !(peekDocuments() && peekStandards()));
  const [erro, setErro] = useState('');

  const recarregarDocs = useCallback(() => fetchDocuments().then((d) => setDocs(d.documentos as ControlledDoc[])), []);
  useEffect(() => {
    Promise.all([
      fetchDocuments().then((d) => setDocs(d.documentos as ControlledDoc[])),
      fetchStandards().then(setConteudos).catch(() => setConteudos([])),
      fetchTrilhas().then((t) => { setMeta(t.trilhas || {}); setLidos(new Set(t.lidos || [])); setPodeEditar(t.podeEditar); }),
    ]).catch((e) => setErro(describeError(e))).finally(() => setCarregando(false));
  }, []);

  const porConteudo = useMemo(() => new Map(conteudos.map((c) => [c.id, c])), [conteudos]);
  const passoDe = useCallback((d: ControlledDoc): Passo => {
    const c = (d.conteudo_id && porConteudo.get(d.conteudo_id)) || null;
    return { doc: d, conteudo: c, minutos: minutosDe(c), secao: secaoDoDoc(d), secoes: secoesDe(c), link: linkDe(d, c) };
  }, [porConteudo]);

  // Trilhas: as que têm documentos e as criadas ainda vazias; a ordem escolhida primeiro
  const trilhas = useMemo(() => {
    const comDocs = montarTrilhas(docs).filter((t) => t.nome !== 'Outros documentos' || t.docs.length);
    const nomes = new Set(comDocs.map((t) => t.nome));
    const vazias = Object.keys(meta).filter((n) => !nomes.has(n)).map((nome) => ({ nome, docs: [] as ControlledDoc[] }));
    const ordem = (n: string) => meta[n]?.ordem ?? 999;
    return [...comDocs, ...vazias]
      .map((t, i) => ({ ...t, i }))
      .sort((a, b) => ordem(a.nome) - ordem(b.nome) || a.i - b.i)
      .map((t) => ({ nome: t.nome, passos: t.docs.map(passoDe) }));
  }, [docs, meta, passoDe]);

  const nomeAtual = params.get('trilha');
  const trilha = trilhas.find((t) => t.nome === nomeAtual) || null;
  const abrir = (nome: string | null, passo?: string) => {
    const p = new URLSearchParams(params);
    if (nome) p.set('trilha', nome); else p.delete('trilha');
    if (passo) p.set('passo', passo); else p.delete('passo');
    setParams(p, { replace: false });
  };

  const alternarLido = async (id: string, lido: boolean) => {
    const antes = new Set(lidos);
    const depois = new Set(lidos);
    if (lido) depois.add(id); else depois.delete(id);
    setLidos(depois);
    try { setLidos(new Set((await marcarLido(id, lido)).lidos)); } catch { setLidos(antes); }
  };

  if (carregando) {
    return (
      <div className="pt-6 pb-20 space-y-4">
        <Skeleton className="h-8 w-56" /><Skeleton className="h-4 w-[520px] max-w-full" />
        <div className="grid sm:grid-cols-2 gap-4 pt-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[120px] rounded-2xl" />)}</div>
      </div>
    );
  }
  if (erro) return <div className="pt-10 text-sm text-omni-muted">Não foi possível abrir as trilhas: {erro}</div>;

  return trilha
    ? <TrilhaPagina trilha={trilha} meta={meta[trilha.nome]} lidos={lidos} query={query} podeEditar={podeEditar} todos={docs.map(passoDe)}
        passoAtual={params.get('passo')} onPasso={(id) => abrir(trilha.nome, id)} onVoltar={() => abrir(null)}
        onLido={alternarLido} onDocs={setDocs} onMeta={setMeta} onRecarregar={recarregarDocs} />
    : <Inicio trilhas={trilhas} meta={meta} lidos={lidos} query={query} podeEditar={podeEditar} onAbrir={abrir} onMeta={setMeta} onOpenDocuments={onOpenDocuments} />;
};

/* ---------- Início: cada trilha com o anel de progresso ---------- */
const Inicio: React.FC<{
  trilhas: { nome: string; passos: Passo[] }[]; meta: Record<string, TrilhaMeta>; lidos: Set<string>; query: string; podeEditar: boolean;
  onAbrir: (nome: string, passo?: string) => void; onMeta: (m: Record<string, TrilhaMeta>) => void; onOpenDocuments: () => void;
}> = ({ trilhas, meta, lidos, query, podeEditar, onAbrir, onMeta, onOpenDocuments }) => {
  const [nova, setNova] = useState('');
  const termo = norm(query.trim());
  const achados = termo.length < 2 ? [] : trilhas.flatMap((t) => t.passos
    .filter((p) => norm(`${p.doc.titulo} ${p.doc.porque_ler || ''} ${p.secao} ${textoDe(p.conteudo)}`).includes(termo))
    .map((p) => ({ trilha: t.nome, p })));
  const criar = async () => {
    const nome = nova.trim();
    if (!nome) return;
    const r = await salvarTrilha(nome, { ordem: trilhas.length + 1 });
    onMeta(r.trilhas); setNova(''); onAbrir(nome);
  };

  return (
    <div className="pb-20">
      <PageHeader title="Trilhas" caminho={['Conhecimento', 'Trilhas']}
        subtitle="Caminhos de leitura pela documentação do time. Os documentos continuam no Confluence, com os autores de cada um; aqui você segue a ordem e marca o que já leu."
        actions={podeEditar && trilhas.length > 0 ? <Botao icone={FileCheck2} onClick={onOpenDocuments}>Controle de documentos</Botao> : undefined} />

      {termo.length >= 2 && (
        <div className="mt-6 bg-white border border-omni-line rounded-2xl divide-y divide-omni-line-subtle max-w-[1080px]">
          <p className="px-5 py-3 text-xs font-semibold text-omni-muted">{achados.length ? `${fmt(achados.length)} ${achados.length === 1 ? 'documento fala' : 'documentos falam'} de “${query.trim()}”` : `Nenhum documento das trilhas fala de “${query.trim()}”.`}</p>
          {achados.map(({ trilha, p }) => (
            <button key={`${trilha}:${p.doc.id}`} type="button" onClick={() => onAbrir(trilha, p.doc.id)}
              className="w-full text-left px-5 py-3 hover:bg-omni-mist cursor-pointer flex items-center gap-3">
              <span className="text-sm font-semibold text-omni-ink flex-1 min-w-0 truncate">{p.doc.titulo}</span>
              <span className="text-xs text-omni-muted shrink-0">{trilha}</span>
            </button>
          ))}
        </div>
      )}

      {trilhas.length === 0 && (
        <div className="mt-6 max-w-[1080px] bg-white border border-omni-line rounded-2xl p-12 text-center">
          <FileCheck2 className="w-10 h-10 mx-auto text-omni-muted opacity-40" aria-hidden="true" />
          <p className="mt-3 text-sm font-semibold text-omni-ink">Nenhuma trilha ainda.</p>
          <p className="mt-1 text-sm text-omni-muted max-w-md mx-auto">
            {podeEditar
              ? 'As trilhas saem dos documentos cadastrados. Importe as páginas do Confluence em Controle de documentos e elas aparecem aqui.'
              : 'As trilhas aparecem aqui quando os editores do OMNI cadastrarem os documentos.'}
          </p>
          {podeEditar && (
            <div className="mt-5 flex justify-center">
              <Botao tipo="primario" icone={FileCheck2} onClick={onOpenDocuments}>Ir para Controle de documentos</Botao>
            </div>
          )}
        </div>
      )}

      <div className="grid sm:grid-cols-2 gap-4 mt-6 max-w-[1080px]">
        {trilhas.map((t, i) => {
          const feito = t.passos.filter((p) => lidos.has(p.doc.id)).length;
          const total = t.passos.length;
          const cor = [estiloSecao(t.passos[0]?.secao || t.nome).cor, '#A3122E'][i === 0 ? 1 : 0];
          const proximo = t.passos.find((p) => !lidos.has(p.doc.id));
          return (
            <button key={t.nome} type="button" onClick={() => onAbrir(t.nome, proximo?.doc.id)}
              className="text-left bg-white border border-omni-line rounded-2xl p-5 flex items-center gap-4 hover:border-omni-bordo/40 hover:shadow-sm transition cursor-pointer">
              <Anel feito={feito} total={total} tamanho={84} espessura={7} cor={cor} />
              <div className="min-w-0">
                <p className="text-base font-bold text-omni-ink">{t.nome}</p>
                <p className="text-[13px] text-omni-muted mt-0.5">{meta[t.nome]?.descricao || `${fmt(total)} ${total === 1 ? 'documento' : 'documentos'}`}</p>
                <p className={`text-[12.5px] font-semibold mt-2.5 ${feito > 0 && feito < total ? 'text-omni-bordo' : 'text-omni-ink-secondary'}`}>
                  {total === 0 ? 'Sem documentos ainda' : feito === total ? 'Concluída' : feito > 0 ? 'Continuar de onde parou →' : 'Começar →'}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {podeEditar && trilhas.length > 0 && (
        <div className="mt-6 flex items-center gap-2 max-w-[1080px]">
          <input value={nova} onChange={(e) => setNova(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && criar()} placeholder="Nome da nova trilha"
            className="h-9 w-72 px-3 bg-white border border-omni-line rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-omni-rubi/20 focus:border-omni-rubi" />
          <Botao icone={Plus} onClick={criar} disabled={!nova.trim()}>Criar trilha</Botao>
        </div>
      )}
    </div>
  );
};

/* ---------- Uma trilha: linha do tempo (estilo DebugView) + detalhe do passo ---------- */
const TrilhaPagina: React.FC<{
  trilha: { nome: string; passos: Passo[] }; meta?: TrilhaMeta; lidos: Set<string>; query: string; podeEditar: boolean; todos: Passo[];
  passoAtual: string | null; onPasso: (id: string) => void; onVoltar: () => void; onLido: (id: string, lido: boolean) => void;
  onDocs: (d: ControlledDoc[]) => void; onMeta: (m: Record<string, TrilhaMeta>) => void; onRecarregar: () => Promise<void>;
}> = ({ trilha, meta, lidos, query, podeEditar, todos, passoAtual, onPasso, onVoltar, onLido, onDocs, onMeta, onRecarregar }) => {
  const [editando, setEditando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const { passos } = trilha;
  const atual = passos.find((p) => p.doc.id === passoAtual) || passos.find((p) => !lidos.has(p.doc.id)) || passos[0] || null;
  const feito = passos.filter((p) => lidos.has(p.doc.id)).length;
  const totalMin = passos.reduce((n, p) => n + (p.minutos || 0), 0);
  const termo = norm(query.trim());
  const bate = (p: Passo) => termo.length < 2 || norm(`${p.doc.titulo} ${p.doc.porque_ler || ''} ${p.secao} ${textoDe(p.conteudo)}`).includes(termo);
  const secoes = [...new Set(passos.map((p) => p.secao))];
  // Tempo acumulado, como no DebugView; se algum documento não tem conteúdo importado, mostra o número do passo
  const comTempo = passos.length > 0 && passos.every((p) => p.minutos !== null);
  const acumulado = passos.map((_, i) => passos.slice(0, i).reduce((n, p) => n + (p.minutos || 0), 0));

  const reordenar = async (ids: string[]) => {
    setSalvando(true); setErro('');
    try { const r = await ordenarTrilha(trilha.nome, ids); onDocs(r.documentos as ControlledDoc[]); }
    catch (e: any) { setErro(e?.message || 'Não foi possível salvar.'); }
    finally { setSalvando(false); }
  };
  const mover = (i: number, d: -1 | 1) => {
    const ids = passos.map((p) => p.doc.id);
    const j = i + d;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    reordenar(ids);
  };
  const fora = todos.filter((p) => !passos.some((q) => q.doc.id === p.doc.id)).sort((a, b) => a.doc.titulo.localeCompare(b.doc.titulo, 'pt-BR'));

  return (
    <div className="pt-6 pb-20">
      <button type="button" onClick={onVoltar} className="text-xs text-omni-muted hover:text-omni-bordo inline-flex items-center gap-1 cursor-pointer"><ArrowLeft className="w-3.5 h-3.5" />Trilhas</button>
      <div className="flex items-center gap-4 mt-2">
        <Anel feito={feito} total={passos.length} />
        <div className="min-w-0 flex-1">
          <h1 className="text-[28px] font-heading font-bold text-omni-ink leading-tight">{trilha.nome}</h1>
          <p className="text-[13px] text-omni-muted mt-0.5">
            {fmt(feito)} de {fmt(passos.length)} {passos.length === 1 ? 'passo lido' : 'passos lidos'}{comTempo && totalMin ? ` · cerca de ${totalMin >= 60 ? `${Math.floor(totalMin / 60)}h${String(totalMin % 60).padStart(2, '0')}` : `${totalMin} min`} no total` : ''}
            {meta?.descricao ? ` · ${meta.descricao}` : ''}
          </p>
        </div>
        {podeEditar && (
          <button type="button" onClick={() => setEditando(!editando)}
            className={`h-9 px-3.5 rounded-lg text-sm font-semibold inline-flex items-center gap-1.5 border cursor-pointer ${editando ? 'bg-omni-ink text-white border-omni-ink' : 'bg-white text-omni-ink border-omni-line hover:bg-omni-mist'}`}>
            {editando ? <><Check className="w-4 h-4" />Concluir</> : <><Pencil className="w-4 h-4" />Organizar trilha</>}
          </button>
        )}
      </div>

      {editando && (
        <DescricaoTrilha nome={trilha.nome} descricao={meta?.descricao || ''} onMeta={onMeta} />
      )}

      {secoes.length > 0 && (
        <div className="flex flex-wrap gap-4 mt-4">
          {secoes.map((s) => (
            <span key={s} className="inline-flex items-center gap-1.5 text-xs text-omni-ink-secondary"><span className="w-2.5 h-2.5 rounded-full" style={{ background: estiloSecao(s).cor }} />{s}</span>
          ))}
          {termo.length >= 2 && <span className="text-xs text-omni-muted ml-auto">{fmt(passos.filter(bate).length)} de {fmt(passos.length)} passos falam de “{query.trim()}”</span>}
        </div>
      )}
      {erro && <p className="mt-3 text-sm text-[#B45309]">{erro}</p>}

      {passos.length === 0 ? (
        <p className="mt-8 text-sm text-omni-muted">{podeEditar ? 'Trilha vazia. Use “Organizar trilha” para colocar os documentos.' : 'Esta trilha ainda não tem documentos.'}</p>
      ) : (
        <div className="flex flex-wrap gap-7 mt-4 items-start">
          {/* Linha do tempo */}
          <ol className="relative flex-[1_1_460px] max-w-[540px]">
            <span className="absolute left-[82px] top-8 bottom-8 w-0.5 bg-omni-line" aria-hidden="true" />
            {passos.map((p, i) => {
              const est = estiloSecao(p.secao);
              const Icone = est.icone;
              const lido = lidos.has(p.doc.id);
              const ativo = atual?.doc.id === p.doc.id;
              return (
                <li key={p.doc.id} className={`relative flex items-center gap-3.5 h-[66px] ${bate(p) ? '' : 'opacity-35'}`}>
                  <span className="w-[46px] text-right text-[11.5px] text-omni-muted tabular-nums">{comTempo ? `${acumulado[i]} min` : `Passo ${i + 1}`}</span>
                  <span className="w-11 flex justify-center relative z-[1]">
                    <span className="rounded-full flex items-center justify-center transition-all"
                      style={{ width: ativo ? 40 : 34, height: ativo ? 40 : 34, background: lido || ativo ? est.cor : est.fundo, boxShadow: ativo ? `0 0 0 5px ${est.fundo}` : undefined }}>
                      {lido ? <Check className="w-4 h-4 text-white" strokeWidth={3} /> : <Icone className="w-4 h-4" style={{ color: ativo ? '#fff' : est.cor }} />}
                    </span>
                  </span>
                  <button type="button" onClick={() => onPasso(p.doc.id)} aria-current={ativo ? 'step' : undefined}
                    className="flex-1 min-w-0 h-[46px] rounded-full bg-white flex items-center gap-2.5 px-4 text-left border cursor-pointer hover:shadow-sm"
                    style={{ borderColor: ativo ? est.cor : '#EEF0F3' }}>
                    <span className={`text-[13.5px] truncate ${ativo ? 'font-bold text-omni-ink' : lido ? 'text-omni-muted' : 'font-medium text-omni-ink'}`}>{p.doc.titulo}</span>
                    {p.minutos !== null && <span className="ml-auto shrink-0 text-xs text-omni-muted">{p.minutos} min</span>}
                  </button>
                  {editando && (
                    <span className="flex flex-col shrink-0">
                      <button type="button" disabled={salvando || i === 0} onClick={() => mover(i, -1)} aria-label="Subir" className="p-0.5 text-omni-muted hover:text-omni-ink disabled:opacity-30 cursor-pointer"><ArrowUp className="w-3.5 h-3.5" /></button>
                      <button type="button" disabled={salvando || i === passos.length - 1} onClick={() => mover(i, 1)} aria-label="Descer" className="p-0.5 text-omni-muted hover:text-omni-ink disabled:opacity-30 cursor-pointer"><ArrowDown className="w-3.5 h-3.5" /></button>
                    </span>
                  )}
                  {editando && (
                    <button type="button" disabled={salvando} onClick={() => reordenar(passos.filter((q) => q.doc.id !== p.doc.id).map((q) => q.doc.id))}
                      aria-label="Tirar da trilha" title="Tirar da trilha" className="p-1 rounded text-omni-muted hover:text-omni-bordo hover:bg-omni-mist cursor-pointer shrink-0"><X className="w-3.5 h-3.5" /></button>
                  )}
                </li>
              );
            })}
            {editando && fora.length > 0 && (
              <li className="pl-[104px] pt-2">
                <select value="" disabled={salvando} onChange={(e) => e.target.value && reordenar([...passos.map((p) => p.doc.id), e.target.value])}
                  className="h-9 w-full px-2.5 bg-white border border-dashed border-omni-line rounded-full text-[13px] text-omni-ink-secondary cursor-pointer">
                  <option value="">+ Adicionar documento à trilha</option>
                  {fora.map((p) => <option key={p.doc.id} value={p.doc.id}>{p.doc.titulo}{p.doc.trilha ? ` (está em ${p.doc.trilha})` : ''}</option>)}
                </select>
              </li>
            )}
          </ol>

          {/* Detalhe do passo */}
          {atual && (
            <Detalhe key={atual.doc.id} passo={atual} indice={passos.indexOf(atual)} total={passos.length} lido={lidos.has(atual.doc.id)}
              editando={editando} secoesExistentes={[...new Set(todos.map((p) => p.secao))]}
              onLido={(v) => onLido(atual.doc.id, v)} onSalvo={onRecarregar} />
          )}
        </div>
      )}
    </div>
  );
};

const DescricaoTrilha: React.FC<{ nome: string; descricao: string; onMeta: (m: Record<string, TrilhaMeta>) => void }> = ({ nome, descricao, onMeta }) => {
  const [valor, setValor] = useState(descricao);
  const [ok, setOk] = useState(false);
  const salvar = async () => { const r = await salvarTrilha(nome, { descricao: valor }); onMeta(r.trilhas); setOk(true); setTimeout(() => setOk(false), 1500); };
  return (
    <div className="mt-3 flex items-center gap-2 max-w-[720px]">
      <input value={valor} onChange={(e) => setValor(e.target.value)} placeholder="Descrição curta da trilha (aparece no card)"
        className="flex-1 h-9 px-3 bg-white border border-omni-line rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-omni-rubi/20 focus:border-omni-rubi" />
      <button type="button" onClick={salvar} className="h-9 px-3.5 rounded-lg text-sm font-semibold bg-omni-ink text-white cursor-pointer">{ok ? 'Salvo' : 'Salvar'}</button>
    </div>
  );
};

const Detalhe: React.FC<{
  passo: Passo; indice: number; total: number; lido: boolean; editando: boolean; secoesExistentes: string[];
  onLido: (v: boolean) => void; onSalvo: () => Promise<void>;
}> = ({ passo, indice, total, lido, editando, secoesExistentes, onLido, onSalvo }) => {
  const { doc } = passo;
  const est = estiloSecao(passo.secao);
  const Icone = est.icone;
  const autor = doc.dono || doc.revisado_por;
  const [secao, setSecao] = useState(doc.secao || '');
  const [porque, setPorque] = useState(doc.porque_ler || '');
  const [estado, setEstado] = useState('');
  const salvar = async () => {
    setEstado('Salvando...');
    try { await updateDocument(doc.id, { ...doc, secao, porque_ler: porque }); await onSalvo(); setEstado('Salvo'); }
    catch (e: any) { setEstado(e?.message || 'Não foi possível salvar.'); }
  };

  return (
    <section className="flex-[1_1_420px] max-w-[620px] bg-white border border-omni-line rounded-2xl p-6" aria-live="polite">
      <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold px-2.5 py-1 rounded-full" style={{ background: est.fundo, color: est.cor }}>
        <Icone className="w-3 h-3" />{passo.secao} · passo {indice + 1} de {total}
      </span>
      <h2 className="text-[21px] font-bold text-omni-ink mt-2.5 leading-snug">{doc.titulo}</h2>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-omni-muted mt-2">
        {autor && <span className="inline-flex items-center gap-1.5"><User className="w-3.5 h-3.5" />{autor}</span>}
        {passo.minutos !== null && <span className="inline-flex items-center gap-1.5"><Clock className="w-3.5 h-3.5" />cerca de {passo.minutos} min</span>}
        {doc.ultima_revisao && <span>Revisado em {formatShortDate(doc.ultima_revisao)}</span>}
      </div>

      {editando ? (
        <div className="mt-4 space-y-3 rounded-xl border border-dashed border-omni-line p-3.5">
          <label className="block text-xs font-semibold text-omni-ink-secondary">Seção
            <input list="omni-secoes-trilha" value={secao} onChange={(e) => setSecao(e.target.value)} placeholder={passo.secao}
              className="mt-1 w-full h-9 px-3 bg-white border border-omni-line rounded-lg text-sm font-normal focus:outline-none focus:ring-2 focus:ring-omni-rubi/20 focus:border-omni-rubi" />
            <datalist id="omni-secoes-trilha">{['Padrões', 'Taxonomia', 'Mapas', 'Homologação', ...secoesExistentes].filter((v, i, a) => a.indexOf(v) === i).map((s) => <option key={s} value={s} />)}</datalist>
          </label>
          <label className="block text-xs font-semibold text-omni-ink-secondary">Por que ler
            <textarea value={porque} onChange={(e) => setPorque(e.target.value)} rows={3} maxLength={300} placeholder="Uma ou duas linhas: o que a pessoa sai sabendo depois deste passo."
              className="mt-1 w-full px-3 py-2 bg-white border border-omni-line rounded-lg text-sm font-normal focus:outline-none focus:ring-2 focus:ring-omni-rubi/20 focus:border-omni-rubi" />
          </label>
          <div className="flex items-center gap-3">
            <button type="button" onClick={salvar} className="h-9 px-3.5 rounded-lg text-sm font-semibold bg-omni-ink text-white cursor-pointer">Salvar</button>
            {estado && <span className="text-xs text-omni-muted">{estado}</span>}
          </div>
        </div>
      ) : doc.porque_ler ? (
        <p className="text-[13.5px] text-omni-ink-secondary mt-3.5 leading-relaxed">{doc.porque_ler}</p>
      ) : null}

      {passo.secoes.length > 0 && (
        <>
          <p className="text-xs font-semibold text-omni-muted mt-5">O que tem no documento</p>
          <div className="flex flex-wrap gap-1.5 mt-2">
            {passo.secoes.map((s) => <span key={s} className="text-xs text-omni-ink-secondary bg-omni-mist rounded-full px-2.5 py-1">{s}</span>)}
          </div>
        </>
      )}

      <div className="flex flex-wrap gap-2 mt-5">
        {passo.link ? (
          <a href={passo.link} target="_blank" rel="noreferrer" className="h-9 px-3.5 rounded-lg text-sm font-semibold bg-omni-bordo text-white hover:bg-[#8A0F26] inline-flex items-center gap-1.5">
            <BookOpen className="w-4 h-4" />Ler no Confluence<ExternalLink className="w-3.5 h-3.5 opacity-80" />
          </a>
        ) : <span className="h-9 px-3.5 rounded-lg text-sm text-omni-muted bg-omni-mist inline-flex items-center">Sem link do Confluence no cadastro</span>}
        <button type="button" onClick={() => onLido(!lido)}
          className={`h-9 px-3.5 rounded-lg text-sm font-semibold inline-flex items-center gap-1.5 border cursor-pointer ${lido ? 'bg-omni-mist border-omni-line text-omni-ink' : 'bg-white border-omni-line text-omni-ink hover:bg-omni-mist'}`}>
          <Check className="w-4 h-4" />{lido ? 'Lido · desmarcar' : 'Marcar como lido'}
        </button>
      </div>
    </section>
  );
};
