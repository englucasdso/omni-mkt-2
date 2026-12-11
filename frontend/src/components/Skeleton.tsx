import React from 'react';
import { PageHeader } from './PageHeader';

/** Bloco cinza com brilho que ocupa o lugar do conteúdo enquanto ele carrega. */
export const Skeleton: React.FC<{ className?: string; style?: React.CSSProperties }> = ({ className = '', style }) => (
  <span aria-hidden="true" className={`omni-skeleton block rounded-md ${className}`} style={style} />
);

/** Moldura com a mesma classe dos painéis reais, para borda, raio e sombra baterem. */
const Panel: React.FC<{ className?: string; children?: React.ReactNode }> = ({ className = '', children }) => (
  <div className={`panel ${className}`}>{children}</div>
);

/** O seletor "Por chave / Por valor" já no lugar e com o texto real: ele não depende dos dados. */
const Segmento: React.FC = () => (
  <div className="inline-flex gap-[3px] bg-[#F1F3F6] rounded-[10px] p-[3px] font-ui text-[12.5px]">
    <span className="h-[30px] px-3 rounded-lg flex items-center bg-white text-omni-ink font-semibold shadow-[0_1px_2px_rgba(0,0,0,0.08)]">Por chave</span>
    <span className="h-[30px] px-3 rounded-lg flex items-center text-omni-ink-secondary font-medium">Por valor</span>
  </div>
);

const range = (n: number) => Array.from({ length: n }, (_, i) => i);

/*
 * As medidas abaixo vêm das telas reais (1440 px de largura): altura de cada card,
 * espaçamentos e colunas. O esqueleto ocupa exatamente o lugar do conteúdo,
 * para a troca não "pular" quando os dados chegam.
 */

/** Cards: contador e cards de 183 px, com as quatro linhas de cada card. */
export const CardListSkeleton: React.FC<{ count?: number }> = ({ count = 5 }) => (
  <>
    <div className="h-4 px-1"><Skeleton className="h-3.5 w-44" /></div>
    <div className="flex flex-col gap-3">
      {range(count).map((i) => (
        <Panel key={i} className="p-6">
          <div className="h-[19px] flex items-center justify-between"><Skeleton className="h-3 w-20" /><Skeleton className="h-3 w-28" /></div>
          <div className="mt-3 h-[26px] flex items-center"><Skeleton className="h-5" style={{ width: `${34 - (i % 3) * 5}%` }} /></div>
          <div className="mt-3 h-[25px] flex items-center gap-2"><Skeleton className="h-6 w-14 rounded-md" /><Skeleton className="h-6 w-36 rounded-md" /><Skeleton className="h-2 w-24 rounded-full" /></div>
          <div className="mt-[14px] h-[25px] flex items-center justify-between"><Skeleton className="h-3.5 w-24" /><Skeleton className="h-3.5 w-48" /></div>
        </Panel>
      ))}
    </div>
  </>
);

/** Inventário: contador, tabela de 642 px com cabeçalho de 41 px e linhas de 59 px. */
const TableSkeleton: React.FC = () => (
  <>
    <div className="h-[33px]"><Skeleton className="h-3.5 w-44" /></div>
    <div className="mt-6 overflow-hidden rounded-xl border border-omni-line shadow-neu-card bg-white h-[642px]">
      <div className="h-[41px] grid grid-cols-[2fr_1fr_1.4fr_1fr_1fr_1fr_1.2fr] gap-4 px-4 items-center bg-[#FAFAFB] border-b border-omni-line">
        {range(7).map((i) => <Skeleton key={i} className="h-3 w-16" />)}
      </div>
      {range(10).map((r) => (
        <div key={r} className="h-[59px] grid grid-cols-[2fr_1fr_1.4fr_1fr_1fr_1fr_1.2fr] gap-4 px-4 items-center border-b border-omni-line-subtle">
          <div className="space-y-1.5"><Skeleton className="h-3.5 w-40" /><Skeleton className="h-3 w-20" /></div>
          <Skeleton className="h-5 w-20 rounded-md" />
          <Skeleton className="h-5 w-28 rounded-md" />
          <Skeleton className="h-3.5 w-20" />
          <Skeleton className="h-3.5 w-6" />
          <Skeleton className="h-3.5 w-16" />
          <Skeleton className="h-3.5 w-28" />
        </div>
      ))}
    </div>
  </>
);

