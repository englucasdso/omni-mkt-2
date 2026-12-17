import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Search, SlidersHorizontal, X } from 'lucide-react';
import { SeletorComBusca } from './ui/SeletorComBusca';

/**
 * Painel de Filtros do OMNI (PR 71, Kit de UX): abre na lateral direita, igual em toda tela
 * com filtro. Em cima: título, X e os filtros ativos como etiquetas com X. Embaixo: "Limpar tudo"
 * e o botão principal com a contagem ao vivo ("Mostrar 120 mapas").
 * Esc, clique fora e o X fecham. O nome do componente foi mantido para não mexer em quem o usa.
 */
export interface FiltroAtivo {
  chave: string;
  rotulo: string;
  remover: () => void;
}

interface SidebarFilterPopoverProps {
  isOpen: boolean;
  onClose: () => void;
  /** Mantido por compatibilidade (o painel não depende mais da posição do botão) */
  anchorRef?: React.RefObject<HTMLElement | null>;
  title?: string;
  activeCount?: number;
  onResetAll?: () => void;
  /** Etiquetas dos filtros ativos (com X para tirar cada um) */
  ativos?: FiltroAtivo[];
  /** Contagem ao vivo para o botão principal (ex.: 120 e "mapas") */
  resultado?: { n: number; rotulo: string; rotuloUm?: string };
  children: React.ReactNode;
}

export const SidebarFilterPopover: React.FC<SidebarFilterPopoverProps> = ({
  isOpen, onClose, title = 'Filtros', activeCount = 0, onResetAll, ativos, resultado, children,
}) => {
  const painel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const tecla = (e: KeyboardEvent) => {
      // A lista aberta de um seletor fecha primeiro (ela mesma trata o Esc)
      if (e.key === 'Escape' && !document.querySelector('.omni-seletor-caixa')) onClose();
    };
    document.addEventListener('keydown', tecla);
    setTimeout(() => painel.current?.focus(), 0);
    return () => document.removeEventListener('keydown', tecla);
  }, [isOpen, onClose]);

  const titulo = title.replace(/^Filtros d(e|o|a|os|as)\s.*/i, 'Filtros');
  const botaoTexto = resultado
    ? `Mostrar ${resultado.n.toLocaleString('pt-BR')} ${resultado.n === 1 ? (resultado.rotuloUm || resultado.rotulo) : resultado.rotulo}`
    : 'Concluir';

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.div
            key="fundo"
            className="fixed inset-0 z-[60] bg-black/20"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}
            onClick={onClose}
            aria-hidden="true"
          />
          <motion.div
            key="painel"
            ref={painel}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label={titulo}
            className="omni-painel-filtros fixed z-[61] top-0 right-0 bottom-0 w-full sm:w-[400px] bg-white shadow-[-12px_0_40px_rgba(0,0,0,.12)] flex flex-col outline-none"
            initial={{ x: 32, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 32, opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }}
          >
            <div className="px-6 pt-5 pb-4 border-b border-omni-line shrink-0">
              <div className="flex items-center justify-between gap-3">
                <h2 className="flex items-center gap-2 text-[19px] font-heading font-bold text-omni-ink">
                  <SlidersHorizontal className="w-[18px] h-[18px] text-[#A30B2B]" aria-hidden="true" />
                  {titulo}
                  {activeCount > 0 && <span className="ml-0.5 text-[13px] font-semibold text-[#A30B2B] tabular-nums">{activeCount}</span>}
                </h2>
                <button type="button" onClick={onClose} aria-label="Fechar filtros"
                  className="w-8 h-8 rounded-full flex items-center justify-center text-omni-ink-secondary bg-[rgba(118,118,128,0.10)] hover:bg-[rgba(118,118,128,0.18)] cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              {ativos && ativos.length > 0 && <EtiquetasAtivas ativos={ativos} className="mt-3" />}
            </div>

            <div className="flex-1 overflow-y-auto custom-scrollbar px-6 py-5 space-y-6 text-[13px] font-ui">
              {children}
            </div>

            <div className="px-6 py-4 border-t border-omni-line flex items-center justify-between gap-3 shrink-0 bg-white">
              <button type="button" onClick={onResetAll} disabled={!onResetAll || activeCount === 0}
                className="h-10 px-4 rounded-full text-[13px] font-semibold text-[#A30B2B] hover:bg-[#FFF1F3] disabled:text-omni-muted disabled:hover:bg-transparent disabled:cursor-not-allowed cursor-pointer">
                Limpar tudo
              </button>
              <button type="button" onClick={onClose} className="omni-btn-primario h-10 px-5 rounded-full text-[13px] font-semibold text-white cursor-pointer">
                {botaoTexto}
              </button>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>,
    document.body,
  );
};

