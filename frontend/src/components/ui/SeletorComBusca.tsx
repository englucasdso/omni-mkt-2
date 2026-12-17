import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search } from 'lucide-react';

/**
 * Seletor do OMNI (PR 70, item do Kit de UX): substitui os <select> nativos.
 * - Com mais de 6 opções, abre com a busca já ativa e destaca o trecho que bate.
 * - Mostra a contagem de cada opção quando houver.
 * - Teclado: ↑ ↓ para andar, Enter escolhe, Esc fecha; digitar com o seletor focado já busca.
 * - A lista abre por cima de tudo (não é cortada por cards com overflow escondido).
 */
export interface OpcaoSeletor<T extends string = string> {
  valor: T;
  rotulo: string;
  contagem?: number;
  /** Linha pequena embaixo do rótulo */
  detalhe?: string;
}

const semAcento = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function Destaque({ texto, busca }: { texto: string; busca: string }) {
  if (!busca) return <>{texto}</>;
  const i = semAcento(texto).indexOf(semAcento(busca));
  if (i < 0) return <>{texto}</>;
  return (
    <>
      {texto.slice(0, i)}
      <mark className="bg-transparent text-[#A30B2B] font-semibold">{texto.slice(i, i + busca.length)}</mark>
      {texto.slice(i + busca.length)}
    </>
  );
}