const KpiTile: React.FC<{ className: string }> = ({ className }) => (
  <Panel className={`p-5 ${className}`}><Skeleton className="h-3 w-20" /><Skeleton className="h-8 w-16 mt-3" /><Skeleton className="h-3 w-32 mt-3" /></Panel>
);

/** Insights: quatro números (121 px), dois painéis (311 px), status (146 px), alertas (139 px). */
const InsightsSkeleton: React.FC = () => (
  <>
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">{range(4).map((i) => <KpiTile key={i} className="h-[121px]" />)}</div>
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <Panel className="lg:col-span-7 h-[311px] p-6 space-y-4"><Skeleton className="h-4 w-48" /><Skeleton className="h-3 w-full rounded-full" /><Skeleton className="h-3 w-2/3" /><Skeleton className="h-3 w-full rounded-full mt-8" /><Skeleton className="h-3 w-1/2" /></Panel>
      <Panel className="lg:col-span-5 h-[311px] p-6 space-y-4"><Skeleton className="h-4 w-32" /><div className="flex items-center gap-4"><Skeleton className="h-[76px] w-[76px] rounded-full" /><div className="space-y-2 flex-1"><Skeleton className="h-3.5 w-40" /><Skeleton className="h-3 w-48" /></div></div><Skeleton className="h-3 w-full rounded-full mt-6" /><Skeleton className="h-3 w-2/3" /></Panel>
    </div>
    <Panel className="h-[146px] p-6"><Skeleton className="h-4 w-32" /><div className="grid grid-cols-5 gap-3 mt-4">{range(5).map((i) => <Skeleton key={i} className="h-14 rounded-lg" />)}</div></Panel>
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">{range(5).map((i) => <Panel key={i} className="h-[139px] p-5"><Skeleton className="h-8 w-8 rounded-lg" /><Skeleton className="h-6 w-14 mt-3" /><Skeleton className="h-3 w-32 mt-2" /></Panel>)}</div>
    <Panel className="h-[356px] p-6 space-y-4"><Skeleton className="h-4 w-48" />{range(6).map((i) => <Skeleton key={i} className="h-7 w-full rounded-lg" />)}</Panel>
  </>
);

/** Por produto: cards de 143 px à esquerda e o detalhe à direita. */
const ProdutoSkeleton: React.FC = () => (
  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
    <div className="lg:col-span-5 space-y-3">
      {range(4).map((i) => (
        <div key={i} className="p-5 rounded-2xl border border-omni-line bg-white h-[143px]">
          <div className="flex justify-between"><Skeleton className="h-4 w-28" /><Skeleton className="h-5 w-20 rounded-full" /></div>
          <Skeleton className="h-3 w-32 mt-2" />
          <div className="grid grid-cols-3 gap-4 mt-5">{range(3).map((c) => <div key={c} className="space-y-1.5 flex flex-col items-center"><Skeleton className="h-2.5 w-12" /><Skeleton className="h-3.5 w-10" /></div>)}</div>
        </div>
      ))}
    </div>
    <div className="lg:col-span-7">
      <Panel className="p-6 md:p-8 space-y-6 h-[640px]">
        <div className="flex justify-between"><div className="space-y-2"><Skeleton className="h-3 w-36" /><Skeleton className="h-6 w-28" /></div><Skeleton className="h-8 w-32 rounded-lg" /></div>
        <Skeleton className="h-3 w-56" />
        <div className="grid grid-cols-5 gap-3">{range(5).map((i) => <Skeleton key={i} className="h-14 rounded-lg" />)}</div>
        <Skeleton className="h-16 w-full rounded-xl" />
        <div className="grid grid-cols-4 gap-3">{range(4).map((i) => <Skeleton key={i} className="h-16 rounded-lg" />)}</div>
      </Panel>
    </div>
  </div>
);

