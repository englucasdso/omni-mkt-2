import React, { useState, useEffect, useRef } from 'react';
import { ROUTES } from '../app/routes';
import { useAuth } from '../auth/AuthGate';
import {
  LayoutList,
  Table2,
  Layers,
  Tag,
  Sparkles,
  Network,
  RefreshCw,
  Clock,
  X,
  Route,
  Search,
  Database,
  BookOpen,
  HeartPulse,
  FileCheck2,
  Tags,
  ShieldCheck,
  BookA,
  Lock,
  GraduationCap,
  UserCheck,
  LogOut,
  Check,
  Map as MapIcon,
  BarChart3,
  Plug,
  Activity,
  Flame,
  Settings,
} from 'lucide-react';
import { formatUltimaSincronizacao } from '../utils/helpers';
import type { Workspace } from '../services/workspace';

export interface NavItem {
  id: string;
  label: string;
  path: string;
  icon: React.ComponentType<{ className?: string }>;
  /** Módulo do roadmap: aparece em cinza com "breve" e não abre tela. */
  soon?: boolean;
  /** Só aparece na máquina do servidor. */
  localOnly?: boolean;
}

/** Área do menu: um ícone no trilho e, no painel, as páginas dela. */
interface NavArea {
  id: string;
  title: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  groups: { title?: string; items: NavItem[] }[];
  localOnly?: boolean;
}

export const NAV_AREAS: NavArea[] = [
  {
    id: 'mapas',
    title: 'Mapas',
    description: 'Os mapas do Confluence e como se ligam',
    icon: MapIcon,
    groups: [{
      items: [
        { id: 'results', label: 'Cards', path: ROUTES.results, icon: LayoutList },
        { id: 'inventory_table', label: 'Tabela', path: ROUTES.inventory_table, icon: Table2 },
        { id: 'graph', label: 'Árvore', path: ROUTES.graph, icon: Network },
        { id: 'journeys', label: 'Jornadas', path: ROUTES.journeys, icon: Route },
      ],
    }],
  },
  {
    id: 'analises',
    title: 'Análises',
    description: 'Números e padrões da mensuração',
    icon: BarChart3,
    groups: [{
      items: [
        { id: 'produtos_analise', label: 'Produtos', path: ROUTES.produtos_analise, icon: Layers },
        { id: 'parametros_analise', label: 'Parâmetros', path: ROUTES.parametros_analise, icon: Tag },
        { id: 'insights', label: 'Insights', path: ROUTES.insights, icon: Sparkles },
      ],
    }],
  },
  {
    id: 'governanca',
    title: 'Governança',
    description: 'Qualidade e regras da mensuração',
    icon: ShieldCheck,
    groups: [
      {
        title: 'Acompanhar',
        items: [
          { id: 'saude', label: 'Saúde dos mapas', path: ROUTES.saude, icon: HeartPulse },
          { id: 'documentos', label: 'Documentos', path: ROUTES.documentos, icon: FileCheck2 },
        ],
      },
      {
        title: 'Regras',
        items: [
          { id: 'padroes', label: 'Padrões', path: ROUTES.padroes, icon: Database },
          { id: 'em_breve_lgpd', label: 'LGPD', path: '', icon: Lock, soon: true },
        ],
      },
    ],
  },
  {
    id: 'integracoes',
    title: 'Integrações',
    description: 'Ferramentas ligadas à mensuração',
    icon: Plug,
    groups: [{
      items: [
        { id: 'em_breve_ga4', label: 'GA4 · eventos-chave', path: '', icon: Activity, soon: true },
        { id: 'em_breve_gtm', label: 'Tag Manager', path: '', icon: Tags, soon: true },
        { id: 'em_breve_firebase', label: 'Firebase', path: '', icon: Flame, soon: true },
      ],
    }],
  },
  {
    id: 'conhecimento',
    title: 'Conhecimento',
    description: 'Para consultar e aprender',
    icon: BookOpen,
    groups: [{
      items: [
        { id: 'guia', label: 'Trilhas', path: ROUTES.guia, icon: GraduationCap },
        { id: 'em_breve_glossario', label: 'Glossário', path: '', icon: BookA, soon: true },
      ],
    }],
  },
];

