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
  BookOpen,
  HeartPulse,
  FileCheck2,
  Tags,
  BookA,
  Lock,
  GraduationCap,
  UserCheck,
  LogOut,
  Check,
  Settings,
  Landmark,
  ChartPie,
  Scale,
  ChartNoAxesCombined,
  Boxes,
  Route as RouteIcon,
  GitCompareArrows,
  BadgeCheck,
  Star,
  Activity,
  SlidersHorizontal,
  History,
  ShieldCheck,
  Plug,
} from 'lucide-react';
import { formatUltimaSincronizacao } from '../utils/helpers';
import type { Workspace } from '../services/workspace';
import { avisoDaAutomatica, type ConfluenceAutomatica } from '../services/api';

export interface NavItem {
  id: string;
  label: string;
  path: string;
  icon: React.ComponentType<{ className?: string }>;
  /** Uma linha curta, embaixo do nome, dizendo o que a página mostra */
  hint?: string;
  /** Módulo do roadmap: aparece em cinza com "breve" e não abre tela. */
  soon?: boolean;
  /** Só aparece na máquina do servidor. */
  localOnly?: boolean;
  /** Só para o admin do OMNI (em qualquer máquina) */
  adminOnly?: boolean;
  /** Só para quem acessa pelo IP (some na máquina do servidor) */
  remoteOnly?: boolean;
}

/** Área do menu: um ícone no trilho e, no painel, as páginas dela. */
interface NavArea {
  id: string;
  title: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  /** question: a pergunta que o grupo responde, embaixo do título */
  groups: { title?: string; question?: string; items: NavItem[] }[];
  localOnly?: boolean;
}

export const NAV_AREAS: NavArea[] = [
  {
    id: 'mapas',
    title: 'Mapas',
    description: 'Os mapas do Confluence e como se ligam',
    icon: Layers,
    groups: [{
      items: [
        { id: 'results', label: 'Cards', path: ROUTES.results, icon: LayoutList, hint: 'Todos os mapas, com status e filtros' },
        { id: 'inventory_table', label: 'Tabela', path: ROUTES.inventory_table, icon: Table2, hint: 'A base inteira em linhas, para comparar' },
        { id: 'graph', label: 'Árvore', path: ROUTES.graph, icon: Network, hint: 'Produto, subproduto e mapa, como no Confluence' },
        { id: 'journeys', label: 'Jornadas', path: ROUTES.journeys, icon: Route, hint: 'A sequência de telas de um mapa' },
      ],
    }],
  },
  {
    id: 'analises',
    title: 'Análises',
    description: 'Números e padrões da mensuração',
    icon: ChartPie,
    groups: [{
      items: [
        { id: 'produtos_analise', label: 'Produtos', path: ROUTES.produtos_analise, icon: Boxes, hint: 'Homologação e qualidade por produto' },
        { id: 'parametros_analise', label: 'Parâmetros', path: ROUTES.parametros_analise, icon: Tag, hint: 'Chaves e valores usados nos mapas, como os CTAs' },
        { id: 'insights', label: 'Insights', path: ROUTES.insights, icon: Sparkles, hint: 'Os números da mensuração num só lugar' },
      ],
    }],
  },
  {
    id: 'governanca',
    title: 'Governança',
    description: 'Documentação, rastreabilidade e coleta',
    icon: Landmark,
    groups: [
      {
        title: 'Documentação',
        question: 'Os mapas estão bem documentados?',
        items: [
          { id: 'saude', label: 'Saúde dos mapas', path: ROUTES.saude, icon: HeartPulse, hint: 'O que falta ou está errado em cada mapa' },
          { id: 'documentos', label: 'Documentos', path: ROUTES.documentos, icon: FileCheck2, hint: 'Os guias e padrões oficiais do time' },
          { id: 'padroes', label: 'Padrões', path: ROUTES.padroes, icon: Scale, hint: 'Como cada parâmetro deve ser escrito' },
        ],
      },
      {
        title: 'Rastreabilidade',
        question: 'O que está no mapa existe de verdade?',
        items: [
          { id: 'em_breve_cobertura', label: 'Cobertura ponta a ponta', path: '', icon: RouteIcon, soon: true },
          { id: 'em_breve_divergencias', label: 'Divergências', path: '', icon: GitCompareArrows, soon: true },
          { id: 'em_breve_homologacao', label: 'Homologação real', path: '', icon: BadgeCheck, soon: true },
        ],
      },
      {
        title: 'Conversões e coleta',
        question: 'O que chega e o que importa?',
        items: [
          { id: 'conversoes', label: 'Eventos de conversão', path: ROUTES.conversoes, icon: Star, hint: 'Conversões do GA4 com e sem mapa' },
          { id: 'recebidos', label: 'Eventos recebidos', path: ROUTES.recebidos, icon: Activity, hint: 'Tudo o que chegou no GA4 em 30 dias' },
          { id: 'dimensoes', label: 'Parâmetros e dimensões', path: ROUTES.dimensoes, icon: SlidersHorizontal, hint: 'O que o mapa envia e o GA4 registra' },
        ],
      },
      {
        title: 'Implementação e mudanças',
        question: 'O que está configurado e quem mexeu?',
        items: [
          { id: 'tags', label: 'Tags e acionadores', path: ROUTES.tags, icon: Tags, hint: 'O que está publicado no Tag Manager' },
          { id: 'historico', label: 'Histórico de mudanças', path: ROUTES.historico, icon: History, hint: 'O que mudou no GA4 e no Tag Manager' },
        ],
      },
      {
        title: 'Privacidade',
        question: 'Estamos protegendo dado pessoal?',
        items: [
          { id: 'em_breve_privacidade', label: 'Dados pessoais e consentimento', path: '', icon: ShieldCheck, soon: true },
        ],
      },
    ],
  },
  {
    id: 'conhecimento',
    title: 'Conhecimento',
    description: 'Para consultar e aprender',
    icon: GraduationCap,
    groups: [{
      items: [
        { id: 'guia', label: 'Trilhas', path: ROUTES.guia, icon: BookOpen, hint: 'Os documentos na ordem certa para aprender' },
        { id: 'em_breve_glossario', label: 'Glossário', path: '', icon: BookA, soon: true, hint: 'O que quer dizer cada termo' },
      ],
    }],
  },
];

