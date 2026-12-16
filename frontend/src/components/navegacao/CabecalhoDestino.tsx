import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import type { AppView } from '../../app/routes';
import { destinoDaTela, visoesPermitidas } from '../../app/destinos';
import { Segmento, TelaNaFrente } from '../ui/Botao';

/**
 * Cabeçalho das telas do menu (PR 65): o título é o nome do destino (Mapas, Painel…),
 * o seletor das visões fica na mesma linha, à direita, e embaixo vem a frase da visão.
 * Ao rolar, o título grande sai e uma barra fina presa no topo mostra o título pequeno
 * e o mesmo seletor ("large title" do iOS).
 */
export interface Navegacao { view: string; irPara: (v: AppView) => void; admin: boolean; local: boolean }
export const NavegacaoContext = createContext<Navegacao | null>(null);

export const CabecalhoDestino: React.FC<{
  /** Frase embaixo do título; sem ela, usa a da visão */
  subtitulo?: React.ReactNode;
  /** Ao lado do título (ex.: o botão "Como ler esta tela") */
  extra?: React.ReactNode;
  /** Abaixo da frase (ex.: a ajuda aberta) */
  children?: React.ReactNode;
  /** Tela fixa: força a visão quando a tela está montada escondida (mantida viva) */
  view?: AppView;
}> = ({ subtitulo, extra, children, view: viewFixa }) => {
  const nav = useContext(NavegacaoContext);
  const telaNaFrente = useContext(TelaNaFrente);
  const view = viewFixa || (nav?.view as AppView);
  const destino = view ? destinoDaTela(view) : null;
  const tituloRef = useRef<HTMLHeadingElement | null>(null);
  const [encolhido, setEncolhido] = useState(false);

  useEffect(() => {
    const el = tituloRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver(([e]) => setEncolhido(!e.isIntersecting && e.boundingClientRect.top < 0), { threshold: 0 });
    obs.observe(el);
    return () => obs.disconnect();
  }, [destino?.id]);

  if (!nav || !destino) return null;
  const visoes = visoesPermitidas(destino, { admin: nav.admin, local: nav.local });
  const visao = destino.visoes.find((v) => v.id === view);
  const seletor = visoes.length > 1 ? (
    <Segmento<AppView> valor={view} onChange={(v) => nav.irPara(v)} rotulo={`Visões de ${destino.titulo}`}
      opcoes={visoes.map((v) => ({ id: v.id, rotulo: v.rotulo }))} />
  ) : null;
  // Só a tela da frente mostra a barra fina (as mantidas vivas ficam escondidas)
  const naFrente = telaNaFrente && view === nav.view;

  return (
    <header className="omni-cabecalho-destino pt-6 pb-6 w-full">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-2 min-w-0">
          <h1 ref={tituloRef} className="text-[32px] font-heading font-bold leading-tight pb-0.5">{destino.titulo}</h1>
          {extra}
        </div>
        {seletor}
      </div>
      {(subtitulo ?? visao?.subtitulo) && (
        <p className="text-sm text-omni-ink-secondary mt-1 font-sans leading-relaxed max-w-3xl">{subtitulo ?? visao?.subtitulo}</p>
      )}
      {children}
      <AnimatePresence>
        {encolhido && naFrente && (
          <motion.div
            key="barra-fina"
            initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.28, ease: [0.2, 0.8, 0.2, 1] }}
            className="omni-barra-fina fixed top-0 right-0 z-30 h-14 flex items-center justify-between gap-4 px-6 sm:px-10 bg-[rgba(245,245,247,0.8)] backdrop-blur-xl backdrop-saturate-150 border-b border-black/[0.06]"
            style={{ left: 'var(--sidebar-width, 72px)' }}
          >
            <span className="omni-titulo text-[17px] font-heading font-bold">{destino.titulo}</span>
            {seletor && <div className="scale-[0.92] origin-right">{seletor}</div>}
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
};

/** A tela está dentro de um destino do menu? (para os cabeçalhos antigos se aposentarem) */
export function useNoDestino(view?: string): boolean {
  const nav = useContext(NavegacaoContext);
  return Boolean(nav && destinoDaTela(view || nav.view));
}