/** Etiquetas dos filtros ativos, cada uma com X (no painel e na barra de cima da tela). */
export function EtiquetasAtivas({ ativos, className = '', limpar }: { ativos: FiltroAtivo[]; className?: string; limpar?: () => void }) {
  return (
    <div className={`flex flex-wrap items-center gap-1.5 ${className}`}>
      {ativos.map((a) => (
        <span key={a.chave} className="inline-flex items-center gap-1 h-7 pl-2.5 pr-1 rounded-full bg-[#FFF1F3] text-[12px] font-medium text-[#8E0B26] ring-1 ring-inset ring-[#A30B2B]/25 max-w-[260px]">
          <span className="truncate">{a.rotulo}</span>
          <button type="button" onClick={a.remover} aria-label={`Tirar o filtro ${a.rotulo}`}
            className="w-5 h-5 rounded-full flex items-center justify-center hover:bg-[#A30B2B]/10 cursor-pointer">
            <X className="w-3 h-3" />
          </button>
        </span>
      ))}
      {limpar && ativos.length > 1 && (
        <button type="button" onClick={limpar} className="h-7 px-2.5 rounded-full text-[12px] font-semibold text-[#A30B2B] hover:bg-[#FFF1F3] cursor-pointer">
          Limpar tudo
        </button>
      )}
    </div>
  );
}

