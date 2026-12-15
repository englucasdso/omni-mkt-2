import React, { createContext, useContext, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

/**
 * Padrão de botões do OMNI (padronização global):
 * - primario: vermelho, um por tela, a ação principal;
 * - secundario: branco com borda, todas as outras ações;
 * - ferramenta: cinza claro, filtros e controles da página.
 * Mesmo tamanho para todos (36 px, cantos de 10 px, ícone de linha à esquerda).
 */
export type TipoBotao = 'primario' | 'secundario' | 'ferramenta';

const BASE = 'inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-[10px] text-[13px] font-semibold font-ui whitespace-nowrap transition-colors cursor-pointer disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-omni-rubi/40';
const TIPOS: Record<TipoBotao, string> = {
  primario: 'bg-omni-rubi text-white hover:bg-omni-bordo disabled:bg-[#F1F3F6] disabled:text-[#A0A6B0]',
  secundario: 'bg-white text-omni-ink border border-[#D5D9E0] hover:bg-omni-mist hover:border-[#C4C9D2] disabled:bg-[#F1F3F6] disabled:text-[#A0A6B0] disabled:border-transparent',
  ferramenta: 'bg-[#F1F3F6] text-omni-ink hover:bg-[#E6E9EE] disabled:text-[#A0A6B0]',
};
export const classeBotao = (tipo: TipoBotao = 'secundario', extra = '') => `${BASE} ${TIPOS[tipo]} ${extra}`;

type Icone = React.ComponentType<{ className?: string }>;
interface Comum { tipo?: TipoBotao; icone?: Icone; children?: React.ReactNode; className?: string }

export const Botao: React.FC<Comum & React.ButtonHTMLAttributes<HTMLButtonElement>> = ({ tipo = 'secundario', icone: Icone, children, className = '', type = 'button', ...resto }) => (
  <button type={type} className={classeBotao(tipo, className)} {...resto}>
    {Icone && <Icone className="w-4 h-4 shrink-0" />}
    {children}
  </button>
);

/** O mesmo botão, como link (abre outra página ou outra aba) */
export const BotaoLink: React.FC<Comum & React.AnchorHTMLAttributes<HTMLAnchorElement>> = ({ tipo = 'secundario', icone: Icone, children, className = '', ...resto }) => (
  <a className={classeBotao(tipo, className)} {...resto}>
    {Icone && <Icone className="w-4 h-4 shrink-0" />}
    {children}
  </a>
);

/** Abas de uma lista: sempre o segmento cinza, com a quantidade quando houver. */
export function Segmento<T extends string>({ valor, onChange, opcoes, rotulo, className = '' }: {
  valor: T; onChange: (v: T) => void; opcoes: { id: T; rotulo: React.ReactNode }[]; rotulo?: string; className?: string;
}) {
  return (
    <div className={`inline-flex flex-wrap gap-[3px] bg-[#F1F3F6] rounded-[10px] p-[3px] ${className}`} role="tablist" aria-label={rotulo}>
      {opcoes.map((o) => (
        <button key={o.id} type="button" role="tab" aria-selected={valor === o.id} onClick={() => onChange(o.id)}
          className={`h-[30px] px-3 rounded-lg text-[12.5px] font-ui whitespace-nowrap cursor-pointer transition-colors ${valor === o.id ? 'bg-white text-omni-ink font-semibold shadow-[0_1px_2px_rgba(0,0,0,0.08)]' : 'text-omni-ink-secondary hover:text-omni-ink font-medium'}`}>
          {o.rotulo}
        </button>
      ))}
    </div>
  );
}

/**
 * Ações da tela no topo, ao lado dos filtros: a tela declara os botões aqui e eles
 * aparecem na barra de cima (o lugar fica no AppShell, com id "omni-acoes-topo").
 */
export const AcoesDoTopo: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [alvo, setAlvo] = useState<HTMLElement | null>(null);
  const naFrente = useContext(TelaNaFrente);
  useEffect(() => { setAlvo(document.getElementById('omni-acoes-topo')); }, []);
  return alvo && naFrente ? createPortal(children, alvo) : null;
};

/**
 * A tela está na frente? Telas que ficam montadas escondidas (para voltar sem recarregar)
 * recebem false: os botões delas não aparecem na barra de cima.
 */
export const TelaNaFrente = createContext(true);
