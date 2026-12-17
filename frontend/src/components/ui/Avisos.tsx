import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { getActiveWorkspaceId } from '../../services/workspace';

/**
 * Avisos do OMNI (PR 75, Kit de UX):
 * - Aviso: caixa na própria tela, de 4 tipos, sempre dizendo o que fazer (e com o botão da ação).
 * - Toast: confirmação de uma ação da pessoa; some em 4 s, com "Desfazer" quando der.
 * - BannerFino: faixa de 36 px no topo para o que roda sozinho (sincronizações automáticas);
 *   some em ~8 s ou no X, sem pop-up e sem bloquear nada.
 */
export type TipoAviso = 'sucesso' | 'info' | 'atencao' | 'erro';

const ESTILO: Record<TipoAviso, { fundo: string; borda: string; texto: string; icone: React.ComponentType<{ className?: string }>; cor: string }> = {
  sucesso: { fundo: '#F0FDF4', borda: '#BBF7D0', texto: '#14532D', icone: CheckCircle2, cor: '#16A34A' },
  info: { fundo: '#EFF6FF', borda: '#BFDBFE', texto: '#1E3A8A', icone: Info, cor: '#2563EB' },
  atencao: { fundo: '#FFFBEB', borda: '#FDE68A', texto: '#78350F', icone: AlertTriangle, cor: '#D97706' },
  erro: { fundo: '#FEF2F2', borda: '#FECACA', texto: '#7F1D1D', icone: XCircle, cor: '#DC2626' },
};

