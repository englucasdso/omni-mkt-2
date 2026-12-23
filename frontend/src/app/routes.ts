/**
 * Rotas do OMNI: fonte única para menu, navegação e leitura da URL.
 * Endereços antigos (/hub-de-artefatos/...) continuam funcionando por redirecionamento.
 */
export type AppView =
  | 'initial'
  | 'results'
  | 'inventory_table'
  | 'produtos_analise'
  | 'parametros_analise'
  | 'insights'
  | 'graph'
  | 'journeys'
  | 'padroes'
  | 'guia'
  | 'saude'
  | 'documentos'
  | 'acessos'
  | 'uso'
  | 'propriedades'
  | 'ga4'
  | 'conversoes'
  | 'tags'
  | 'dimensoes'
  | 'recebidos'
  | 'historico'
  | 'contribuidores';

export const ROUTES: Record<AppView, string> = {
  initial: '/',
  results: '/cards',
  inventory_table: '/inventario',
  produtos_analise: '/mapas/produtos',
  parametros_analise: '/por-parametro',
  insights: '/insights',
  graph: '/conexoes',
  journeys: '/jornadas',
  padroes: '/base-de-padroes',
  guia: '/trilhas',
  saude: '/saude-da-documentacao',
  documentos: '/controle-de-documentos',
  acessos: '/acessos',
  uso: '/uso-do-omni',
  propriedades: '/propriedades-por-produto',
  ga4: '/integracoes/ga4',
  conversoes: '/governanca/eventos-de-conversao',
  tags: '/governanca/tags-e-acionadores',
  dimensoes: '/governanca/parametros-e-dimensoes',
  recebidos: '/governanca/eventos-recebidos',
  historico: '/governanca/historico-de-mudancas',
  contribuidores: '/contribuidores',
};

const VIEW_BY_PATH: Record<string, AppView> = Object.fromEntries(
  Object.entries(ROUTES).map(([view, path]) => [path, view as AppView])
);

/** Tela correspondente a um caminho (sem barra no final). */
export function viewFromPath(pathname: string): AppView | null {
  const p = pathname.replace(/\/+$/, '') || '/';
  return VIEW_BY_PATH[p] ?? null;
}

/** Endereços antigos → novos. Devolve null se o caminho não for legado. */
export function legacyRedirect(pathname: string): string | null {
  const p = pathname.replace(/\/+$/, '') || '/';
  if (p === '/home' || p === '/overview' || p === '/hub-de-eventos') return ROUTES.initial;
  if (p === '/insights/resumo-executivo' || p === '/insights-operacionais') return ROUTES.insights;
  if (p === '/hub-de-artefatos') return ROUTES.initial;
  if (p === '/guia-de-tagueamento') return ROUTES.guia;
  // PR 85: Produtos saiu do Painel e foi para Mapas; Parâmetros › No GA4 virou Governança › Dimensões
  if (p === '/por-produto') return ROUTES.produtos_analise;
  if (p.startsWith('/hub-de-artefatos/')) {
    const rest = p.slice('/hub-de-artefatos'.length);
    if (rest === '/insights/resumo-executivo' || rest === '/insights-operacionais') return ROUTES.insights;
    return viewFromPath(rest) ? rest : ROUTES.initial;
  }
  return null;
}
