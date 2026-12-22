import type { AppView } from './routes';

/**
 * Estrutura do menu (PR 65, aprovada em 15/12/2026): 5 destinos + Configurações.
 * Cada destino é uma tela só, com as visões num seletor na linha do título.
 * O título da tela é o nome do destino; cada visão tem a sua frase de explicação.
 */
export type DestinoId = 'mapas' | 'painel' | 'parametros' | 'ga4gtm' | 'conhecimento' | 'configuracoes';

export interface Visao { id: AppView; rotulo: string; subtitulo: string; adminOnly?: boolean; localOnly?: boolean }
export interface Destino { id: DestinoId; titulo: string; visoes: Visao[] }

export const DESTINOS: Destino[] = [
  {
    id: 'mapas', titulo: 'Mapas', visoes: [
      { id: 'results', rotulo: 'Cards', subtitulo: 'Todos os mapas sincronizados do Confluence, com status e filtros.' },
      { id: 'inventory_table', rotulo: 'Tabela', subtitulo: 'A base completa em linhas, com classificação, produto, responsável e data.' },
      { id: 'graph', rotulo: 'Árvore', subtitulo: 'A árvore do Confluence como ela é: produtos, subprodutos e os mapas de cada um.' },
      { id: 'journeys', rotulo: 'Jornadas', subtitulo: 'As telas de um mapa na ordem das etapas, com o print de cada uma.' },
    ],
  },
  {
    id: 'painel', titulo: 'Painel', visoes: [
      { id: 'insights', rotulo: 'Visão geral', subtitulo: 'Como está a mensuração do banco e onde agir primeiro.' },
      { id: 'produtos_analise', rotulo: 'Produtos', subtitulo: 'Homologação e qualidade da documentação por produto.' },
      { id: 'saude', rotulo: 'Saúde dos mapas', subtitulo: 'O que falta ou está errado em cada mapa.' },
    ],
  },
  {
    id: 'parametros', titulo: 'Parâmetros', visoes: [
      { id: 'parametros_analise', rotulo: 'Nos mapas', subtitulo: 'As chaves e os valores que os mapas enviam.' },
      { id: 'dimensoes', rotulo: 'No GA4', subtitulo: 'O que o mapa envia e o que o GA4 registra como dimensão.' },
      { id: 'padroes', rotulo: 'Padrões', subtitulo: 'Como cada parâmetro deve ser escrito.' },
    ],
  },
  {
    id: 'ga4gtm', titulo: 'GA4 e GTM', visoes: [
      { id: 'recebidos', rotulo: 'Eventos recebidos', subtitulo: 'O que chega no GA4, conferido tela a tela com os mapas.' },
      { id: 'conversoes', rotulo: 'Conversões', subtitulo: 'As conversões do GA4, com e sem mapa.' },
      { id: 'tags', rotulo: 'Tags e acionadores', subtitulo: 'O que está publicado no Tag Manager.' },
      { id: 'historico', rotulo: 'Histórico', subtitulo: 'O que mudou no GA4 e no Tag Manager.' },
    ],
  },
  {
    id: 'conhecimento', titulo: 'Conhecimento', visoes: [
      { id: 'guia', rotulo: 'Trilhas', subtitulo: 'Os documentos do time na ordem certa para aprender.' },
      { id: 'documentos', rotulo: 'Documentos', subtitulo: 'Os guias e padrões oficiais do time e a revisão de cada um.' },
    ],
  },
  {
    id: 'configuracoes', titulo: 'Configurações', visoes: [
      { id: 'acessos', rotulo: 'Acessos', subtitulo: 'Quem entra no OMNI e com qual papel.', adminOnly: true },
      { id: 'uso', rotulo: 'Uso', subtitulo: 'Quem usou o OMNI e o que abriu. Só admin vê esta tela.', adminOnly: true },
      { id: 'propriedades', rotulo: 'Propriedades', subtitulo: 'Qual propriedade do GA4 vale para cada produto, em produção e em homologação. Só admin.', adminOnly: true },
      { id: 'ga4', rotulo: 'Integrações', subtitulo: 'A conta Google e o proxy que o OMNI usa para ler o GA4 e o Tag Manager.', localOnly: true },
    ],
  },
];

/** Destino de uma tela (ou null para telas fora do menu, como a busca e Contribuidores). */
export function destinoDaTela(view: string): Destino | null {
  return DESTINOS.find((d) => d.visoes.some((v) => v.id === view)) || null;
}

/** Visões que a pessoa pode abrir (admin e máquina do servidor). */
export function visoesPermitidas(d: Destino, { admin, local }: { admin: boolean; local: boolean }): Visao[] {
  return d.visoes.filter((v) => (!v.adminOnly || admin) && (!v.localOnly || local));
}