export const Aviso: React.FC<{
  tipo: TipoAviso;
  titulo?: React.ReactNode;
  children?: React.ReactNode;
  acao?: { rotulo: string; onClick: () => void };
  onFechar?: () => void;
  className?: string;
}> = ({ tipo, titulo, children, acao, onFechar, className = '' }) => {
  const e = ESTILO[tipo];
  const Icone = e.icone;
  return (
    <div role={tipo === 'erro' ? 'alert' : 'status'} className={`flex items-start gap-3 rounded-xl px-4 py-3 ${className}`}
      style={{ background: e.fundo, boxShadow: `inset 0 0 0 1px ${e.borda}`, color: e.texto }}>
      <span style={{ color: e.cor }} className="mt-0.5"><Icone className="w-[18px] h-[18px] shrink-0" /></span>
      <div className="flex-1 min-w-0 text-[13px] leading-relaxed">
        {titulo && <p className="font-semibold">{titulo}</p>}
        {children && <div className={titulo ? 'mt-0.5 opacity-90' : ''}>{children}</div>}
      </div>
      {acao && (
        <button type="button" onClick={acao.onClick}
          className="shrink-0 h-8 px-3.5 rounded-full text-[12.5px] font-semibold bg-white cursor-pointer hover:opacity-90" style={{ color: e.texto, boxShadow: `inset 0 0 0 1px ${e.borda}` }}>
          {acao.rotulo}
        </button>
      )}
      {onFechar && (
        <button type="button" onClick={onFechar} aria-label="Fechar aviso" className="shrink-0 w-7 h-7 rounded-full flex items-center justify-center hover:bg-black/5 cursor-pointer">
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
};

// -------------------------------------------------------------
// Toast
// -------------------------------------------------------------
interface ToastItem { id: number; tipo: TipoAviso; texto: string; desfazer?: () => void }
let toasts: ToastItem[] = [];
let proximoId = 0;
const ouvintes = new Set<() => void>();
const emitir = () => ouvintes.forEach((f) => f());
const assinar = (f: () => void) => { ouvintes.add(f); return () => { ouvintes.delete(f); }; };
const lerToasts = () => toasts;

/** Confirma uma ação da pessoa. Ex.: avisar('Acesso liberado para ana@…') */
export function avisar(texto: string, opcoes: { tipo?: TipoAviso; desfazer?: () => void } = {}) {
  const id = ++proximoId;
  toasts = [...toasts.slice(-2), { id, tipo: opcoes.tipo || 'sucesso', texto, desfazer: opcoes.desfazer }];
  emitir();
  setTimeout(() => fecharToast(id), opcoes.desfazer ? 6000 : 4000);
}
function fecharToast(id: number) {
  toasts = toasts.filter((t) => t.id !== id);
  emitir();
}

export const Toasts: React.FC = () => {
  const lista = useSyncExternalStore(assinar, lerToasts);
  return (
    <div className="fixed z-[120] bottom-6 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 pointer-events-none" aria-live="polite">
      <AnimatePresence>
        {lista.map((t) => {
          const e = ESTILO[t.tipo];
          const Icone = e.icone;
          return (
            <motion.div key={t.id} initial={{ opacity: 0, y: 12, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8 }}
              transition={{ duration: 0.2 }} role="status"
              className="pointer-events-auto flex items-center gap-3 min-w-[260px] max-w-[520px] rounded-full bg-[#1C1C1E] text-white pl-4 pr-2 py-2 shadow-[0_12px_32px_rgba(0,0,0,.25)]">
              <span style={{ color: t.tipo === 'sucesso' ? '#4ADE80' : e.cor }}><Icone className="w-4 h-4" /></span>
              <span className="flex-1 text-[13px]">{t.texto}</span>
              {t.desfazer && (
                <button type="button" onClick={() => { t.desfazer!(); fecharToast(t.id); }} className="h-7 px-3 rounded-full text-[12.5px] font-semibold text-white bg-white/15 hover:bg-white/25 cursor-pointer">Desfazer</button>
              )}
              <button type="button" onClick={() => fecharToast(t.id)} aria-label="Fechar" className="w-7 h-7 rounded-full flex items-center justify-center text-white/70 hover:text-white hover:bg-white/10 cursor-pointer">
                <X className="w-3.5 h-3.5" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
};

// -------------------------------------------------------------
// Banner fino (o que roda sozinho)
// -------------------------------------------------------------
interface Evento { chave: string; tipo: 'sucesso' | 'atencao'; texto: string }
const CHAVE_VISTOS = 'omni:banners-vistos';
const lerVistos = (): string[] => { try { return JSON.parse(localStorage.getItem(CHAVE_VISTOS) || '[]'); } catch { return []; } };
const marcarVisto = (k: string) => { try { localStorage.setItem(CHAVE_VISTOS, JSON.stringify([...lerVistos().slice(-30), k])); } catch { /* só nesta aba */ } };
const hora = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const RECENTE_MS = 12 * 3600 * 1000;

async function eventosNovos(): Promise<Evento[]> {
  const out: Evento[] = [];
  const agora = Date.now();
  try {
    const r = await fetch(`/api/sync-permission?workspace=${encodeURIComponent(getActiveWorkspaceId())}`);
    const u = r.ok ? (await r.json())?.automatica?.ultima : null;
    if (u?.em && agora - Date.parse(u.em) < RECENTE_MS) {
      const espacos = (u.resultados || []).map((x: any) => x.espaco).join(', ');
      out.push(u.ok
        ? { chave: `c:${u.em}`, tipo: 'sucesso', texto: `Sincronização automática concluída · Confluence (${espacos}) às ${hora(u.em)}` }
        : { chave: `c:${u.em}`, tipo: 'atencao', texto: `A atualização automática do Confluence das ${u.horario} não terminou: ${(u.resultados || []).find((x: any) => !x.ok)?.mensagem || 'veja em Fontes'}` });
    }
  } catch { /* sem rede: tenta na próxima */ }
  try {
    const r = await fetch('/api/governanca/sincronizacao');
    const s = r.ok ? await r.json() : null;
    if (s && !s.rodando && s.origem === 'automatica' && s.fim && agora - Date.parse(s.fim) < RECENTE_MS) {
      out.push(s.erro || s.avisoAutomatica
        ? { chave: `g:${s.fim}`, tipo: 'atencao', texto: `A leitura automática do GA4 e GTM não terminou: ${s.avisoAutomatica || s.erro}` }
        : { chave: `g:${s.fim}`, tipo: 'sucesso', texto: `Sincronização automática concluída · GA4 e GTM às ${hora(s.fim)}` });
    }
  } catch { /* idem */ }
  const vistos = new Set(lerVistos());
  return out.filter((e) => !vistos.has(e.chave));
}

export const BannerFino: React.FC = () => {
  const [atual, setAtual] = useState<Evento | null>(null);
  const fila = useRef<Evento[]>([]);
  const DURACAO = 8000;

  useEffect(() => {
    let vivo = true;
    const olhar = async () => {
      const novos = await eventosNovos();
      if (!vivo || !novos.length) return;
      const ja = new Set([...fila.current.map((e) => e.chave), atual?.chave]);
      fila.current.push(...novos.filter((e) => !ja.has(e.chave)));
      setAtual((a) => a || fila.current.shift() || null);
    };
    olhar();
    const t = setInterval(olhar, 60000);
    return () => { vivo = false; clearInterval(t); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!atual) return;
    marcarVisto(atual.chave);
    // Aviso de problema não some sozinho: fica até a pessoa fechar
    if (atual.tipo === 'atencao') return;
    const t = setTimeout(() => setAtual(fila.current.shift() || null), DURACAO);
    return () => clearTimeout(t);
  }, [atual]);

  const e = atual ? ESTILO[atual.tipo] : null;
  return (
    <AnimatePresence>
      {atual && e && (
        <motion.div key={atual.chave} initial={{ height: 0, opacity: 0 }} animate={{ height: 36, opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.2 }}
          role="status" className="relative overflow-hidden shrink-0" style={{ background: e.fundo, color: e.texto, boxShadow: `inset 0 -1px 0 ${e.borda}` }}>
          <div className="h-9 flex items-center gap-2.5 px-6 sm:px-10 text-[12.5px]">
            <span style={{ color: e.cor }}>{React.createElement(e.icone, { className: 'w-4 h-4' })}</span>
            <span className="flex-1 truncate font-medium">{atual.texto}</span>
            <button type="button" onClick={() => setAtual(fila.current.shift() || null)} aria-label="Fechar aviso" className="w-6 h-6 rounded-full flex items-center justify-center hover:bg-black/5 cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          {atual.tipo === 'sucesso' && (
            <motion.span className="absolute left-0 bottom-0 h-[2px]" style={{ background: e.cor }} initial={{ width: '100%' }} animate={{ width: '0%' }} transition={{ duration: DURACAO / 1000, ease: 'linear' }} />
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
};