/** Configurações fica no rodapé do trilho e só existe na máquina do servidor. */
const SETTINGS_AREA: NavArea = {
  id: 'configuracoes',
  title: 'Configurações',
  description: 'Só nesta máquina',
  icon: Settings,
  localOnly: true,
  groups: [{
    items: [
      { id: 'acessos', label: 'Acessos', path: ROUTES.acessos, icon: UserCheck, localOnly: true },
    ],
  }],
};

const ALL_AREAS = [...NAV_AREAS, SETTINGS_AREA];
const areaOfRoute = (routeId: string) =>
  ALL_AREAS.find((a) => a.groups.some((g) => g.items.some((i) => i.id === routeId)))?.id;

interface AppSidebarProps {
  currentRouteId: string;
  onNavigate: (item: NavItem) => void;
  onHomeClick: () => void;
  onNewSearch?: () => void;
  isMobileOpen?: boolean;
  onCloseMobile?: () => void;
  onSyncClick?: () => void;
  lastSync?: string | null;
  workspaces?: Workspace[];
  activeWorkspace?: Workspace;
  onSwitchWorkspace?: (id: string) => void;
  workspaceSwitchLocked?: boolean;
}

const RAIL_PX = 72;
const PANEL_PX = 232;
const OPEN_DELAY_MS = 80; // evita abrir quando o mouse só atravessa o trilho
const CLOSE_DELAY_MS = 200; // evita fechar ao escorregar um pouco para fora
const AREA_DWELL_MS = 150; // tempo parado no ícone para trocar a área

/** Nome que aparece ao lado do ícone do trilho ao passar o mouse. */
const RailTip: React.FC<{ label: string; hint?: string; hidden?: boolean }> = ({ label, hint, hidden }) => hidden ? null : (
  <span
    role="tooltip"
    className="pointer-events-none absolute left-full top-1/2 -translate-y-1/2 ml-3 z-50 whitespace-nowrap rounded-md bg-omni-ink px-2.5 py-1.5 text-xs font-ui font-medium text-white shadow-lg opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity duration-100"
  >
    {label}
    {hint && <span className="ml-2 text-white/55">{hint}</span>}
  </span>
);

const railBtn = (active: boolean) =>
  `group relative w-11 h-11 rounded-xl flex items-center justify-center transition-colors duration-150 cursor-pointer
   focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70
   ${active ? 'bg-white/[0.16] text-white' : 'text-white/75 hover:bg-white/[0.08] hover:text-white'}`;

