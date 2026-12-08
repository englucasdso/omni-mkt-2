import React, { useEffect, useRef, useState } from 'react';
import { subscribeActivity } from '../services/activity';

/**
 * Barra fina vermelha no topo enquanto o OMNI busca um dado novo.
 * Troca de tela sozinha não mostra a barra; ela só aparece se a espera
 * passar de 300 ms, para carregamentos rápidos não piscarem.
 */
export const TopLoadingBar: React.FC = () => {
  const [width, setWidth] = useState(0);
  const [visible, setVisible] = useState(false);
  const timers = useRef<number[]>([]);

  const clear = () => { timers.current.forEach((t) => window.clearTimeout(t)); timers.current = []; };
  const later = (fn: () => void, ms: number) => { timers.current.push(window.setTimeout(fn, ms)); };

  useEffect(() => {
    let pending = 0;
    let showTimer: number | undefined;
    let shown = false;
    const start = () => {
      clear();
      shown = true;
      setVisible(true);
      setWidth(10);
      later(() => setWidth(45), 60);
      later(() => setWidth(70), 600);
      later(() => setWidth(85), 1800);
    };
    const finish = () => {
      clear();
      if (!shown) return;
      shown = false;
      setWidth(100);
      later(() => { setVisible(false); setWidth(0); }, 260);
    };
    const unsub = subscribeActivity((n) => {
      const before = pending;
      pending = n;
      if (n > 0 && before === 0) {
        showTimer = window.setTimeout(() => { if (pending > 0) start(); }, 300);
      } else if (n === 0 && before > 0) {
        window.clearTimeout(showTimer);
        finish();
      }
    });
    return () => { unsub(); window.clearTimeout(showTimer); clear(); };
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
