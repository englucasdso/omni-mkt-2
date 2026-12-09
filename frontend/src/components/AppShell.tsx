import React, { useState, useEffect, Suspense } from 'react';
import { Menu } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { RouteSkeleton } from './Skeleton';
import { AppSidebar, NavItem } from './AppSidebar';
import type { Workspace } from '../services/workspace';

interface AppShellProps {
  currentRouteId: string;
  onNavigate: (item: NavItem) => void;
  onHomeClick: () => void;
  onNewSearch?: () => void;
  lastSync?: string | null;
  onSyncClick?: () => void;
  children: React.ReactNode;
  contextualContent?: React.ReactNode;
  hasFilters?: boolean;
  workspaces?: Workspace[];
  activeWorkspace?: Workspace;
  onSwitchWorkspace?: (id: string) => void;
  workspaceSwitchLocked?: boolean;
}

export const AppShell: React.FC<AppShellProps> = ({
  currentRouteId,
  onNavigate,
  onHomeClick,
  onNewSearch,
  lastSync,
  onSyncClick,
  children,
  contextualContent,
  hasFilters: explicitHasFilters,
  workspaces,
  activeWorkspace,
  onSwitchWorkspace,
  workspaceSwitchLocked,
}) => {
  const location = useLocation();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  // Rotas que exibem a barra de filtros
  const filterEligibleRoutes = ['results', 'inventory_table', 'produtos_analise', 'parametros_analise', 'insights', 'journeys', 'saude', 'guia', 'conversoes', 'tags', 'dimensoes', 'recebidos', 'historico'];
  const hasFilters = explicitHasFilters !== undefined 
    ? explicitHasFilters 
    : filterEligibleRoutes.includes(currentRouteId);

  // Atalho global "/" para abrir Nova busca
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === '/') {
        const target = e.target as HTMLElement | null;
        if (target) {
          const tag = target.tagName.toLowerCase();
          if (tag === 'input' || tag === 'textarea' || tag === 'select' || target.isContentEditable) {
            return;
          }
        }
        e.preventDefault();
        if (onNewSearch) {
          onNewSearch();
        } else if (onHomeClick) {
          onHomeClick();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onNewSearch, onHomeClick]);

  return (
    <div className="min-h-screen flex w-full bg-[#F4F5F7] text-omni-ink relative overflow-x-hidden font-sans">
      {/* Sidebar Corporativa Fixa com Fundo em Degradê Assinatura */}
      <AppSidebar
        currentRouteId={currentRouteId}
        onNavigate={onNavigate}
        onHomeClick={onHomeClick}
        onNewSearch={onNewSearch}
        isMobileOpen={isMobileMenuOpen}
        onCloseMobile={() => setIsMobileMenuOpen(false)}
        onSyncClick={onSyncClick}
        lastSync={lastSync}
        workspaces={workspaces}
        activeWorkspace={activeWorkspace}
        onSwitchWorkspace={onSwitchWorkspace}
        workspaceSwitchLocked={workspaceSwitchLocked}
      />

      {/* Área Principal: recua o trilho (72px) e, com o painel aberto, o painel também */}
      <div 
        className="flex flex-col flex-1 min-w-0 w-full min-h-screen transition-[padding] duration-200"
        style={{ paddingLeft: 'var(--sidebar-width, 72px)' }}
      >
        {/* Mobile Header Bar: 56px em degradê omni-gradient com hambúrguer e logo */}
        <div className="md:hidden flex items-center justify-between px-4 h-14 bg-omni-gradient text-white sticky top-0 z-30 shadow-md">
          <button
            onClick={() => setIsMobileMenuOpen(true)}
            className="p-2 -ml-2 rounded-lg text-white hover:bg-white/10 cursor-pointer"
            aria-label="Abrir menu de navegação"
          >
            <Menu className="w-5 h-5 text-white" />

          </button>
          
          <button 
            onClick={onHomeClick}
            className="flex items-center gap-2 cursor-pointer focus:outline-none"
            aria-label="Ir para o início"
          >
            <img
              src="/omni-logo-branco.png"
              alt="OMNI"
              className="w-7 h-7 object-contain"
            />
            <span className="font-heading font-bold text-sm tracking-[0.08em] text-white">
              OMNI
            </span>
          </button>

          {/* Sigla do espaço ativo (SP, BE); a troca fica no menu */}
          <span
            className="min-w-8 h-7 px-1.5 rounded-md bg-white text-bradesco-red text-[11px] font-heading font-bold flex items-center justify-center"
            title={activeWorkspace ? `Espaço: ${activeWorkspace.name}` : undefined}
          >
            {activeWorkspace?.shortName || ''}
          </span>
        </div>

        {/* Barra Superior Sticky Desktop: só aparece quando a tela tem busca/filtros (à direita) */}
        {hasFilters && contextualContent && (
          <header className="sticky top-0 z-20 hidden md:flex items-center justify-end min-h-[60px] px-6 lg:px-8 bg-omni-mist/85 backdrop-blur-md border-b border-omni-line transition-all">
            <div className="omni-filterbar flex-1 min-w-0 py-2">
              {contextualContent}
            </div>
          </header>
        )}
        {/* Sem barra: mesmo espaço no topo, para o título não pular ao trocar de aba */}
        {!(hasFilters && contextualContent) && <div className="hidden md:block h-[60px] shrink-0" aria-hidden="true" />}

        {/* Barra de Filtros Mobile (quando aplicável) */}
        {hasFilters && contextualContent && (
          <div className="md:hidden px-4 py-3 bg-white border-b border-omni-line shadow-2xs">
            <div className="omni-filterbar w-full">
              {contextualContent}
            </div>
          </div>
        )}

        {/* Conteúdo Principal */}
        <main className="flex-1 flex flex-col w-full max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-2">
          {/* Telas carregadas sob demanda: enquanto o código da tela chega, aparece o esqueleto dela */}
          <Suspense fallback={<RouteSkeleton pathname={location.pathname} />}>
            {children}
          </Suspense>
        </main>

        {/* Rodapé corporativo: versão beta e canal de feedback */}
        <footer className="mt-auto w-full border-t border-omni-line bg-white/70 backdrop-blur-sm py-3 px-6 lg:px-8 flex flex-col sm:flex-row justify-between items-center gap-2 text-[11.5px] font-ui text-omni-muted z-10">
          <p className="text-center sm:text-left">Primeira versão, em avaliação. Números e telas ainda podem mudar.</p>
          <div className="flex items-center gap-3">
            <Link to="/contribuidores" className="text-omni-ink-secondary hover:text-omni-bordo hover:underline">Contribuidores</Link>
            <span className="text-omni-line" aria-hidden="true">|</span>
            <a
              href="mailto:lucas.doliveira@bradesco.com.br?subject=OMNI%20Beta%20-%20Feedback"
              className="text-omni-ink-secondary hover:text-omni-bordo hover:underline"
            >
              Enviar feedback
            </a>
            <span className="text-omni-line" aria-hidden="true">|</span>
            <span className="tabular-nums">Versão 1.0 beta</span>
          </div>
        </footer>
      </div>
    </div>
  );
};
