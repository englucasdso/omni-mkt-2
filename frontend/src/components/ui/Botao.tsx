import React, { createContext, useContext, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

/**
 * Padrão de botões do OMNI (Kit de UX, 15/12/2026). Quatro tipos, os mesmos em todas as telas:
 * - primario: degradê bordô → vermelho, um por tela, a ação principal;
 * - secundario: branco, texto e contorno bordô, as outras ações (ferramenta é o mesmo visual);
 * - discreto: fundo bordô bem claro, ações dentro de cards e o que antes era link solto;
 * - perigo: vermelho, para remover (sempre com confirmação).
 * Pílula de 36 px, ícone de linha à esquerda.
 */
export type TipoBotao = 'primario' | 'secundario' | 'ferramenta' | 'discreto' | 'perigo';

const BASE = 'inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-full text-[13px] font-medium font-ui whitespace-nowrap transition-[background,box-shadow,filter,transform,border-color] duration-150 ease-[cubic-bezier(.2,.8,.2,1)] active:scale-[0.98] cursor-pointer disabled:cursor-not-allowed disabled:active:scale-100 focus:outline-none focus-visible:ring-[3px] focus-visible:ring-omni-rubi/25';
const SECUNDARIO = 'bg-white text-[#8E0B26] border border-[rgba(142,11,38,0.22)] hover:bg-[#FFF6F8] hover:border-[rgba(142,11,38,0.38)] disabled:bg-[#F5F5F7] disabled:text-[#A0A6B0] disabled:border-transparent';
const TIPOS: Record<TipoBotao, string> = {
  primario: 'omni-btn-primario text-white hover:brightness-110 disabled:text-[#A0A6B0]',
  secundario: SECUNDARIO,
  ferramenta: SECUNDARIO,
  discreto: 'bg-[rgba(142,11,38,0.07)] text-[#8E0B26] hover:bg-[rgba(142,11,38,0.12)] disabled:text-[#A0A6B0] disabled:bg-[#F5F5F7]',
  perigo: 'bg-white text-[#B42318] border border-[rgba(180,35,24,0.28)] hover:bg-[#FEF3F2] disabled:text-[#A0A6B0] disabled:border-transparent',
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
    <div className={`inline-flex flex-wrap gap-[3px] bg-[rgba(118,118,128,0.12)] rounded-[11px] p-[3px] ${className}`} role="tablist" aria-label={rotulo}>
      {opcoes.map((o) => (
        <button key={o.id} type="button" role="tab" aria-selected={valor === o.id} onClick={() => onChange(o.id)}
          className={`h-[30px] px-3.5 rounded-lg text-[12.5px] font-ui whitespace-nowrap cursor-pointer transition-[background,color,box-shadow] duration-200 ${valor === o.id ? 'bg-white text-[#A30B2B] font-semibold shadow-[0_1px_3px_rgba(0,0,0,0.12),0_0_0_0.5px_rgba(0,0,0,0.04)]' : 'text-[#3A3A3C] hover:text-omni-ink font-medium'}`}>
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
