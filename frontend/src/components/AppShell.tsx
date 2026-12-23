import type { ConfluenceAutomatica } from '../services/api';
import React, { useState, useEffect, Suspense } from 'react';
import { Menu } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { RouteSkeleton } from './Skeleton';
import { AppSidebar, NavItem } from './AppSidebar';
import type { Workspace } from '../services/workspace';
import { NavegacaoContext } from './navegacao/CabecalhoDestino';
import { BotaoFontes } from './navegacao/BotaoFontes';
import { PedidosDeAcesso } from './navegacao/PedidosDeAcesso';
import type { PedidosDeAcesso as Pedidos } from '../services/acessos';
import { AvisoDeAtualizacao } from './navegacao/AvisoDeAtualizacao';
import { ROUTES, type AppView } from '../app/routes';
import { useAuth } from '../auth/AuthGate';

interface AppShellProps {
  currentRouteId: string;
  onNavigate: (item: NavItem) => void;
  onHomeClick: () => void;
  onNewSearch?: () => void;
  lastSync?: string | null;
  onSyncClick?: () => void;
  syncAutomatica?: ConfluenceAutomatica | null;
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
  syncAutomatica,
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
  const auth = useAuth();
  const local = Boolean(auth.info?.local);
  // A função de navegar muda a cada desenho do App: guardada numa referência, o contexto só
  // muda quando muda a tela (assim as telas escondidas não se redesenham à toa, PR 69)
  const [pedidos, setPedidos] = React.useState<Pedidos | null>(null);
  const navegarRef = React.useRef(onNavigate);
  navegarRef.current = onNavigate;
  const navegacao = React.useMemo(() => ({
    view: currentRouteId,
    irPara: (v: AppView) => navegarRef.current({ id: v, label: '', path: ROUTES[v], icon: Menu }),
    admin: (auth.info?.papel || (local ? 'admin' : 'leitor')) === 'admin',
    local,
  }), [currentRouteId, auth.info, local]);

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
        syncAutomatica={syncAutomatica}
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

          {/* Sigla do espaço ativo (SP, BE); a troca fica no botão Fontes */}
          <span
            className="min-w-8 h-7 px-1.5 rounded-md bg-white text-bradesco-red text-[11px] font-heading font-bold flex items-center justify-center"
            title={activeWorkspace ? `Espaço: ${activeWorkspace.name}` : undefined}
          >
            {activeWorkspace?.shortName || ''}
          </span>
        </div>

        {/* Barra superior: busca e filtros da tela à esquerda, ações da tela à direita (cada tela declara as suas com AcoesDoTopo) */}
        {/* PR 86: atualizações (manuais e automáticas) só no aviso do canto; a faixa do topo saiu */}
        <AvisoDeAtualizacao admin={navegacao.admin} />
        {/* Só o administrador: o Confluence pediu login ou falta o proxy — informa daqui, sem a VDI (PR 79) */}
        <PedidosDeAcesso admin={navegacao.admin} onMudou={setPedidos} />
        <header className="sticky top-0 z-20 flex flex-wrap items-center gap-2.5 min-h-[60px] px-4 sm:px-6 lg:px-8 py-2 bg-omni-mist/85 backdrop-blur-md border-b border-omni-line transition-all">
          <div className="omni-filterbar flex-1 min-w-0">
            {hasFilters && contextualContent}
          </div>
          <div id="omni-acoes-topo" className="flex flex-wrap items-center justify-end gap-2 empty:hidden" />
          <BotaoFontes lastSync={lastSync} onSyncConfluence={onSyncClick} espaco={activeWorkspace?.name} espacos={workspaces} espacoAtivo={activeWorkspace?.id} onTrocarEspaco={onSwitchWorkspace} trocaTravada={workspaceSwitchLocked} admin={navegacao.admin} confluencePedeLogin={Boolean(pedidos?.confluence.pedeLogin)} />
        </header>
        {/* Filtros ativos da tela, à vista (cada etiqueta com X) — PR 71 */}
        <div id="omni-filtros-ativos" className="px-6 sm:px-10 pt-3 empty:hidden max-w-[1440px] w-full mx-auto" />

        {/* Conteúdo Principal */}
        <main className="flex-1 flex flex-col w-full max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-2">
          {/* Telas carregadas sob demanda: enquanto o código da tela chega, aparece o esqueleto dela */}
          <NavegacaoContext.Provider value={navegacao}>
            <Suspense fallback={<RouteSkeleton pathname={location.pathname} />}>
              {children}
            </Suspense>
          </NavegacaoContext.Provider>
        </main>

        {/* Rodapé fixo: contribuidores, feedback e versão */}
        {/* Espaço do rodapé, para o fim da página não ficar escondido atrás dele */}
        <div className="h-10 shrink-0" aria-hidden="true" />
        <footer className="fixed bottom-0 right-0 border-t border-omni-line bg-white/90 backdrop-blur-sm h-10 px-6 lg:px-8 flex justify-end items-center gap-3 text-[11.5px] font-ui text-omni-muted z-20 transition-[left] duration-200"
          style={{ left: 'var(--sidebar-width, 72px)' }}>
          {/* PR 82: transparência sobre o registro de uso */}
          <span className="mr-auto hidden md:inline">O uso do OMNI é registrado para melhorar a ferramenta.</span>
          <Link to="/contribuidores" className="text-omni-ink-secondary hover:text-omni-bordo hover:underline">Contribuidores</Link>
          <span className="text-omni-line" aria-hidden="true">|</span>
          <a
            href="mailto:lucas.doliveira@bradesco.com.br?subject=OMNI%20-%20Feedback"
            className="text-omni-ink-secondary hover:text-omni-bordo hover:underline"
          >
            Enviar feedback
          </a>
          <span className="text-omni-line" aria-hidden="true">|</span>
          <span className="tabular-nums">Versão 1.0</span>
        </footer>
      </div>
    </div>
  );
};