/** Por parâmetro: linhas de 79 px à esquerda e o detalhe (648 px) à direita. */
const ParametroSkeleton: React.FC = () => (
  <>
  <Segmento />
  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
    <div className="lg:col-span-5 flex flex-col gap-3">
      {range(8).map((i) => (
        <div key={i} className="p-4 rounded-2xl border border-omni-line bg-white h-[79px]">
          <div className="flex justify-between"><Skeleton className="h-3.5 w-28" /><Skeleton className="h-5 w-12 rounded-full" /></div>
          <Skeleton className="h-3 w-52 mt-3" />
        </div>
      ))}
    </div>
    <div className="lg:col-span-7">
      <Panel className="p-6 md:p-8 space-y-6 h-[648px]">
        <div className="space-y-2"><Skeleton className="h-3 w-36" /><Skeleton className="h-6 w-28" /></div>
        <div className="grid grid-cols-3 gap-3">{range(3).map((i) => <Skeleton key={i} className="h-[72px] rounded-xl" />)}</div>
        <Skeleton className="h-3 w-48" />
        <Skeleton className="h-14 w-full rounded-2xl" />
        <Skeleton className="h-3 w-48" />
        <div className="space-y-2">{range(3).map((i) => <Skeleton key={i} className="h-[66px] w-full rounded-xl" />)}</div>
      </Panel>
    </div>
  </div>
  </>
);

/** Saúde dos mapas: três situações (136 px), a nota, dois painéis (258 px) e a lista. */
const SaudeSkeleton: React.FC = () => (
  <>
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">{range(3).map((i) => <Panel key={i} className="p-5 h-[136px]"><Skeleton className="h-3 w-24" /><Skeleton className="h-8 w-28 mt-3" /><Skeleton className="h-3 w-full mt-3" /><Skeleton className="h-3 w-1/2 mt-1.5" /></Panel>)}</div>
    <div className="h-4 -mt-2"><Skeleton className="h-3 w-80" /></div>
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <Panel className="lg:col-span-7 h-[258px] p-6 space-y-4"><Skeleton className="h-4 w-44" /><Skeleton className="h-3 w-2/3" />{range(4).map((i) => <Skeleton key={i} className="h-3 w-full" />)}</Panel>
      <Panel className="lg:col-span-5 h-[258px] p-6 space-y-4"><Skeleton className="h-4 w-32" /><Skeleton className="h-3 w-2/3" />{range(4).map((i) => <Skeleton key={i} className="h-3 w-full" />)}</Panel>
    </div>
    <Panel className="h-[520px] p-6 space-y-4"><Skeleton className="h-4 w-36" /><div className="flex gap-2">{range(4).map((i) => <Skeleton key={i} className="h-7 w-24 rounded-lg" />)}</div>{range(8).map((i) => <Skeleton key={i} className="h-3.5 w-full" />)}</Panel>
  </>
);

/** Conexões: a moldura de 800 px da árvore. */
const ConexoesSkeleton: React.FC = () => (
  <div className="h-[800px] rounded-[40px] border border-gray-100 bg-gray-50/30 flex items-center justify-center">
    <div className="flex items-center gap-12">
      <Skeleton className="h-12 w-32 rounded-xl" />
      <div className="flex flex-col gap-4">{range(4).map((i) => <Skeleton key={i} className="h-12 w-40 rounded-xl" />)}</div>
    </div>
  </div>
);

export type ViewSkeletonKind = 'cards' | 'inventario' | 'insights' | 'produto' | 'parametro' | 'saude' | 'conexoes' | 'jornadas' | 'documentos' | 'padroes' | 'trilhas' | 'acessos' | 'ga4' | 'conversoes' | 'tags' | 'dimensoes' | 'recebidos' | 'historico';

