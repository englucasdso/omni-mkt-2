import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, CheckCircle2, Loader2, X } from 'lucide-react';

/**
 * PR 86: o aviso do canto inferior direito é o ÚNICO lugar das atualizações (a faixa do topo saiu).
 * Mostra o Confluence e o GA4/GTM, tanto o que o admin mandou rodar quanto a automática:
 * etapa, percentual, "x de y", quanto falta e, no fim, o resumo.
 * Pergunta ao servidor a cada 1,5 s enquanto algo roda (a cada 20 s quando não) e
 * nunca espera uma resposta antiga: cada pergunta tem 4 s e não segura a próxima.
 */
export const EVENTO_ATUALIZACAO = 'omni:atualizacao-iniciada';
export const avisarAtualizacaoIniciada = () => window.dispatchEvent(new Event(EVENTO_ATUALIZACAO));

interface StatusConfluence {
  active?: boolean; isCollecting?: boolean; phase?: string; message?: string;
  processed?: number; total?: number; percentage?: number; failed?: number; encontradas?: number;
  currentItem?: string; origem?: 'manual' | 'automatica'; iniciadoEm?: string | null; terminadoEm?: string | null;
  error?: string | null; workspace?: { name?: string } | null;
}
interface StatusGoogle { rodando: boolean; origem: 'manual' | 'automatica' | null; feitos: number; total: number; falhas?: unknown[]; inicio: string | null; fim: string | null; erro: string | null }

interface Cartao {
  chave: string;
  estado: 'rodando' | 'ok' | 'erro';
  titulo: string;
  etapa: string;
  linha?: string;
  rodape?: string;
  /** null: sem total ainda (barra parada, sem %) */
  pct: number | null;
  podeCancelar?: boolean;
}

const VISTOS = 'omni:atualizacoes-vistas';
const lerVistos = (): string[] => { try { return JSON.parse(localStorage.getItem(VISTOS) || '[]'); } catch { return []; } };
const marcarVisto = (k: string) => { try { localStorage.setItem(VISTOS, JSON.stringify([...lerVistos().slice(-30), k])); } catch { /* só nesta aba */ } };
const RECENTE_MS = 3 * 60 * 1000;
const fmt = (n: number) => n.toLocaleString('pt-BR');
const duracao = (ms: number) => { const min = Math.round(ms / 60000); return min < 1 ? 'menos de 1 min' : `${min} min`; };

async function perguntar<T>(url: string): Promise<T | null> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 4000);
  try {
    // priority: o navegador põe esta pergunta na frente das leituras pesadas (inventário, GA4)
    const r = await fetch(url, { cache: 'no-store', signal: ctl.signal, priority: 'high' } as RequestInit);
    return r.ok ? ((await r.json()) as T) : null;
  } catch { return null; } finally { clearTimeout(t); }
}

/** Ritmo observado: guarda o primeiro ponto de cada fase para estimar quanto falta */
type Ritmo = Map<string, { t: number; feitos: number }>;
function falta(ritmo: Ritmo, chave: string, feitos: number, total: number): string {
  const agora = Date.now();
  const ini = ritmo.get(chave);
  if (!ini || feitos < ini.feitos) { ritmo.set(chave, { t: agora, feitos }); return ''; }
  const passou = agora - ini.t;
  const andou = feitos - ini.feitos;
  if (passou < 15000 || andou < 3 || feitos >= total) return '';
  const min = Math.ceil(((total - feitos) * passou) / andou / 60000);
  return min <= 1 ? 'falta menos de 1 min' : `faltam uns ${min} min`;
}

