import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

/**
 * Dica do OMNI (Kit de UX, item 3). Substitui a dica nativa do navegador (atributo title)
 * em todo o app, sem precisar mexer em cada tela: ao passar o mouse ou chegar pelo teclado
 * num elemento com title, o texto vira a dica escura do OMNI.
 * - O title é guardado em data-omni-dica e retirado, para o navegador não mostrar a dele.
 * - Se o elemento não tiver nome acessível, o texto vira aria-label (leitor de tela continua lendo).
 * - Aparece depois de 350 ms com o mouse e na hora pelo teclado; some ao sair, rolar, clicar ou teclar.
 */
const ATRASO_MS = 350;

interface Dica { texto: string; x: number; y: number; acima: boolean }

function pegarAlvo(el: EventTarget | null): HTMLElement | null {
  if (!(el instanceof Element)) return null;
  const alvo = el.closest('[title], [data-omni-dica]') as HTMLElement | null;
  if (!alvo || alvo instanceof SVGElement) return null;
  const titulo = alvo.getAttribute('title');
  if (titulo !== null) {
    if (titulo.trim()) {
      alvo.setAttribute('data-omni-dica', titulo);
      if (!alvo.getAttribute('aria-label') && !(alvo.textContent || '').trim()) alvo.setAttribute('aria-label', titulo);
    }
    alvo.removeAttribute('title');
  }
  return alvo.getAttribute('data-omni-dica') ? alvo : null;
}

function posicao(alvo: HTMLElement, texto: string): Dica {
  const r = alvo.getBoundingClientRect();
  const acima = r.top > 60;
  return { texto, x: Math.min(Math.max(r.left + r.width / 2, 150), window.innerWidth - 150), y: acima ? r.top - 8 : r.bottom + 8, acima };
}

export const DicaGlobal: React.FC = () => {
  const [dica, setDica] = useState<Dica | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const atual = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const esconder = () => { window.clearTimeout(timer.current); atual.current = null; setDica(null); };
    const mostrar = (alvo: HTMLElement, atraso: number) => {
      window.clearTimeout(timer.current);
      atual.current = alvo;
      timer.current = window.setTimeout(() => {
        if (atual.current !== alvo || !alvo.isConnected) return;
        setDica(posicao(alvo, alvo.getAttribute('data-omni-dica') || ''));
      }, atraso);
    };
    const onOver = (e: PointerEvent) => {
      const alvo = pegarAlvo(e.target);
      if (alvo && alvo !== atual.current) mostrar(alvo, ATRASO_MS);
      if (!alvo && atual.current) esconder();
    };
    const onOut = (e: PointerEvent) => {
      if (atual.current && !(e.relatedTarget instanceof Node && atual.current.contains(e.relatedTarget))) esconder();
    };
    const onFocus = (e: FocusEvent) => {
      const el = e.target as HTMLElement | null;
      if (!el || !el.matches?.(':focus-visible')) return;
      const alvo = pegarAlvo(el);
      if (alvo) mostrar(alvo, 0);
    };
    document.addEventListener('pointerover', onOver, true);
    document.addEventListener('pointerout', onOut, true);
    document.addEventListener('focusin', onFocus, true);
    document.addEventListener('focusout', esconder, true);
    document.addEventListener('pointerdown', esconder, true);
    document.addEventListener('keydown', esconder, true);
    window.addEventListener('scroll', esconder, true);
    return () => {
      window.clearTimeout(timer.current);
      document.removeEventListener('pointerover', onOver, true);
      document.removeEventListener('pointerout', onOut, true);
      document.removeEventListener('focusin', onFocus, true);
      document.removeEventListener('focusout', esconder, true);
      document.removeEventListener('pointerdown', esconder, true);
      document.removeEventListener('keydown', esconder, true);
      window.removeEventListener('scroll', esconder, true);
    };
  }, []);

  if (!dica) return null;
  return createPortal(
    <div role="tooltip" className="omni-dica"
      style={{ left: dica.x, top: dica.y, transform: `translate(-50%, ${dica.acima ? '-100%' : '0'})` }}>
      {dica.texto}
    </div>,
    document.body,
  );
};