export function SeletorComBusca<T extends string = string>({
  valor, onChange, opcoes, rotulo, placeholder = 'Escolher', desabilitado = false, className = '', mono = false, ativo,
}: {
  valor: T;
  onChange: (v: T) => void;
  opcoes: OpcaoSeletor<T>[];
  /** Nome do seletor (leitor de tela e título da busca) */
  rotulo: string;
  placeholder?: string;
  desabilitado?: boolean;
  className?: string;
  mono?: boolean;
  /** Contorno bordô quando há um filtro escolhido (padrão: valor diferente da primeira opção) */
  ativo?: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState('');
  const [cursor, setCursor] = useState(0);
  const [pos, setPos] = useState<{ top: number; left: number; width: number; acima: boolean } | null>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const caixa = useRef<HTMLDivElement>(null);
  const lista = useRef<HTMLUListElement>(null);
  const campo = useRef<HTMLInputElement>(null);
  const idLista = useId();

  const atual = opcoes.find((o) => o.valor === valor);
  const comBusca = opcoes.length > 6;
  const visiveis = useMemo(() => {
    const b = semAcento(busca.trim());
    return b ? opcoes.filter((o) => semAcento(`${o.rotulo} ${o.detalhe || ''}`).includes(b)) : opcoes;
  }, [opcoes, busca]);
  const destacado = ativo ?? (opcoes.length > 0 && valor !== opcoes[0].valor);

  const posicionar = () => {
    const r = botao.current?.getBoundingClientRect();
    if (!r) return;
    const altura = Math.min(360, 56 + opcoes.length * 36);
    const acima = r.bottom + altura > window.innerHeight - 8 && r.top > altura;
    setPos({ top: acima ? r.top - 6 : r.bottom + 6, left: Math.min(r.left, window.innerWidth - Math.max(r.width, 260) - 8), width: Math.max(r.width, 260), acima });
  };

  useLayoutEffect(() => { if (aberto) posicionar(); }, [aberto]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!aberto) return;
    const i = Math.max(0, visiveis.findIndex((o) => o.valor === valor));
    setCursor(i);
    const fora = (e: MouseEvent) => {
      const alvo = e.target as Node;
      if (!caixa.current?.contains(alvo) && !botao.current?.contains(alvo)) setAberto(false);
    };
    const rolou = (e: Event) => { if (!caixa.current?.contains(e.target as Node)) setAberto(false); };
    document.addEventListener('mousedown', fora);
    window.addEventListener('scroll', rolou, true);
    window.addEventListener('resize', posicionar);
    setTimeout(() => (comBusca ? campo.current : lista.current)?.focus(), 0);
    return () => {
      document.removeEventListener('mousedown', fora);
      window.removeEventListener('scroll', rolou, true);
      window.removeEventListener('resize', posicionar);
    };
  }, [aberto]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { setCursor(0); }, [busca]);
  useEffect(() => {
    lista.current?.querySelector<HTMLElement>(`[data-i="${cursor}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [cursor]);

  const escolher = (o: OpcaoSeletor<T>) => {
    onChange(o.valor);
    setAberto(false);
    setBusca('');
    botao.current?.focus();
  };

  const teclas = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setCursor((c) => Math.min(visiveis.length - 1, c + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setCursor((c) => Math.max(0, c - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); if (visiveis[cursor]) escolher(visiveis[cursor]); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setAberto(false); setBusca(''); botao.current?.focus(); }
    else if (e.key === 'Tab') setAberto(false);
  };

  const abrirComTecla = (e: React.KeyboardEvent) => {
    if (desabilitado) return;
    if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setAberto(true); }
    else if (comBusca && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { setBusca(e.key); setAberto(true); }
  };

  return (
    <>
      <button
        ref={botao}
        type="button"
        disabled={desabilitado}
        aria-haspopup="listbox"
        aria-expanded={aberto}
        aria-label={`${rotulo}: ${atual?.rotulo || placeholder}`}
        onClick={() => setAberto((v) => !v)}
        onKeyDown={abrirComTecla}
        className={`omni-seletor inline-flex items-center justify-between gap-2 h-9 min-w-[120px] max-w-full rounded-[10px] px-3 text-[13px] text-omni-ink bg-[rgba(118,118,128,0.08)] hover:bg-[rgba(118,118,128,0.14)] transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${destacado ? 'ring-1 ring-inset ring-[#A30B2B]/50' : ''} ${mono ? 'font-mono' : ''} ${className}`}
      >
        <span className="truncate">{atual?.rotulo || <span className="text-omni-muted">{placeholder}</span>}</span>
        <ChevronDown className={`w-4 h-4 shrink-0 text-omni-muted transition-transform ${aberto ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {aberto && pos && createPortal(
        <div
          ref={caixa}
          role="dialog"
          aria-label={rotulo}
          onKeyDown={teclas}
          className="omni-seletor-caixa fixed z-[80] rounded-xl bg-white border border-black/[0.06] shadow-[0_12px_40px_rgba(0,0,0,.14)] overflow-hidden"
          style={{ left: pos.left, width: pos.width, ...(pos.acima ? { bottom: window.innerHeight - pos.top } : { top: pos.top }) }}
        >
          {comBusca && (
            <div className="flex items-center gap-2 px-3 h-11 border-b border-omni-line">
              <Search className="w-4 h-4 text-omni-muted shrink-0" aria-hidden="true" />
              <input
                ref={campo}
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder={`Buscar em ${rotulo.toLowerCase()}`}
                aria-label={`Buscar em ${rotulo}`}
                aria-controls={idLista}
                className="flex-1 min-w-0 bg-transparent text-[13px] outline-none placeholder:text-omni-muted"
              />
              <span className="text-[11.5px] text-omni-muted tabular-nums">{visiveis.length}</span>
            </div>
          )}
          <ul ref={lista} id={idLista} role="listbox" tabIndex={-1} aria-label={rotulo} className="max-h-[300px] overflow-y-auto py-1 outline-none">
            {visiveis.length === 0 && (
              <li className="px-3 py-3 text-[13px] text-omni-muted">Nada encontrado para “{busca}”.</li>
            )}
            {visiveis.map((o, i) => {
              const escolhido = o.valor === valor;
              return (
                <li
                  key={o.valor}
                  data-i={i}
                  role="option"
                  aria-selected={escolhido}
                  onMouseEnter={() => setCursor(i)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => escolher(o)}
                  className={`flex items-center gap-2 px-3 py-2 text-[13px] cursor-pointer ${i === cursor ? 'bg-[rgba(118,118,128,0.10)]' : ''} ${mono ? 'font-mono' : ''}`}
                >
                  <Check className={`w-4 h-4 shrink-0 ${escolhido ? 'text-[#A30B2B]' : 'text-transparent'}`} aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className={`block truncate ${escolhido ? 'font-semibold text-omni-ink' : 'text-omni-ink'}`}><Destaque texto={o.rotulo} busca={busca.trim()} /></span>
                    {o.detalhe && <span className="block truncate text-[11.5px] text-omni-muted">{o.detalhe}</span>}
                  </span>
                  {typeof o.contagem === 'number' && <span className="text-[12px] text-omni-muted tabular-nums">{o.contagem.toLocaleString('pt-BR')}</span>}
                </li>
              );
            })}
          </ul>
        </div>,
        document.body,
      )}
    </>
  );
}
