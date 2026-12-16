import { useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';

/**
 * Atalhos de teclado do OMNI (Kit de UX, item 19).
 * - "/" abre a busca (fora de campos de texto) e põe o cursor na barra.
 * Esc já fecha janelas e painéis em cada componente.
 */
export function AtalhosGlobais() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      if (pathname.startsWith('/mapa/')) return;
      e.preventDefault();
      if (pathname !== '/') navigate('/');
      window.setTimeout(() => {
        const campo = document.querySelector<HTMLElement>('.omni-busca-glow input, .omni-busca-glow textarea');
        campo?.focus();
      }, pathname !== '/' ? 120 : 0);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navigate, pathname]);
  return null;
}