/** Os mesmos títulos, caminhos e textos das telas reais, para nada mudar de lugar quando os dados chegam. */
const HEADERS: Record<ViewSkeletonKind, { title: string; subtitle: string; caminho?: string[] }> = {
  cards: { title: 'Cards', caminho: ['Mapas', 'Cards'], subtitle: 'Todos os artefatos sincronizados. Use Nova busca para encontrar por nome, parâmetro ou pergunta.' },
  inventario: { title: 'Tabela', caminho: ['Mapas', 'Tabela'], subtitle: 'A base completa em formato de tabela, com classificação, produto, responsável e data de atualização.' },
  insights: { title: 'Insights', caminho: ['Análises', 'Insights'], subtitle: 'Tamanho do inventário, homologação, o que ainda é Universal Analytics e onde agir primeiro. Clique em um número para abrir os artefatos.' },
  produto: { title: 'Produtos', caminho: ['Análises', 'Produtos'], subtitle: 'Maturidade da mensuração de cada produto e subproduto: telas, homologação e padrão GA4.' },
  parametro: { title: 'Parâmetros', caminho: ['Análises', 'Parâmetros'], subtitle: 'As chaves e os valores usados nos códigos de disparo dos mapas.' },
  saude: { title: 'Saúde dos mapas', caminho: ['Governança', 'Documentação'], subtitle: '' },
  conexoes: { title: 'Árvore', caminho: ['Mapas', 'Árvore'], subtitle: 'A árvore do Confluence como ela é: produtos, subprodutos e os mapas dentro de cada um. Clique no número de um nó para abrir os filhos.' },
  jornadas: { title: 'Jornadas', caminho: ['Mapas', 'Jornadas'], subtitle: 'A sequência de telas de um mapa, agrupada por etapa.' },
  documentos: { title: 'Documentos', caminho: ['Governança', 'Documentação'], subtitle: 'Documentação da MarTech com dono, ciclo de revisão e conteúdo do Confluence.' },
  padroes: { title: 'Padrões', caminho: ['Governança', 'Documentação'], subtitle: 'Regras de parâmetros tiradas dos documentos importados do Confluence.' },
  trilhas: { title: 'Trilhas', caminho: ['Conhecimento', 'Trilhas'], subtitle: 'Caminhos de leitura pela documentação do time. Os documentos continuam no Confluence, com os autores de cada um; aqui você segue a ordem e marca o que já leu.' },
  acessos: { title: 'Acessos', caminho: ['Configurações', 'Administração'], subtitle: 'Quem pode usar o OMNI pela rede. Cada pessoa entra com um código enviado no e-mail.' },
  ga4: { title: 'GA4 e Tag Manager · conexão', subtitle: '' },
  conversoes: { title: 'Eventos de conversão', subtitle: '' },
  tags: { title: 'Tags e acionadores', subtitle: '' },
  dimensoes: { title: 'Parâmetros e dimensões', subtitle: '' },
  recebidos: { title: 'Eventos recebidos', subtitle: '' },
  historico: { title: 'Histórico de mudanças', subtitle: '' },
};

/** Telas de Governança: o próprio esqueleto desenha o cabeçalho delas. */
const SEM_CABECALHO: ViewSkeletonKind[] = ['conversoes', 'tags', 'dimensoes', 'recebidos', 'historico'];

/** Jornadas: os três seletores no topo e a área do quadro. */
const JornadasSkeleton: React.FC = () => (
  <div className="space-y-6 pt-2">
    <div className="flex justify-center gap-6">
      {['w-56', 'w-64', 'w-[440px]'].map((w) => (
        <div key={w} className="space-y-2"><Skeleton className="h-3 w-16" /><Skeleton className={`h-10 ${w} rounded-lg`} /></div>
      ))}
    </div>
    <Panel className="h-[60vh]" />
  </div>
);

/** Lista de blocos (Padrões, Trilhas, Acessos, GA4). */
const BlocosSkeleton: React.FC<{ n: number; altura: string }> = ({ n, altura }) => (
  <div className="space-y-3 pt-2">
    {range(n).map((i) => <Panel key={i} className={`p-5 space-y-3 ${altura}`}><Skeleton className="h-4 w-40" /><Skeleton className="h-3 w-2/3" /></Panel>)}
  </div>
);