function cartaoDoConfluence(s: StatusConfluence, ritmo: Ritmo, admin: boolean): Cartao | null {
  const espaco = s.workspace?.name ? ` · ${s.workspace.name}` : '';
  const auto = s.origem === 'automatica';
  const rodando = Boolean(s.isCollecting || s.active);
  if (rodando) {
    const titulo = `${auto ? 'Atualização automática' : 'Atualizando Confluence'}${espaco}`;
    const base = { chave: 'c', estado: 'rodando' as const, titulo, podeCancelar: admin };
    const total = s.total || 0;
    const feitos = s.processed || 0;
    switch (s.phase) {
      case 'discovering_tree':
        return { ...base, etapa: 'Etapa 2 de 4 · Mapeando a árvore', linha: s.encontradas ? `${fmt(s.encontradas)} páginas encontradas até agora` : 'Procurando as páginas…', rodape: 'O total aparece quando a árvore terminar.', pct: null };
      case 'reading_details': {
        const f = total ? falta(ritmo, `c:${s.iniciadoEm}`, feitos, total) : '';
        return { ...base, etapa: 'Etapa 3 de 4 · Lendo os mapas', linha: total ? `${fmt(feitos)} de ${fmt(total)} páginas${f ? ` · ${f}` : ''}` : 'Começando…', rodape: s.currentItem ? `Agora: ${s.currentItem}` : undefined, pct: total ? Math.min(99, Math.round((feitos / total) * 100)) : null };
      }
      case 'downloading_prints':
        return { ...base, etapa: 'Etapa 4 de 4 · Baixando os prints', linha: (s.message || '').replace(/^Baixando prints das telas\s*/i, '').replace(/[().]/g, '').trim() || 'Os mapas já foram salvos.', pct: 99 };
      default:
        return { ...base, etapa: 'Etapa 1 de 4 · Conferindo o login', linha: s.iniciadoEm ? `Começou às ${new Date(s.iniciadoEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : undefined, pct: null };
    }
  }
  if (!s.terminadoEm || Date.now() - Date.parse(s.terminadoEm) > RECENTE_MS) return null;
  const chave = `c:${s.terminadoEm}`;
  if (s.phase === 'error' && /cancelad[ao] pelo usu/i.test(String(s.error || s.message))) {
    return { chave, estado: 'erro', titulo: `Atualização do Confluence${espaco} cancelada`, etapa: 'Os dados de antes continuam valendo.', pct: null };
  }
  if (s.phase === 'error') {
    return { chave, estado: 'erro', titulo: `${auto ? 'A atualização automática' : 'A atualização'} do Confluence${espaco} não terminou`, etapa: String(s.error || s.message || 'Falha na leitura.').split('\n')[0], linha: 'Os dados de antes continuam valendo.', pct: null };
  }
  const tempo = s.iniciadoEm ? ` em ${duracao(Date.parse(s.terminadoEm) - Date.parse(s.iniciadoEm))}` : '';
  return { chave, estado: 'ok', titulo: `Confluence${espaco} atualizado`, etapa: `${fmt(s.total || s.processed || 0)} páginas lidas${tempo}`, linha: s.failed ? `${fmt(s.failed)} com falha · ver em Fontes` : auto ? 'Atualização automática' : undefined, pct: null };
}

function cartaoDoGoogle(g: StatusGoogle, ritmo: Ritmo): Cartao | null {
  const auto = g.origem === 'automatica';
  if (g.rodando) {
    const f = g.total ? falta(ritmo, `g:${g.inicio}`, g.feitos, g.total) : '';
    return {
      chave: 'g', estado: 'rodando', titulo: auto ? 'Atualização automática · GA4 e GTM' : 'Atualizando GA4 e GTM',
      etapa: 'Lendo as propriedades e os contêineres', linha: g.total ? `${fmt(g.feitos)} de ${fmt(g.total)}${f ? ` · ${f}` : ''}` : 'Começando…',
      pct: g.total ? Math.min(99, Math.round((g.feitos / g.total) * 100)) : null,
    };
  }
  if (!g.fim || Date.now() - Date.parse(g.fim) > RECENTE_MS) return null;
  const chave = `g:${g.fim}`;
  if (g.erro) return { chave, estado: 'erro', titulo: 'A atualização do GA4 e GTM não terminou', etapa: g.erro.split('\n')[0], linha: 'Os dados de antes continuam valendo.', pct: null };
  const falhas = Array.isArray(g.falhas) ? g.falhas.length : 0;
  const tempo = g.inicio ? ` em ${duracao(Date.parse(g.fim) - Date.parse(g.inicio))}` : '';
  return { chave, estado: 'ok', titulo: 'GA4 e GTM atualizados', etapa: `${fmt(g.total)} propriedades e contêineres lidos${tempo}`, linha: falhas ? `${fmt(falhas)} com falha · ver em Fontes` : auto ? 'Atualização automática' : undefined, pct: null };
}

const CartaoUi: React.FC<{ c: Cartao; onFechar: () => void; onCancelar?: () => void }> = ({ c, onFechar, onCancelar }) => (
  <motion.div layout initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 24 }}
    role={c.estado === 'erro' ? 'alert' : 'status'} aria-live="polite"
    className="w-[340px] max-w-[calc(100vw-32px)] bg-white border border-omni-line rounded-2xl shadow-[0_18px_40px_-18px_rgba(0,0,0,0.35)] px-4 py-3.5">
    <div className="flex items-start gap-3">
      <span className="w-[34px] h-[34px] rounded-full bg-[#F7F7F8] flex items-center justify-center shrink-0">
        {c.estado === 'rodando' && <Loader2 className="w-[18px] h-[18px] text-omni-bordo animate-spin" aria-hidden="true" />}
        {c.estado === 'ok' && <CheckCircle2 className="w-[18px] h-[18px] text-[#1F8A55]" aria-hidden="true" />}
        {c.estado === 'erro' && <AlertTriangle className="w-[18px] h-[18px] text-[#B91C1C]" aria-hidden="true" />}
      </span>
      <div className="flex-1 min-w-0">
        <div className="flex items-start justify-between gap-2">
          <p className="text-[14px] font-semibold text-omni-ink leading-snug">{c.titulo}</p>
          {c.pct !== null && c.estado === 'rodando' && <b className="text-[15px] text-omni-ink tabular-nums shrink-0">{c.pct}%</b>}
          {c.estado !== 'rodando' && (
            <button type="button" onClick={onFechar} aria-label="Fechar aviso" className="p-0.5 -mr-1 rounded-full text-[#9AA1AD] hover:text-omni-ink cursor-pointer"><X className="w-4 h-4" /></button>
          )}
        </div>
        <p className="text-[12.5px] text-omni-ink mt-0.5">{c.etapa}</p>
        {c.linha && <p className="text-[12px] text-omni-muted mt-px tabular-nums">{c.linha}</p>}
      </div>
    </div>
    {c.estado === 'rodando' && c.pct !== null && (
      <div className="h-1.5 rounded-full bg-[#F1E4E6] mt-2.5 overflow-hidden">
        <div className="h-full rounded-full bg-omni-bordo transition-[width] duration-500" style={{ width: `${c.pct}%` }} />
      </div>
    )}
    {c.rodape && <p className="text-[11.5px] text-omni-muted mt-2 truncate">{c.rodape}</p>}
    {c.estado === 'rodando' && onCancelar && (
      <button type="button" onClick={onCancelar} className="mt-2 text-[12px] text-omni-muted hover:text-[#B91C1C] cursor-pointer">Cancelar</button>
    )}
  </motion.div>
);

export const AvisoDeAtualizacao: React.FC<{ admin: boolean; onConfluenceConcluido?: () => void }> = ({ admin, onConfluenceConcluido }) => {
  const [cartoes, setCartoes] = useState<Cartao[]>([]);
  const ritmo = useRef<Ritmo>(new Map());
  const rodandoAntes = useRef(false);
  const concluido = useRef(onConfluenceConcluido);
  concluido.current = onConfluenceConcluido;

  useEffect(() => {
    let vivo = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let rapidoAte = 0;
    const olhar = async () => {
      const [c, g] = await Promise.all([perguntar<StatusConfluence>('/api/sync-status'), perguntar<StatusGoogle>('/api/governanca/sincronizacao')]);
      if (!vivo) return;
      const vistos = new Set(lerVistos());
      const lista = [c && cartaoDoConfluence(c, ritmo.current, admin), g && cartaoDoGoogle(g, ritmo.current)]
        .filter((x): x is Cartao => Boolean(x) && !vistos.has(x!.chave));
      setCartoes(lista);
      const confluenceRodando = Boolean(c && (c.isCollecting || c.active));
      // Terminou uma leitura do Confluence com esta tela aberta: recarrega a base
      if (rodandoAntes.current && !confluenceRodando && c?.phase === 'completed') {
        concluido.current?.();
        window.dispatchEvent(new Event('omni:confluence-atualizado'));
      }
      rodandoAntes.current = confluenceRodando;
      const algoRodando = lista.some((x) => x.estado === 'rodando');
      timer = setTimeout(olhar, algoRodando || Date.now() < rapidoAte ? 1500 : 20000);
    };
    const agora = () => { rapidoAte = Date.now() + 30000; if (timer) clearTimeout(timer); olhar(); };
    window.addEventListener(EVENTO_ATUALIZACAO, agora);
    olhar();
    return () => { vivo = false; if (timer) clearTimeout(timer); window.removeEventListener(EVENTO_ATUALIZACAO, agora); };
  }, [admin]);

  // O resumo do fim some sozinho em 10 s (o erro fica até fechar)
  useEffect(() => {
    const ok = cartoes.filter((c) => c.estado === 'ok');
    if (!ok.length) return;
    const t = setTimeout(() => { ok.forEach((c) => marcarVisto(c.chave)); setCartoes((l) => l.filter((c) => c.estado !== 'ok')); }, 10000);
    return () => clearTimeout(t);
  }, [cartoes.map((c) => `${c.chave}:${c.estado}`).join('|')]); // eslint-disable-line react-hooks/exhaustive-deps

  const fechar = (k: string) => { marcarVisto(k); setCartoes((l) => l.filter((c) => c.chave !== k)); };
  const cancelar = async () => {
    try { await fetch('/api/cancel-inventory', { method: 'POST' }); } catch { /* o próximo olhar mostra o que aconteceu */ }
    avisarAtualizacaoIniciada();
  };

  return (
    <div className="fixed bottom-6 right-6 z-[100] flex flex-col gap-3 items-end pointer-events-none">
      <AnimatePresence>
        {cartoes.map((c) => (
          <div key={c.chave} className="pointer-events-auto">
            <CartaoUi c={c} onFechar={() => fechar(c.chave)} onCancelar={c.chave === 'c' && c.podeCancelar ? cancelar : undefined} />
          </div>
        ))}
      </AnimatePresence>
    </div>
  );
};
