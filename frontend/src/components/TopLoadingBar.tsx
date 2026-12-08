import React, { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { subscribeActivity } from '../services/activity';

/**
 * Barra fina vermelha no topo: corre a cada troca de tela e enquanto houver
 * dado carregando da API. Espera curta antes de aparecer, para carregamentos
 * instantâneos não piscarem.
 */
export const TopLoadingBar: React.FC = () => {
  const location = useLocation();
  const [width, setWidth] = useState(0);
  const [visible, setVisible] = useState(false);
  const pendingRef = useRef(0);
  const routeBusyRef = useRef(false);
  const timers = useRef<number[]>([]);

  const clear = () => { timers.current.forEach((t) => window.clearTimeout(t)); timers.current = []; };
  const later = (fn: () => void, ms: number) => { timers.current.push(window.setTimeout(fn, ms)); };

  const start = () => {
    clear();
    setVisible(true);
    setWidth((w) => (w > 0 && w < 100 ? w : 8));
    later(() => setWidth(45), 60);
    later(() => setWidth(70), 500);
    later(() => setWidth(85), 1500);
  };
  const finish = () => {
    clear();
    setWidth(100);
    later(() => { setVisible(false); setWidth(0); }, 260);
  };
  const sync = () => {
    if (pendingRef.current > 0 || routeBusyRef.current) start();
    else finish();
  };

  // Troca de tela: mostra a barra por um instante, mesmo sem dado para buscar
  useEffect(() => {
    routeBusyRef.current = true;
    start();
    const t = window.setTimeout(() => { routeBusyRef.current = false; sync(); }, 350);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  useEffect(() => {
    let showTimer: number | undefined;
    const unsub = subscribeActivity((n) => {
      const before = pendingRef.current;
      pendingRef.current = n;
      if (n > 0 && before === 0) {
        // Só aparece se demorar mais que um piscar de olhos
        showTimer = window.setTimeout(() => { if (pendingRef.current > 0) start(); }, 120);
      } else if (n === 0 && before > 0) {
        window.clearTimeout(showTimer);
        if (!routeBusyRef.current) finish();
      }
    });
    return () => { unsub(); window.clearTimeout(showTimer); clear(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div aria-hidden="true" className="fixed left-0 top-0 right-0 z-[9999] h-[3px] pointer-events-none">
      <div
        className="h-full bg-omni-rubi"
        style={{
          width: `${width}%`,
          opacity: visible ? 1 : 0,
          boxShadow: '0 0 8px rgba(204, 9, 47, 0.45)',
          transition: 'width 400ms ease-out, opacity 200ms ease-out',
        }}
      />
    </div>
  );
};