/** Configurações fica no rodapé do trilho: Ambiente para todos; Acessos só na máquina do servidor. */
const SETTINGS_AREA: NavArea = {
  id: 'configuracoes',
  title: 'Configurações',
  description: 'Ambiente, acessos e integrações',
  icon: Settings,
  groups: [
    {
      title: 'Administração',
      items: [
        { id: 'acessos', label: 'Acessos', path: ROUTES.acessos, icon: UserCheck, adminOnly: true, hint: 'Quem entra no OMNI e com qual papel' },
      ],
    },
    {
      title: 'Integrações',
      items: [
        { id: 'ga4', label: 'GA4 e Tag Manager · conexão', path: ROUTES.ga4, icon: Plug, localOnly: true, hint: 'A conta Google que o OMNI usa para ler' },
      ],
    },
  ],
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
  /** Atualização automática do Confluence (horários e a última rodada) */
  syncAutomatica?: ConfluenceAutomatica | null;
  workspaces?: Workspace[];
  activeWorkspace?: Workspace;
  onSwitchWorkspace?: (id: string) => void;
  workspaceSwitchLocked?: boolean;
}

const RAIL_PX = 72; // trilho fechado (só ícones); a página recua só isso
const RAIL_OPEN_PX = 188; // trilho aberto ao passar o mouse, com os nomes
const PANEL_PX = 288;
const OPEN_DELAY_MS = 80; // evita abrir quando o mouse só atravessa o trilho
const CLOSE_DELAY_MS = 200; // evita fechar ao escorregar um pouco para fora


const railBtn = (active: boolean) =>
  `group relative w-full h-11 rounded-xl flex items-center gap-3 px-[18px] transition-colors duration-150 cursor-pointer overflow-hidden
   focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70
   ${active ? 'bg-white/[0.16] text-white' : 'text-white/80 hover:bg-white/[0.08] hover:text-white'}`;

