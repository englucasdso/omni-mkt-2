import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Download, Link2 } from 'lucide-react';
import { classeBotao } from './Botao';

/**
 * Exportar único (PR 72, Kit de UX): o mesmo botão principal em toda tela que exporta,
 * com o mesmo menu. Cada tela diz o que dá para exportar; "Copiar link desta visão"
 * vem sempre no fim (o endereço da tela, com a visão aberta).
 */
export interface OpcaoExportar {
  id: string;
  rotulo: string;
  detalhe?: string;
  icone?: React.ComponentType<{ className?: string }>;
  acao: () => void;
  desabilitado?: boolean;
}

export const BotaoExportar: React.FC<{ opcoes: OpcaoExportar[]; desabilitado?: boolean; rotulo?: string }> = ({ opcoes, desabilitado, rotulo = 'Exportar' }) => {
  const [aberto, setAberto] = useState(false);
  const [cursor, setCursor] = useState(0);
  const [copiado, setCopiado] = useState(false);
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  const copiarLink = async () => {
    try { await navigator.clipboard.writeText(window.location.href); } catch { /* sem permissão: o endereço continua na barra */ }
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2000);
  };
  const itens: OpcaoExportar[] = [
    ...opcoes,
    { id: 'link', rotulo: copiado ? 'Link copiado' : 'Copiar link desta visão', detalhe: 'Para mandar para alguém abrir a mesma tela', icone: copiado ? Check : Link2, acao: copiarLink },
  ];

  useLayoutEffect(() => {
    if (!aberto) return;
    const r = botao.current?.getBoundingClientRect();
    if (r) setPos({ top: r.bottom + 6, right: Math.max(8, window.innerWidth - r.right) });
  }, [aberto]);

  useEffect(() => {
    if (!aberto) return;
    setCursor(0);
    const fora = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!menu.current?.contains(t) && !botao.current?.contains(t)) setAberto(false);
    };
    const rolou = () => setAberto(false);
    document.addEventListener('mousedown', fora);
    window.addEventListener('scroll', rolou, true);
    setTimeout(() => menu.current?.focus(), 0);
    return () => { document.removeEventListener('mousedown', fora); window.removeEventListener('scroll', rolou, true); };
  }, [aberto]);

  const escolher = (o: OpcaoExportar) => {
    if (o.desabilitado) return;
    o.acao();
    if (o.id !== 'link') setAberto(false);
  };

  const teclas = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setCursor((c) => Math.min(itens.length - 1, c + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setCursor((c) => Math.max(0, c - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); escolher(itens[cursor]); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setAberto(false); botao.current?.focus(); }
    else if (e.key === 'Tab') setAberto(false);
  };

  return (
    <>
      <button ref={botao} type="button" disabled={desabilitado} aria-haspopup="menu" aria-expanded={aberto}
        onClick={() => setAberto((v) => !v)} className={`${classeBotao('primario')} omni-botao-exportar`}>
        <Download className="w-4 h-4" aria-hidden="true" />
        {rotulo}
        <ChevronDown className={`w-3.5 h-3.5 transition-transform ${aberto ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {aberto && pos && createPortal(
        <div ref={menu} role="menu" tabIndex={-1} aria-label={rotulo} onKeyDown={teclas}
          className="fixed z-[80] w-[300px] rounded-xl bg-white border border-black/[0.06] shadow-[0_12px_40px_rgba(0,0,0,.14)] py-1.5 outline-none"
          style={{ top: pos.top, right: pos.right }}>
          {itens.map((o, i) => {
            const Icone = o.icone || Download;
            return (
              <React.Fragment key={o.id}>
                {o.id === 'link' && itens.length > 1 && <div className="my-1.5 h-px bg-omni-line mx-3" role="separator" />}
                <button type="button" role="menuitem" aria-disabled={o.desabilitado} onMouseEnter={() => setCursor(i)} onClick={() => escolher(o)}
                  className={`w-full flex items-start gap-3 px-3.5 py-2.5 text-left cursor-pointer ${i === cursor ? 'bg-[rgba(118,118,128,0.10)]' : ''} ${o.desabilitado ? 'opacity-45 cursor-not-allowed' : ''}`}>
                  <Icone className={`w-4 h-4 mt-0.5 shrink-0 ${o.id === 'link' && copiado ? 'text-[#16A34A]' : 'text-[#A30B2B]'}`} />
                  <span className="min-w-0">
                    <span className="block text-[13px] font-semibold text-omni-ink">{o.rotulo}</span>
                    {o.detalhe && <span className="block text-[12px] text-omni-muted leading-snug">{o.detalhe}</span>}
                  </span>
                </button>
              </React.Fragment>
            );
          })}
        </div>,
        document.body,
      )}
    </>
  );
};