export const AppSidebar: React.FC<AppSidebarProps> = ({
  currentRouteId,
  onNavigate,
  onHomeClick,
  onNewSearch,
  isMobileOpen = false,
  onCloseMobile,
  onSyncClick,
  lastSync,
  workspaces = [],
  activeWorkspace,
  onSwitchWorkspace,
  workspaceSwitchLocked = false,
}) => {
  const auth = useAuth();
  const isLocal = !!auth.info?.local;
  const areas = NAV_AREAS;
  const showSettings = isLocal;

  // Painel da área: abre ao passar o mouse no menu e fecha sozinho quando o mouse sai
  const [hoverOpen, setHoverOpen] = useState(false);
  const [panelArea, setPanelArea] = useState<string>(() => areaOfRoute(currentRouteId) || 'mapas');
  const routeArea = areaOfRoute(currentRouteId);
  const timerRef = useRef<number | null>(null);

  // A tela aberta decide qual área o painel mostra
  useEffect(() => {
    if (routeArea) setPanelArea(routeArea);
  }, [routeArea]);

  const schedule = (open: boolean) => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      setHoverOpen(open);
      // Ao fechar, volta para a área da tela aberta
      if (!open && routeArea) setPanelArea(routeArea);
    }, open ? OPEN_DELAY_MS : CLOSE_DELAY_MS);
  };
  // Trocar de área só quando o mouse para no ícone: atravessar o trilho até o painel não troca
  const areaTimerRef = useRef<number | null>(null);
  const hoverArea = (id: string | null) => {
    if (areaTimerRef.current) window.clearTimeout(areaTimerRef.current);
    if (!id) return;
    // Painel ainda fechado: abre já na área do ícone em que o mouse entrou
    if (!hoverOpen) { setPanelArea(id); return; }
    areaTimerRef.current = window.setTimeout(() => setPanelArea(id), AREA_DWELL_MS);
  };
  useEffect(() => () => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    if (areaTimerRef.current) window.clearTimeout(areaTimerRef.current);
  }, []);

  // No celular o menu é uma gaveta com trilho + painel sempre abertos
  const showPanel = hoverOpen || isMobileOpen;

  // A página recua só o trilho: o painel abre por cima do conteúdo
  useEffect(() => {
    document.documentElement.style.setProperty('--sidebar-width', `${RAIL_PX}px`);
  }, []);

  // Lista de espaços
  const [isWorkspaceMenuOpen, setIsWorkspaceMenuOpen] = useState(false);
  const workspaceMenuRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!isWorkspaceMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (workspaceMenuRef.current && !workspaceMenuRef.current.contains(e.target as globalThis.Node)) {
        setIsWorkspaceMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => { if (e.key === 'Escape') setIsWorkspaceMenuOpen(false); };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [isWorkspaceMenuOpen]);

  // Escape fecha a gaveta no celular
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isMobileOpen && onCloseMobile) onCloseMobile();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isMobileOpen, onCloseMobile]);

  const area = ALL_AREAS.find((a) => a.id === panelArea) || areas[0];
  const syncLabel = formatUltimaSincronizacao(lastSync);

  const go = (item: NavItem) => {
    onNavigate(item);
    if (onCloseMobile) onCloseMobile();
  };

  const renderAreaButton = (a: NavArea) => {
    const isRouteArea = routeArea === a.id;
    const isShown = showPanel && panelArea === a.id;
    const Icon = a.icon;
    return (
      <button
        key={a.id}
        type="button"
        onMouseEnter={() => hoverArea(a.id)}
        onMouseLeave={() => hoverArea(null)}
        onFocus={() => setPanelArea(a.id)}
        onClick={() => { setPanelArea(a.id); setHoverOpen(true); }}
        aria-label={a.title}
        aria-pressed={isShown}
        className={railBtn(isRouteArea || isShown)}
      >
        {isRouteArea && <span className="absolute -left-[14px] inset-y-2 w-[3px] rounded-r bg-white" aria-hidden="true" />}
        <Icon className="w-5 h-5" />
        <RailTip label={a.title} hidden={showPanel} />
      </button>
    );
  };

  return (
    <>
      {isMobileOpen && (
        <div
          onClick={onCloseMobile}
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-40 md:hidden"
          aria-hidden="true"
        />
      )}

      <aside
        onMouseEnter={() => schedule(true)}
        onMouseLeave={() => schedule(false)}
        onFocus={() => schedule(true)}
        onBlur={(e) => {
          // Teclado: fecha quando o foco sai do menu
          if (!e.currentTarget.contains(e.relatedTarget as globalThis.Node | null)) schedule(false);
        }}
        className={`fixed top-0 left-0 h-screen z-40 flex select-none transition-transform duration-200
          ${isMobileOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}`}
        aria-label="Navegação principal"
      >
        {/* Trilho: sempre com todos os ícones */}
        <div className="w-[72px] h-full bg-omni-gradient text-white flex flex-col items-center py-3 gap-1 shrink-0 shadow-xl">
          <button
            type="button"
            onClick={() => { onHomeClick(); if (onCloseMobile) onCloseMobile(); }}
            aria-label="OMNI - Página inicial"
            className="group relative w-11 h-11 flex items-center justify-center rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70 mb-1"
          >
            <img src="/omni-logo-branco.png" alt="" className="w-9 h-9 object-contain opacity-95 group-hover:opacity-100" />
            <RailTip label="OMNI" hint="Beta" hidden={showPanel} />
          </button>

          {activeWorkspace && (
            <div className="relative" ref={workspaceMenuRef}>
              <button
                type="button"
                onClick={() => { if (!workspaceSwitchLocked) setIsWorkspaceMenuOpen((o) => !o); }}
                aria-haspopup="menu"
                aria-expanded={isWorkspaceMenuOpen}
                aria-label={`Espaço: ${activeWorkspace.name}. Trocar de espaço`}
                className={`group relative w-11 h-11 rounded-xl flex items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70
                  ${workspaceSwitchLocked ? 'opacity-60 cursor-not-allowed' : 'hover:bg-white/[0.08] cursor-pointer'}`}
              >
                <span className="w-8 h-8 rounded-lg bg-white text-bradesco-red flex items-center justify-center text-[11px] font-heading font-bold tracking-wide" aria-hidden="true">
                  {activeWorkspace.shortName || '?'}
                </span>
                {!isWorkspaceMenuOpen && (
                  <RailTip label={activeWorkspace.name} hint={workspaceSwitchLocked ? 'aguarde a sincronização' : 'trocar'} hidden={showPanel} />
                )}
              </button>
              {isWorkspaceMenuOpen && (
                <div
                  role="menu"
                  aria-label="Trocar de espaço"
                  className="absolute left-full top-0 ml-3 w-64 rounded-xl bg-white text-omni-ink shadow-2xl border border-omni-line p-1.5 z-50"
                >
                  <div className="px-2.5 pt-1.5 pb-2 text-[11px] text-omni-muted font-ui">Trocar de espaço</div>
                  {workspaces.map((ws) => {
                    const isCurrent = ws.id === activeWorkspace.id;
                    return (
                      <button
                        key={ws.id}
                        type="button"
                        role="menuitemradio"
                        aria-checked={isCurrent}
                        onClick={() => {
                          setIsWorkspaceMenuOpen(false);
                          if (!isCurrent && onSwitchWorkspace) onSwitchWorkspace(ws.id);
                        }}
                        className={`w-full flex items-center gap-2.5 rounded-lg px-2 py-2 text-left text-xs font-ui transition-colors cursor-pointer
                          ${isCurrent ? 'bg-omni-mist font-semibold' : 'hover:bg-omni-mist/70 font-medium'}`}
                      >
                        <span
                          className={`w-7 h-7 rounded-md flex items-center justify-center shrink-0 text-[10.5px] font-heading font-bold
                            ${isCurrent ? 'bg-bradesco-red text-white' : 'bg-omni-mist text-omni-ink border border-omni-line'}`}
                          aria-hidden="true"
                        >
                          {ws.shortName}
                        </span>
                        <span className="flex-1 min-w-0 truncate">{ws.name}</span>
                        {isCurrent && <Check className="w-4 h-4 shrink-0 text-bradesco-red" aria-hidden="true" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <button
            id="sidebar-nova-busca"
            type="button"
            onClick={() => {
              if (onNewSearch) onNewSearch(); else onHomeClick();
              if (onCloseMobile) onCloseMobile();
            }}
            aria-label="Nova busca"
            className={railBtn(false)}
          >
            <Search className="w-5 h-5" />
            <RailTip label="Nova busca" hint="/" hidden={showPanel} />
          </button>

          <div className="w-8 h-px bg-white/15 my-2" aria-hidden="true" />

          <nav aria-label="Áreas" className="flex flex-col items-center gap-1">
            {areas.map(renderAreaButton)}
          </nav>

          <div className="flex-1" />
          <div className="w-8 h-px bg-white/15 my-2" aria-hidden="true" />

          {onSyncClick ? (
            <button
              type="button"
              onClick={() => { onSyncClick(); if (onCloseMobile) onCloseMobile(); }}
              aria-label={`Atualizar do Confluence. Última: ${syncLabel}`}
              className={railBtn(false)}
            >
              <RefreshCw className="w-5 h-5" />
              <RailTip label="Atualizar do Confluence" hint={syncLabel} hidden={showPanel} />
            </button>
          ) : (
            <div
              tabIndex={0}
              aria-label={`Dados atualizados em ${syncLabel}`}
              className="group relative w-11 h-11 rounded-xl flex items-center justify-center text-white/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
            >
              <Clock className="w-5 h-5" />
              <RailTip label="Dados atualizados em" hint={syncLabel} hidden={showPanel} />
            </div>
          )}

          {showSettings && renderAreaButton(SETTINGS_AREA)}

          {auth.info && !auth.info.local && auth.info.email && (
            <button type="button" onClick={auth.logout} aria-label={`Sair (${auth.info.email})`} className={railBtn(false)}>
              <LogOut className="w-5 h-5" />
              <RailTip label="Sair" hint={auth.info.email} hidden={showPanel} />
            </button>
          )}
        </div>

        {/* Painel da área: páginas agrupadas */}
        <div
          className={`h-full bg-white border-r border-omni-line overflow-hidden transition-[width] duration-200 ease-out
            ${showPanel ? 'w-[232px] shadow-2xl' : 'w-0 border-r-0'}`}
          aria-hidden={!showPanel}
        >
          <div className="w-[232px] h-full flex flex-col">
            <div className="flex items-start gap-2 px-4 pt-5 pb-3">
              <div className="flex-1 min-w-0">
                <h2 className="text-[15px] font-heading font-bold text-omni-ink leading-tight">{area.title}</h2>
                <p className="text-[11.5px] text-omni-muted font-ui mt-0.5 leading-snug">{area.description}</p>
              </div>
              {isMobileOpen && (
                <button type="button" onClick={onCloseMobile} aria-label="Fechar menu" className="p-1.5 -mr-1.5 rounded-lg text-omni-muted hover:text-omni-ink hover:bg-omni-mist">
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <nav aria-label={area.title} className="flex-1 overflow-y-auto px-2.5 pb-4 custom-scrollbar">
              {area.groups.map((group, gi) => {
                const items = group.items.filter((i) => !i.localOnly || isLocal);
                if (items.length === 0) return null;
                return (
                  <div key={group.title || gi} className={gi > 0 ? 'mt-3' : ''}>
                    {group.title && (
                      <div className="px-2 pb-1 pt-1 text-[11px] font-ui font-semibold text-omni-muted">{group.title}</div>
                    )}
                    <ul className="space-y-0.5">
                      {items.map((item) => {
                        const Icon = item.icon;
                        const isActive = currentRouteId === item.id;
                        if (item.soon) {
                          return (
                            <li key={item.id}>
                              <div aria-disabled="true" className="flex items-center gap-2.5 h-9 px-2 rounded-lg text-[13px] font-ui text-omni-muted/80 cursor-default">
                                <Icon className="w-4 h-4 shrink-0" />
                                <span className="flex-1 truncate">{item.label}</span>
                                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-omni-mist text-omni-muted">breve</span>
                              </div>
                            </li>
                          );
                        }
                        return (
                          <li key={item.id}>
                            <button
                              type="button"
                              onClick={() => go(item)}
                              tabIndex={showPanel ? 0 : -1}
                              aria-current={isActive ? 'page' : undefined}
                              className={`w-full flex items-center gap-2.5 h-9 px-2 rounded-lg text-[13px] font-ui text-left transition-colors cursor-pointer
                                focus:outline-none focus-visible:ring-2 focus-visible:ring-omni-rubi/40
                                ${isActive ? 'bg-[#FBE9EC] text-[#A3122E] font-semibold' : 'text-omni-ink-secondary hover:bg-omni-mist hover:text-omni-ink font-medium'}`}
                            >
                              <Icon className="w-4 h-4 shrink-0" />
                              <span className="flex-1 truncate">{item.label}</span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                );
              })}
            </nav>

            {activeWorkspace && (
              <div className="border-t border-omni-line px-4 py-3 text-[11px] font-ui text-omni-muted leading-snug">
                <div className="font-semibold text-omni-ink-secondary truncate">{activeWorkspace.name}</div>
                Dados de {syncLabel}
              </div>
            )}
          </div>
        </div>
      </aside>
    </>
  );
};