/** Botão "Filtros" do topo das telas: mesmo visual em todas, com a contagem. */
export const BotaoFiltros = React.forwardRef<HTMLButtonElement, { aberto: boolean; contagem: number; onClick: () => void }>(
  ({ aberto, contagem, onClick }, ref) => (
    <button ref={ref} type="button" onClick={onClick} aria-expanded={aberto} aria-haspopup="dialog"
      className={`omni-botao-filtros h-8 shrink-0 inline-flex items-center gap-1.5 px-3.5 rounded-full text-[12.5px] font-semibold cursor-pointer transition-colors ${
        contagem > 0 ? 'bg-[#FFF1F3] text-[#8E0B26] ring-1 ring-inset ring-[#A30B2B]/40' : 'bg-white text-[#A30B2B] ring-1 ring-inset ring-[#A30B2B]/35 hover:bg-[#FFF1F3]'
      }`}>
      <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
      Filtros
      {contagem > 0 && <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#A30B2B] text-white text-[10.5px] font-bold flex items-center justify-center tabular-nums">{contagem}</span>}
    </button>
  ),
);
BotaoFiltros.displayName = 'BotaoFiltros';

// -------------------------------------------------------------
// Controles do painel (no padrão do kit)
// -------------------------------------------------------------

const Titulo: React.FC<{ children: React.ReactNode; extra?: React.ReactNode }> = ({ children, extra }) => (
  <div className="flex items-center justify-between mb-2">
    <span className="text-[13px] font-semibold text-omni-ink">{children}</span>
    {extra}
  </div>
);

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

/** Poucas opções exclusivas: seletor segmentado estilo iOS. */
export function FilterSegmentedRow<T extends string>({ label, options, value, onChange }: {
  label: string; options: SegmentedOption<T>[]; value: T; onChange: (val: T) => void;
}) {
  return (
    <div>
      <Titulo>{label}</Titulo>
      <div className="flex flex-wrap gap-[3px] bg-[rgba(118,118,128,0.12)] rounded-[11px] p-[3px]" role="radiogroup" aria-label={label}>
        {options.map((o) => {
          const sel = o.value === value;
          return (
            <button key={o.value} type="button" role="radio" aria-checked={sel} onClick={() => onChange(o.value)}
              className={`flex-auto h-[30px] px-3 rounded-lg text-[12.5px] whitespace-nowrap cursor-pointer transition-[background,color,box-shadow] duration-200 ${
                sel ? 'bg-white text-[#A30B2B] font-semibold shadow-[0_1px_3px_rgba(0,0,0,0.12)]' : 'text-[#3A3A3C] font-medium hover:text-omni-ink'
              }`}>
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

const PADRAO = ['todos', 'todas', 'TODOS', 'all', ''];

/** Uma escolha numa lista média/longa: o seletor com busca do kit. */
export function FilterSearchableSingle({ label, options, value, onChange, allOptionLabel = 'Todos' }: {
  label: string; options: string[]; value: string; onChange: (val: string) => void; allOptionLabel?: string; placeholder?: string;
}) {
  const todos = options.find((o) => PADRAO.includes(o)) ?? 'todos';
  const lista = options.filter((o) => !PADRAO.includes(o));
  return (
    <div>
      <Titulo>{label}</Titulo>
      <SeletorComBusca rotulo={label} className="w-full" valor={PADRAO.includes(value) ? todos : value} onChange={onChange}
        ativo={!PADRAO.includes(value)}
        opcoes={[{ valor: todos, rotulo: allOptionLabel }, ...lista.map((o) => ({ valor: o, rotulo: o }))]} />
    </div>
  );
}

/** Interruptor estilo iPhone, com a explicação embaixo. */
export function FilterToggle({ label, explicacao, checked, onChange }: {
  label: string; explicacao?: string; checked: boolean; onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <div className="text-[13px] font-semibold text-omni-ink">{label}</div>
        {explicacao && <p className="mt-0.5 text-[12px] leading-snug text-omni-muted">{explicacao}</p>}
      </div>
      <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}
        className={`relative shrink-0 w-[44px] h-[26px] rounded-full transition-colors cursor-pointer ${checked ? 'bg-[#A30B2B]' : 'bg-[rgba(120,120,128,0.32)]'}`}>
        <span className={`absolute left-0 top-[2px] w-[22px] h-[22px] rounded-full bg-white shadow-[0_2px_4px_rgba(0,0,0,.2)] transition-transform ${checked ? 'translate-x-[20px]' : 'translate-x-[2px]'}`} />
      </button>
    </div>
  );
}

/** Rótulos com a contagem no fim ("Digital (120)") viram nome + número à direita. */
const separar = (l: string) => {
  const m = l.match(/^(.*?)\s*\((\d[\d.]*)\)$/);
  return m ? { nome: m[1], n: m[2] } : { nome: l, n: '' };
};

/** Escolha várias: caixas de marcar bordô, com busca quando a lista é longa e a contagem de cada opção. */
export function FilterMultiSelectSearchable({ label, options, values, onChange, placeholder, cores }: {
  label: string;
  options: { v: string; l: string }[];
  values: string[];
  onChange: (vals: string[]) => void;
  placeholder?: string;
  /** Bolinha colorida por opção (ex.: situação de homologação, status de tela) */
  cores?: Record<string, string>;
}) {
  const [busca, setBusca] = useState('');
  const [todas, setTodas] = useState(false);
  const ativos = (values || []).filter((v) => v !== 'all');
  const semAcento = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const lista = options.filter((o) => o.v !== 'all' && semAcento(o.l).includes(semAcento(busca.trim())));
  const LIMITE = 8;
  const visiveis = todas || busca ? lista : lista.slice(0, LIMITE);
  const alternar = (v: string) => onChange(ativos.includes(v) ? ativos.filter((x) => x !== v) : [...ativos, v]);

  return (
    <div>
      <Titulo extra={ativos.length > 0 && (
        <button type="button" onClick={() => onChange([])} className="text-[12px] font-semibold text-[#A30B2B] hover:underline cursor-pointer">Limpar</button>
      )}>
        {label}{ativos.length > 0 && <span className="ml-1.5 text-[#A30B2B] tabular-nums">· {ativos.length}</span>}
      </Titulo>
      {options.length > LIMITE && (
        <div className="flex items-center gap-2 h-9 px-3 mb-1.5 rounded-[10px] bg-[rgba(118,118,128,0.08)] focus-within:bg-white focus-within:ring-2 focus-within:ring-[#A30B2B]/25">
          <Search className="w-3.5 h-3.5 text-omni-muted shrink-0" aria-hidden="true" />
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder={placeholder || `Buscar em ${label.toLowerCase()}`}
            aria-label={`Buscar em ${label}`} className="flex-1 min-w-0 bg-transparent text-[13px] outline-none placeholder:text-omni-muted" />
          {busca && <button type="button" onClick={() => setBusca('')} aria-label="Limpar busca" className="text-omni-muted hover:text-omni-ink cursor-pointer"><X className="w-3.5 h-3.5" /></button>}
        </div>
      )}
      <ul className="space-y-0.5" role="group" aria-label={label}>
        {visiveis.map((o) => {
          const marcado = ativos.includes(o.v);
          const { nome, n } = separar(o.l);
          return (
            <li key={o.v}>
              <button type="button" role="checkbox" aria-checked={marcado} onClick={() => alternar(o.v)}
                className="w-full flex items-center gap-2.5 h-9 px-2 -mx-2 rounded-lg text-left hover:bg-[rgba(118,118,128,0.08)] cursor-pointer">
                <span className={`w-[18px] h-[18px] rounded-[5px] flex items-center justify-center shrink-0 transition-colors ${marcado ? 'bg-[#A30B2B]' : 'ring-1 ring-inset ring-[rgba(60,60,67,0.35)] bg-white'}`}>
                  {marcado && <Check className="w-3 h-3 text-white stroke-[3]" />}
                </span>
                {cores?.[o.v] && <span className="w-2 h-2 rounded-full shrink-0" style={{ background: cores[o.v] }} aria-hidden="true" />}
                <span className={`flex-1 min-w-0 truncate text-[13px] ${marcado ? 'font-semibold text-omni-ink' : 'text-omni-ink'}`}>{nome}</span>
                {n && <span className="text-[12px] text-omni-muted tabular-nums">{n}</span>}
              </button>
            </li>
          );
        })}
        {lista.length === 0 && <li className="py-2 text-[12.5px] text-omni-muted">Nada encontrado{busca ? ` para “${busca}”` : ''}.</li>}
      </ul>
      {!busca && lista.length > LIMITE && (
        <button type="button" onClick={() => setTodas((v) => !v)} className="mt-1 text-[12.5px] font-semibold text-[#A30B2B] hover:underline cursor-pointer">
          {todas ? 'Mostrar menos' : `Mostrar mais ${lista.length - LIMITE}`}
        </button>
      )}
    </div>
  );
}