/** Nome ao lado do ícone: aparece quando o trilho abre */
const RailLabel: React.FC<{ show: boolean; children: React.ReactNode }> = ({ show, children }) => (
  <span className={`text-[13.5px] font-ui font-medium whitespace-nowrap transition-opacity duration-150 ${show ? 'opacity-100' : 'opacity-0'}`}>{children}</span>
);

export const AppSidebar: React.FC<AppSidebarProps> = ({
  currentRouteId,
  onNavigate,
  onHomeClick,
  onNewSearch,
  isMobileOpen = false,
  onCloseMobile,
  onSyncClick,
  lastSync,
  syncAutomatica,
  workspaces = [],
  activeWorkspace,
  onSwitchWorkspace,
  workspaceSwitchLocked = false,
}) => {
  const auth = useAuth();
  const isLocal = !!auth.info?.local;
  const isAdmin = (auth.info?.papel || (isLocal ? 'admin' : 'leitor')) === 'admin';
  const areas = NAV_AREAS;

  // Passar o mouse no trilho abre os nomes ao lado dos ícones.
  // O painel branco com as páginas abre só no clique numa área. Tirar o mouse fecha tudo.
  const [hoverOpen, setHoverOpen] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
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
      if (!open) {
        setPanelOpen(false);
        // Ao fechar, volta para a área da tela aberta
        if (routeArea) setPanelArea(routeArea);
      }
    }, open ? OPEN_DELAY_MS : CLOSE_DELAY_MS);
  };
  useEffect(() => () => { if (timerRef.current) window.clearTimeout(timerRef.current); }, []);

  // No celular o menu é uma gaveta com trilho + painel sempre abertos
  const showPanel = panelOpen || isMobileOpen;
  const railOpen = hoverOpen || showPanel;

  // A página recua só o trilho: o painel abre por cima do conteúdo
  useEffect(() => {
    document.documentElement.style.setProperty('--sidebar-width', `${RAIL_PX}px`);
  }, []);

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
  const avisoAuto = avisoDaAutomatica(syncAutomatica || null);
  const textoAuto = syncAutomatica?.ligada ? `Atualiza sozinho às ${syncAutomatica.horarios.join(' e ')}.` : '';
  const dicaSync = [avisoAuto, textoAuto].filter(Boolean).join(' ');
  const pontoAviso = avisoAuto ? <span className="absolute left-[30px] top-2 w-2.5 h-2.5 rounded-full bg-[#F59E0B] ring-2 ring-omni-bordo" aria-hidden="true" /> : null;

  const go = (item: NavItem) => {
    onNavigate(item);
    if (onCloseMobile) onCloseMobile();
  };

  const renderAreaButton = (a: NavArea) => {
    // Um destaque só: com o painel aberto, a área que ele mostra; fechado, a área da tela aberta
    const isShown = showPanel && panelArea === a.id;
    const isRouteArea = !showPanel && routeArea === a.id;
    const Icon = a.icon;
    return (
      <button
        key={a.id}
        type="button"
        onClick={() => {
          // Clicar na área aberta fecha o painel; em outra, troca
          if (panelOpen && panelArea === a.id) setPanelOpen(false);
          else { setPanelArea(a.id); setPanelOpen(true); }
        }}
        aria-label={a.title}
        aria-pressed={isShown}
        className={railBtn(isRouteArea || isShown)}
      >
        <Icon className="w-5 h-5 shrink-0" />
        <RailLabel show={railOpen}>{a.title}</RailLabel>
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
        {/* Trilho: só ícones; ao passar o mouse abre com os nomes ao lado, por cima da página */}
        <div
          className="h-full bg-omni-gradient text-white flex flex-col items-stretch px-2 py-3 gap-1 shrink-0 shadow-xl transition-[width] duration-200 ease-out"
          style={{ width: railOpen ? RAIL_OPEN_PX : RAIL_PX }}
        >
          <button
            type="button"
            onClick={() => { onHomeClick(); if (onCloseMobile) onCloseMobile(); }}
            aria-label="OMNI - Página inicial"
            className="group relative h-11 flex items-center gap-3 px-[10px] rounded-xl overflow-hidden focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70 mb-4"
          >
            <img src="/omni-logo-branco.png" alt="" className="w-9 h-9 shrink-0 object-contain opacity-95 group-hover:opacity-100" />
            <span className={`text-[17px] font-heading font-bold tracking-wide whitespace-nowrap transition-opacity duration-150 ${railOpen ? 'opacity-100' : 'opacity-0'}`}>OMNI</span>
          </button>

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
            <Search className="w-5 h-5 shrink-0" />
            <RailLabel show={railOpen}>Buscar</RailLabel>
          </button>

          <div className="mx-3 h-px bg-white/15 my-2" aria-hidden="true" />

          <nav aria-label="Áreas" className="flex flex-col gap-1">
            {areas.map(renderAreaButton)}
          </nav>

          <div className="flex-1" />
          <div className="mx-3 h-px bg-white/15 my-2" aria-hidden="true" />

          {onSyncClick ? (
            <button
              type="button"
              onClick={() => { onSyncClick(); if (onCloseMobile) onCloseMobile(); }}
              aria-label={`Atualizar do Confluence. Última: ${syncLabel}. ${dicaSync}`}
              title={dicaSync || undefined}
              className={`${railBtn(false)} relative`}
            >
              {pontoAviso}
              <RefreshCw className="w-5 h-5 shrink-0" />
              <span className={`flex flex-col items-start leading-tight transition-opacity duration-150 ${railOpen ? 'opacity-100' : 'opacity-0'}`}>
                <span className="text-[13.5px] font-ui font-medium whitespace-nowrap">Atualizar</span>
                <span className={`text-[10.5px] whitespace-nowrap ${avisoAuto ? 'text-[#FCD34D]' : 'text-white/60'}`}>{avisoAuto ? 'Automática não rodou' : syncLabel}</span>
              </span>
            </button>
          ) : (
            <div
              tabIndex={0}
              aria-label={`Dados atualizados em ${syncLabel}. ${dicaSync}`}
              title={dicaSync || undefined}
              className="group relative w-full h-11 rounded-xl flex items-center gap-3 px-[18px] overflow-hidden text-white/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
            >
              {pontoAviso}
              <Clock className="w-5 h-5 shrink-0" />
              <span className={`flex flex-col items-start leading-tight transition-opacity duration-150 ${railOpen ? 'opacity-100' : 'opacity-0'}`}>
                <span className="text-[13.5px] font-ui font-medium whitespace-nowrap">Atualizado</span>
                <span className="text-[10.5px] text-white/60 whitespace-nowrap">{syncLabel}</span>
              </span>
            </div>
          )}

          {renderAreaButton(SETTINGS_AREA)}

          {auth.info && !auth.info.local && auth.info.email && (
            <button type="button" onClick={auth.logout} aria-label={`Sair (${auth.info.email})`} className={railBtn(false)}>
              <LogOut className="w-5 h-5 shrink-0" />
              <RailLabel show={railOpen}>Sair</RailLabel>
            </button>
          )}
        </div>

        {/* Painel da área: páginas agrupadas */}
        <div
          className={`h-full bg-white border-r border-omni-line overflow-hidden transition-[width] duration-200 ease-out
            ${showPanel ? 'w-[268px] shadow-2xl' : 'w-0 border-r-0'}`}
          aria-hidden={!showPanel}
        >
          <div className="w-[268px] h-full flex flex-col">
            <div className="flex items-start gap-2 px-4 pt-5 pb-3">
              <div className="flex-1 min-w-0">
                <h2 className="text-[15px] font-heading font-bold text-omni-ink leading-tight">{area.title}</h2>
              </div>
              {isMobileOpen && (
                <button type="button" onClick={onCloseMobile} aria-label="Fechar menu" className="p-1.5 -mr-1.5 rounded-lg text-omni-muted hover:text-omni-ink hover:bg-omni-mist">
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <nav aria-label={area.title} className="flex-1 overflow-y-auto px-2.5 pb-4 custom-scrollbar">
              {area.id === SETTINGS_AREA.id && workspaces.length > 0 && (
                <div className="mb-3">
                  <div className="px-2 pb-1 pt-1 text-[11px] font-ui font-semibold text-omni-muted">Ambiente</div>
                  <ul className="space-y-0.5" role="radiogroup" aria-label="Ambiente">
                    {workspaces.map((ws) => {
                      const isCurrent = ws.id === activeWorkspace?.id;
                      return (
                        <li key={ws.id}>
                          <button
                            type="button"
                            role="radio"
                            aria-checked={isCurrent}
                            disabled={workspaceSwitchLocked && !isCurrent}
                            tabIndex={showPanel ? 0 : -1}
                            title={workspaceSwitchLocked && !isCurrent ? 'Aguarde a atualização terminar para trocar de ambiente' : undefined}
                            onClick={() => { if (!isCurrent && onSwitchWorkspace) onSwitchWorkspace(ws.id); if (onCloseMobile) onCloseMobile(); }}
                            className={`w-full flex items-center gap-2.5 h-10 px-2 rounded-lg text-[13px] font-ui text-left transition-colors
                              ${isCurrent ? 'bg-[#FBE9EC] text-[#A3122E] font-semibold' : 'text-omni-ink-secondary hover:bg-omni-mist hover:text-omni-ink font-medium cursor-pointer'}
                              disabled:opacity-50 disabled:cursor-not-allowed`}
                          >
                            <span className={`w-7 h-7 rounded-md flex items-center justify-center shrink-0 text-[10.5px] font-heading font-bold
                              ${isCurrent ? 'bg-bradesco-red text-white' : 'bg-omni-mist text-omni-ink border border-omni-line'}`} aria-hidden="true">
                              {ws.shortName}
                            </span>
                            <span className="flex-1 truncate">{ws.name}</span>
                            {isCurrent && <Check className="w-4 h-4 shrink-0" aria-hidden="true" />}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
              {area.groups.map((group, gi) => {
                const items = group.items.filter((i) => (!i.localOnly || isLocal) && (!i.adminOnly || isAdmin) && (!i.remoteOnly || !isLocal));
                // Grupo só com itens "breve" (nada para abrir ainda) fica escondido
                if (items.length === 0 || (group.title && items.every((i) => i.soon))) return null;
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
                              <div aria-disabled="true" className="flex items-start gap-2.5 min-h-9 py-2 px-2 rounded-lg text-[13px] font-ui text-omni-muted/80 cursor-default">
                                <Icon className="w-4 h-4 shrink-0 mt-px" />
                                <span className="flex-1 min-w-0">
                                  <span className="flex items-center gap-1.5"><span className="truncate">{item.label}</span><span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-omni-mist text-omni-muted">breve</span></span>
                                  {item.hint && <span className="block text-[11.5px] leading-snug text-omni-muted/80 font-normal mt-0.5">{item.hint}</span>}
                                </span>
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
                              className={`w-full flex items-start gap-2.5 min-h-9 py-2 px-2 rounded-lg text-[13px] font-ui text-left transition-colors cursor-pointer
                                focus:outline-none focus-visible:ring-2 focus-visible:ring-omni-rubi/40
                                ${isActive ? 'bg-[#FBE9EC] text-[#A3122E] font-semibold' : 'text-omni-ink-secondary hover:bg-omni-mist hover:text-omni-ink font-medium'}`}
                            >
                              <Icon className="w-4 h-4 shrink-0 mt-px" />
                              <span className="flex-1 min-w-0">
                                <span className="block truncate">{item.label}</span>
                                {item.hint && <span className={`block text-[11.5px] leading-snug font-normal mt-0.5 ${isActive ? 'text-[#A3122E]/75' : 'text-omni-muted'}`}>{item.hint}</span>}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                );
              })}
            </nav>

            {/* A data da última atualização fica só no trilho vermelho (Atualizar); o painel branco é só para as páginas */}
          </div>
        </div>
      </aside>
    </>
  );
};