/** Qual esqueleto mostrar para cada endereço do OMNI. */
const KIND_BY_PATH: Record<string, ViewSkeletonKind> = {
  '/cards': 'cards', '/inventario': 'inventario', '/insights': 'insights', '/por-produto': 'produto',
  '/por-parametro': 'parametro', '/saude-da-documentacao': 'saude', '/conexoes': 'conexoes', '/jornadas': 'jornadas',
  '/controle-de-documentos': 'documentos', '/base-de-padroes': 'padroes', '/trilhas': 'trilhas',
  '/acessos': 'acessos', '/integracoes/ga4': 'ga4',
  '/governanca/eventos-de-conversao': 'conversoes', '/governanca/tags-e-acionadores': 'tags', '/governanca/parametros-e-dimensoes': 'dimensoes', '/governanca/eventos-recebidos': 'recebidos', '/governanca/historico-de-mudancas': 'historico',
};

/** Esqueleto da tela que está abrindo, pelo endereço. Sem correspondência, não mostra nada. */
export const RouteSkeleton: React.FC<{ pathname: string }> = ({ pathname }) => {
  const kind = KIND_BY_PATH[pathname.replace(/\/+$/, '') || '/'];
  return kind ? <ViewSkeleton kind={kind} /> : null;
};

/**
 * Esqueleto de cada tela, no formato e na posição do conteúdo real.
 * O título e o texto da tela aparecem na hora; só a área dos dados fica carregando.
 * Usado quando os dados da tela ainda não chegaram (a abertura do OMNI usa a tela de espera).
 */
export const ViewSkeleton: React.FC<{ kind: ViewSkeletonKind; showHeader?: boolean }> = ({ kind, showHeader = true }) => {
  const h = HEADERS[kind];
  return (
    <div role="status" aria-live="polite" className={kind === 'inventario' ? 'pb-20' : 'space-y-6 pb-20'}>
      {showHeader && kind !== 'saude' && !SEM_CABECALHO.includes(kind) && (kind === 'ga4'
        ? <h2 className="text-xl font-heading font-bold text-omni-ink">{h.title}</h2>
        : <PageHeader title={h.title} caminho={h.caminho} subtitle={h.subtitle || undefined} />)}
      {showHeader && kind === 'saude' && (
        <div className="max-w-3xl pt-6">
          <nav aria-label="Caminho" className="text-xs text-omni-muted font-ui mb-1.5">Governança › Documentação</nav>
          <h2 className="text-[26px] font-heading font-bold tracking-[-0.02em] text-omni-ink leading-tight">{h.title}</h2>
          <Skeleton className="h-3.5 w-[520px] max-w-full mt-3" />
        </div>
      )}
      {kind === 'cards' && <CardListSkeleton />}
      {kind === 'inventario' && <TableSkeleton />}
      {kind === 'insights' && <InsightsSkeleton />}
      {kind === 'produto' && <ProdutoSkeleton />}
      {kind === 'parametro' && <ParametroSkeleton />}
      {kind === 'saude' && <SaudeSkeleton />}
      {kind === 'conexoes' && <ConexoesSkeleton />}
      {kind === 'jornadas' && <JornadasSkeleton />}
      {kind === 'documentos' && <TableSkeleton />}
      {(kind === 'padroes' || kind === 'trilhas') && <BlocosSkeleton n={4} altura="min-h-[96px]" />}
      {kind === 'acessos' && <BlocosSkeleton n={2} altura="min-h-[180px]" />}
      {kind === 'ga4' && <BlocosSkeleton n={4} altura="min-h-[88px]" />}
      {(kind === 'conversoes' || kind === 'tags' || kind === 'dimensoes' || kind === 'recebidos' || kind === 'historico') && (
        <div className="pt-6">
          <Skeleton className="h-3 w-48" /><Skeleton className="h-7 w-64 mt-3" /><Skeleton className="h-3.5 w-[520px] mt-3" /><Skeleton className="h-7 w-80 mt-4 rounded-full" />
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 mt-[22px]">{range(4).map((i) => <Skeleton key={i} className="h-[108px] rounded-xl" />)}</div>
          <Skeleton className="h-[360px] w-full rounded-xl mt-[18px]" />
        </div>
      )}
      {/* Por último, para não deslocar o espaçamento entre os blocos */}
      <span className="sr-only">Carregando {h.title.toLowerCase()}…</span>
    </div>
  );
};
