import React, { useRef, useState } from 'react';
import { MEASUREMENT_CONFIGS, ORDERED_MEASUREMENT_CLASSES } from '../domain/measurement';
import { 
  Search, 
  X, 
  RotateCcw, 
  AlertTriangle 
} from 'lucide-react';
import { 
  SidebarFilterPopover, 
  FilterSegmentedRow, 
  FilterSearchableSingle, 
  FilterMultiSelectSearchable 
} from './SidebarFilterPopover';
import { BotaoFiltros, FilterToggle, EtiquetasAtivas, type FiltroAtivo } from './SidebarFilterPopover';
import { createPortal } from 'react-dom';

import { CardFilters, CardFilterOptions, countCardFilters } from '../domain/filters/cardFilters';

export /** Bolinhas coloridas no painel de Filtros (mesmas cores das etiquetas do OMNI) */
const CORES_HOMOLOGACAO: Record<string, string> = { HOMOLOGADO: '#10b981', PARCIAL: '#eab308', NAO_HOMOLOGADO: '#ef4444', NAO_CALCULAVEL: '#94a3b8' };
const CORES_STATUS: Record<string, string> = { 'VALIDADO': '#10b981', 'CORREÇÃO': '#ef4444', 'NOVO': '#eab308', 'EXCLUIR': '#94a3b8', 'DESCONTINUAR': '#64748b' };
const CORES_MENSURACAO: Record<string, string> = { GA4: '#F59E0B', GA3: '#8B5CF6', HIBRIDO: '#3B82F6' };

/** Filtros ativos à vista, logo abaixo da barra do topo da tela (fora do painel) */
const FiltrosAtivosNaTela: React.FC<{ ativos: FiltroAtivo[]; limpar: () => void }> = ({ ativos, limpar }) => {
  const [alvo, setAlvo] = React.useState<HTMLElement | null>(null);
  React.useEffect(() => { setAlvo(document.getElementById('omni-filtros-ativos')); }, []);
  if (!alvo || ativos.length === 0) return null;
  return createPortal(<EtiquetasAtivas ativos={ativos} limpar={limpar} />, alvo);
};

interface SidebarContextualAreaProps {
  currentRouteId: string;
  /** Quantos resultados a tela mostra com os filtros de agora (para o botão "Mostrar N") */
  contagemResultados?: number;

  // Cards (results)
  cardSearch: string;
  onCardSearchChange: (val: string) => void;
  cardSort: 'relevancia' | 'recentes' | 'antigos' | 'az' | 'za';
  onCardSortChange: (val: 'relevancia' | 'recentes' | 'antigos' | 'az' | 'za') => void;
  hasActiveSearch?: boolean;
  cardFilters: CardFilters;
  onCardFiltersChange: (val: CardFilters) => void;
  cardFilterOptions: CardFilterOptions;
  isCardFilterActive: boolean;
  onResetCardFilters: () => void;

  // Inventário (inventory_table)
  tableFilter: string;
  onTableFilterChange: (val: string) => void;
  inventoryFilters: {
    tipo_mapa: string[];
    measurement_class: string[];
    produto: string[];
    subproduto: string[];
    parametro: string[];
    ano: string[];
  };
  onInventoryFiltersChange: (newFilters: any) => void;
  filterOptions: {
    tipoArtefato: { v: string; l: string }[];
    classificacao: { v: string; l: string }[];
    produtos: { v: string; l: string }[];
    subprodutos: { v: string; l: string }[];
    parametros: { v: string; l: string }[];
    anos: { v: string; l: string }[];
  };
  onlyWithoutResponsible: boolean;
  onToggleOnlyWithoutResponsible: () => void;
  onlyWithoutSubproduct: boolean;
  onToggleOnlyWithoutSubproduct: () => void;
  onlyDivergent: boolean;
  onToggleOnlyDivergent: () => void;
  isInventoryFilterActive: boolean;
  onResetInventoryFilters: () => void;

  // Por Produto (produtos_analise)
  productSearch: string;
  onProductSearchChange: (val: string) => void;
  productSubprodutoFilter: string;
  onProductSubprodutoFilterChange: (val: string) => void;
  availableProductSubprodutos: string[];
  isProductFilterActive: boolean;
  onResetProductFilters: () => void;

  // Por Parâmetro (parametros_analise)
  paramSearch: string;
  onParamSearchChange: (val: string) => void;
  isParamFilterActive: boolean;
  onResetParamFilters: () => void;

  // Insights (insights) - Não possui busca!
  insightsProductFilter: string;
  onInsightsProductFilterChange: (val: string) => void;
  availableInsightsProducts: string[];
  insightsSubprodutoFilter: string;
  onInsightsSubprodutoFilterChange: (val: string) => void;
  availableInsightsSubprodutos: string[];
  insightsMeasurementFilter: string;
  onInsightsMeasurementFilterChange: (val: string) => void;
  isInsightsFilterActive: boolean;
  onResetInsightsFilters: () => void;
}

export const SidebarContextualArea: React.FC<SidebarContextualAreaProps> = ({
  currentRouteId,
  contagemResultados,

  // Cards
  cardSearch,
  onCardSearchChange,
  cardSort,
  onCardSortChange,
  hasActiveSearch = false,
  cardFilters,
  onCardFiltersChange,
  cardFilterOptions,
  isCardFilterActive,
  onResetCardFilters,

  // Inventário
  tableFilter,
  onTableFilterChange,
  inventoryFilters,
  onInventoryFiltersChange,
  filterOptions,
  onlyWithoutResponsible,
  onToggleOnlyWithoutResponsible,
  onlyWithoutSubproduct,
  onToggleOnlyWithoutSubproduct,
  onlyDivergent,
  onToggleOnlyDivergent,
  isInventoryFilterActive,
  onResetInventoryFilters,

  // Por Produto
  productSearch,
  onProductSearchChange,
  productSubprodutoFilter,
  onProductSubprodutoFilterChange,
  availableProductSubprodutos,
  isProductFilterActive,
  onResetProductFilters,

  // Por Parâmetro
  paramSearch,
  onParamSearchChange,
  isParamFilterActive,
  onResetParamFilters,

  // Insights
  insightsProductFilter,
  onInsightsProductFilterChange,
  availableInsightsProducts,
  insightsSubprodutoFilter,
  onInsightsSubprodutoFilterChange,
  availableInsightsSubprodutos,
  insightsMeasurementFilter,
  onInsightsMeasurementFilterChange,
  isInsightsFilterActive,
  onResetInsightsFilters,
}) => {
  // Estado para controlar abertura do popover flutuante
  const [isPopoverOpen, setIsPopoverOpen] = useState(false);
  const filterButtonRef = useRef<HTMLButtonElement>(null);

  // 1. CARDS (results)
  if (currentRouteId === 'results') {
    const defaultSort = hasActiveSearch ? 'relevancia' : 'recentes';
    let activeFiltersCount = 0;
    if (cardSort !== defaultSort) activeFiltersCount++;
    activeFiltersCount += countCardFilters(cardFilters);
    const setFilter = (patch: Partial<CardFilters>) => onCardFiltersChange({ ...cardFilters, ...patch });
    const nomeDe = (lista: { v: string; l: string }[], v: string) => (lista.find((o) => o.v === v)?.l || v).replace(/\s*\(\d[\d.]*\)$/, '');
    const ROTULO_ORDEM: Record<string, string> = { relevancia: 'Relevância', recentes: 'Mais recentes', antigos: 'Mais antigos', az: 'A a Z', za: 'Z a A' };
    const ativosCards: FiltroAtivo[] = [
      ...(cardSort !== defaultSort ? [{ chave: 'ordem', rotulo: `Ordem: ${ROTULO_ORDEM[cardSort]}`, remover: () => onCardSortChange(defaultSort as any) }] : []),
      ...(cardFilters.divergente ? [{ chave: 'div', rotulo: 'Só divergentes', remover: () => setFilter({ divergente: false }) }] : []),
      ...(['tipo', 'homologacao', 'statusTela', 'mensuracao', 'produto', 'responsavel', 'ano'] as const).flatMap((k) =>
        (cardFilters[k] as string[]).map((v) => ({
          chave: `${k}:${v}`,
          rotulo: nomeDe(cardFilterOptions[k], v),
          remover: () => setFilter({ [k]: (cardFilters[k] as string[]).filter((x) => x !== v) } as Partial<CardFilters>),
        }))),
    ];

    const sortOptions = [
      ...(hasActiveSearch || cardSort === 'relevancia'
        ? [{ value: 'relevancia' as const, label: 'Relevância' }]
        : []),
      { value: 'recentes' as const, label: 'Mais recentes' },
      { value: 'antigos' as const, label: 'Mais antigos' },
      { value: 'az' as const, label: 'A a Z' },
      { value: 'za' as const, label: 'Z a A' },
    ];

    return (
      <div className="flex items-center gap-2 min-w-0" id="sidebar-contextual-cards">
        {/* Busca dentro dos cards exibidos (nome, ID, task, GTM, parâmetros...) */}
        <div className="relative w-[260px] shrink-0">
          <Search className="w-3.5 h-3.5 text-omni-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none shrink-0" />
          <input
            type="text"
            placeholder="Filtrar cards: nome, task, GTM..."
            value={cardSearch}
            onChange={(e) => onCardSearchChange(e.target.value)}
            className="w-full pl-8 pr-7 h-8 bg-white border border-omni-line rounded-lg text-xs font-ui text-omni-ink placeholder:text-omni-muted focus:outline-none focus:ring-2 focus:ring-omni-rubi/20 focus:border-omni-rubi transition-all truncate"
          />
          {cardSearch && (
            <button
              type="button"
              onClick={() => onCardSearchChange('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-omni-muted hover:text-omni-ink p-0.5"
              title="Limpar busca"
              aria-label="Limpar busca"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        {/* Botão de Refinar Resultados (Abre o Popover Flutuante) */}
        <BotaoFiltros ref={filterButtonRef} aberto={isPopoverOpen} contagem={activeFiltersCount} onClick={() => setIsPopoverOpen(!isPopoverOpen)} />
        <FiltrosAtivosNaTela ativos={ativosCards} limpar={onResetCardFilters} />

        {/* Popover Flutuante rendered via Portal */}
        <SidebarFilterPopover
          isOpen={isPopoverOpen}
          onClose={() => setIsPopoverOpen(false)}
          anchorRef={filterButtonRef}
          title="Filtros dos Cards"
          activeCount={activeFiltersCount}
          onResetAll={onResetCardFilters}
          ativos={ativosCards}
          resultado={typeof contagemResultados === 'number' ? { n: contagemResultados, rotulo: 'resultados', rotuloUm: 'resultado' } : undefined}
        >
          {/* Ordenação */}
          <FilterSegmentedRow
            label="Ordenar"
            value={cardSort}
            onChange={(v) => onCardSortChange(v)}
            options={sortOptions}
          />


          <FilterToggle
            label="Só divergentes"
            explicacao="Mapas em que o status do cabeçalho não bate com o status calculado pelas telas."
            checked={cardFilters.divergente}
            onChange={(v) => setFilter({ divergente: v })}
          />

          <FilterMultiSelectSearchable
            label="Tipo de Artefato"
            options={cardFilterOptions.tipo}
            values={cardFilters.tipo}
            onChange={(vals) => setFilter({ tipo: vals })}
            placeholder="Buscar tipo de artefato..."
          />

          <FilterMultiSelectSearchable
            label="Homologação do mapa"
            cores={CORES_HOMOLOGACAO}
            options={cardFilterOptions.homologacao}
            values={cardFilters.homologacao}
            onChange={(vals) => setFilter({ homologacao: vals })}
            placeholder="Buscar homologação..."
          />

          <FilterMultiSelectSearchable
            label="Tem tela em"
            cores={CORES_STATUS}
            options={cardFilterOptions.statusTela}
            values={cardFilters.statusTela}
            onChange={(vals) => setFilter({ statusTela: vals })}
            placeholder="Buscar status..."
          />

          <FilterMultiSelectSearchable
            label="Mensuração"
            cores={CORES_MENSURACAO}
            options={cardFilterOptions.mensuracao}
            values={cardFilters.mensuracao}
            onChange={(vals) => setFilter({ mensuracao: vals })}
            placeholder="Buscar classificação..."
          />

          <FilterMultiSelectSearchable
            label="Produto"
            options={cardFilterOptions.produto}
            values={cardFilters.produto}
            onChange={(vals) => setFilter({ produto: vals })}
            placeholder="Buscar produto..."
          />

          <FilterMultiSelectSearchable
            label="Responsável"
            options={cardFilterOptions.responsavel}
            values={cardFilters.responsavel}
            onChange={(vals) => setFilter({ responsavel: vals })}
            placeholder="Buscar responsável..."
          />

          <FilterMultiSelectSearchable
            label="Ano"
            options={cardFilterOptions.ano}
            values={cardFilters.ano}
            onChange={(vals) => setFilter({ ano: vals })}
            placeholder="Buscar ano..."
          />
        </SidebarFilterPopover>
      </div>
    );
  }

  // 2. INVENTÁRIO (inventory_table)
  if (currentRouteId === 'inventory_table') {
    const activeMultiCount = Object.values(inventoryFilters).filter(
      (arr) => arr && arr.length > 0 && !arr.includes('all')
    ).length;
    const togglesCount = (onlyWithoutResponsible ? 1 : 0) + (onlyWithoutSubproduct ? 1 : 0) + (onlyDivergent ? 1 : 0);
    const totalActiveCount = activeMultiCount + togglesCount;
    const OPCOES_TABELA: Record<string, { v: string; l: string }[]> = {
      tipo_mapa: filterOptions.tipoArtefato, measurement_class: filterOptions.classificacao, produto: filterOptions.produtos,
      subproduto: filterOptions.subprodutos, parametro: filterOptions.parametros, ano: filterOptions.anos,
    };
    const ativosTabela: FiltroAtivo[] = [
      ...(onlyDivergent ? [{ chave: 'div', rotulo: 'Só divergentes', remover: onToggleOnlyDivergent }] : []),
      ...(onlyWithoutResponsible ? [{ chave: 'resp', rotulo: 'Sem responsável', remover: onToggleOnlyWithoutResponsible }] : []),
      ...(onlyWithoutSubproduct ? [{ chave: 'sub', rotulo: 'Sem subproduto', remover: onToggleOnlyWithoutSubproduct }] : []),
      ...Object.entries(inventoryFilters).flatMap(([k, vals]) => ((vals as string[]) || []).filter((v) => v !== 'all').map((v) => ({
        chave: `${k}:${v}`,
        rotulo: ((OPCOES_TABELA[k] || []).find((o) => o.v === v)?.l || v).replace(/\s*\(\d[\d.]*\)$/, ''),
        remover: () => onInventoryFiltersChange({ ...inventoryFilters, [k]: (vals as string[]).filter((x) => x !== v) }),
      }))),
    ];

    return (
      <div className="flex items-center gap-2 min-w-0" id="sidebar-contextual-inventory">
        {/* Campo de Busca Reativo */}
        <div className="relative w-[260px] shrink-0">
          <Search className="w-3.5 h-3.5 text-omni-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none shrink-0" />
          <input
            type="text"
            placeholder="Filtrar: nome, task, GTM..."
            value={tableFilter}
            onChange={(e) => onTableFilterChange(e.target.value)}
            className="w-full pl-8 pr-7 h-8 bg-white border border-omni-line rounded-lg text-xs font-ui text-omni-ink placeholder:text-omni-muted focus:outline-none focus:ring-2 focus:ring-omni-rubi/20 focus:border-omni-rubi transition-all truncate"
          />
          {tableFilter && (
            <button
              type="button"
              onClick={() => onTableFilterChange('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-omni-muted hover:text-omni-ink p-0.5"
              title="Limpar busca"
              aria-label="Limpar busca"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        {/* Botão de Filtros */}
        <BotaoFiltros ref={filterButtonRef} aberto={isPopoverOpen} contagem={totalActiveCount} onClick={() => setIsPopoverOpen(!isPopoverOpen)} />
        <FiltrosAtivosNaTela ativos={ativosTabela} limpar={onResetInventoryFilters} />

        {/* Popover Flutuante */}
        <SidebarFilterPopover
          isOpen={isPopoverOpen}
          onClose={() => setIsPopoverOpen(false)}
          anchorRef={filterButtonRef}
          title="Filtros do Inventário"
          activeCount={totalActiveCount}
          onResetAll={onResetInventoryFilters}
          ativos={ativosTabela}
          resultado={typeof contagemResultados === 'number' ? { n: contagemResultados, rotulo: 'linhas', rotuloUm: 'linha' } : undefined}
        >
          <div className="space-y-4">
            <FilterToggle label="Só divergentes" explicacao="Status do cabeçalho diferente do calculado pelas telas." checked={onlyDivergent} onChange={onToggleOnlyDivergent} />
            <FilterToggle label="Sem responsável" checked={onlyWithoutResponsible} onChange={onToggleOnlyWithoutResponsible} />
            <FilterToggle label="Sem subproduto" checked={onlyWithoutSubproduct} onChange={onToggleOnlyWithoutSubproduct} />
          </div>

          {/* Artefato */}
          <FilterMultiSelectSearchable
            label="Tipo de Artefato"
            options={filterOptions.tipoArtefato}
            values={inventoryFilters.tipo_mapa || []}
            onChange={(vals) => onInventoryFiltersChange({ ...inventoryFilters, tipo_mapa: vals })}
            placeholder="Buscar tipo de artefato..."
          />

          {/* Mensuração */}
          <FilterMultiSelectSearchable
            label="Mensuração"
            options={filterOptions.classificacao}
            values={inventoryFilters.measurement_class || []}
            onChange={(vals) => onInventoryFiltersChange({ ...inventoryFilters, measurement_class: vals })}
            placeholder="Buscar classificação..."
          />

          {/* Produto */}
          <FilterMultiSelectSearchable
            label="Produto"
            options={filterOptions.produtos}
            values={inventoryFilters.produto || []}
            onChange={(vals) => onInventoryFiltersChange({ ...inventoryFilters, produto: vals })}
            placeholder="Buscar produto..."
          />

          {/* Subproduto */}
          <FilterMultiSelectSearchable
            label="Subproduto"
            options={filterOptions.subprodutos}
            values={inventoryFilters.subproduto || []}
            onChange={(vals) => onInventoryFiltersChange({ ...inventoryFilters, subproduto: vals })}
            placeholder="Buscar subproduto..."
          />

          {/* Parâmetro */}
          <FilterMultiSelectSearchable
            label="Parâmetro"
            options={filterOptions.parametros}
            values={inventoryFilters.parametro || []}
            onChange={(vals) => onInventoryFiltersChange({ ...inventoryFilters, parametro: vals })}
            placeholder="Buscar parâmetro..."
          />

          {/* Ano */}
          <FilterMultiSelectSearchable
            label="Ano"
            options={filterOptions.anos}
            values={inventoryFilters.ano || []}
            onChange={(vals) => onInventoryFiltersChange({ ...inventoryFilters, ano: vals })}
            placeholder="Buscar ano..."
          />
        </SidebarFilterPopover>
      </div>
    );
  }

  // 3. POR PRODUTO (produtos_analise)
  if (currentRouteId === 'produtos_analise') {
    const isFiltered = productSubprodutoFilter !== 'TODOS' && productSubprodutoFilter !== 'all';

    return (
      <div className="flex items-center gap-2 min-w-0" id="sidebar-contextual-product">
        {/* Campo de Busca Reativo */}
        <div className="relative w-[260px] shrink-0">
          <Search className="w-3.5 h-3.5 text-omni-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none shrink-0" />
          <input
            type="text"
            placeholder="Filtrar produtos..."
            value={productSearch}
            onChange={(e) => onProductSearchChange(e.target.value)}
            className="w-full pl-8 pr-7 h-8 bg-white border border-omni-line rounded-lg text-xs font-ui text-omni-ink placeholder:text-omni-muted focus:outline-none focus:ring-2 focus:ring-omni-rubi/20 focus:border-omni-rubi transition-all truncate"
          />
          {productSearch && (
            <button
              type="button"
              onClick={() => onProductSearchChange('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-omni-muted hover:text-omni-ink p-0.5"
              title="Limpar busca"
              aria-label="Limpar busca"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        {/* Botão de Filtros */}
        <BotaoFiltros ref={filterButtonRef} aberto={isPopoverOpen} contagem={(isFiltered) ? 1 : 0} onClick={() => setIsPopoverOpen(!isPopoverOpen)} />

        {/* Popover Flutuante */}
        <SidebarFilterPopover
          isOpen={isPopoverOpen}
          onClose={() => setIsPopoverOpen(false)}
          anchorRef={filterButtonRef}
          title="Filtros de Produtos"
          activeCount={isFiltered ? 1 : 0}
          onResetAll={onResetProductFilters}
        >
          <FilterSearchableSingle
            label="Subproduto"
            options={availableProductSubprodutos}
            value={productSubprodutoFilter}
            onChange={onProductSubprodutoFilterChange}
            allOptionLabel="Todos os subprodutos"
            placeholder="Buscar subproduto..."
          />
        </SidebarFilterPopover>
      </div>
    );
  }

  // 4. POR PARÂMETRO (parametros_analise)
  if (currentRouteId === 'parametros_analise') {
    return (
      <div className="flex items-center gap-2 min-w-0" id="sidebar-contextual-param">
        {/* Campo de Busca Reativo */}
        <div className="relative w-[260px] shrink-0">
          <Search className="w-3.5 h-3.5 text-omni-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none shrink-0" />
          <input
            type="text"
            placeholder="Buscar parâmetro/valor..."
            value={paramSearch}
            onChange={(e) => onParamSearchChange(e.target.value)}
            className="w-full pl-8 pr-7 h-8 bg-white border border-omni-line rounded-lg text-xs font-ui text-omni-ink placeholder:text-omni-muted focus:outline-none focus:ring-2 focus:ring-omni-rubi/20 focus:border-omni-rubi transition-all truncate"
          />
          {paramSearch && (
            <button
              type="button"
              onClick={() => onParamSearchChange('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-omni-muted hover:text-omni-ink p-0.5"
              title="Limpar busca"
              aria-label="Limpar busca"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        {isParamFilterActive && (
          <button
            type="button"
            onClick={onResetParamFilters}
            className="h-8 flex items-center gap-1 px-2.5 rounded-lg text-xs font-medium text-omni-bordo hover:bg-red-50 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3 h-3 text-omni-bordo" />
            <span>Limpar</span>
          </button>
        )}
      </div>
    );
  }

  // 5. INSIGHTS (insights) - Não possui busca! Mostrar apenas filtros de produto, nível 2 e mensuração.
  if (currentRouteId === 'insights') {
    let activeInsightsCount = 0;
    if (insightsProductFilter !== 'all') activeInsightsCount++;
    if (insightsSubprodutoFilter !== 'all') activeInsightsCount++;
    if (insightsMeasurementFilter !== 'all') activeInsightsCount++;

    return (
      <div className="flex items-center gap-2 min-w-0" id="sidebar-contextual-insights">
        {/* Botão de Filtros */}
        <BotaoFiltros ref={filterButtonRef} aberto={isPopoverOpen} contagem={activeInsightsCount} onClick={() => setIsPopoverOpen(!isPopoverOpen)} />

        {/* Popover Flutuante */}
        <SidebarFilterPopover
          isOpen={isPopoverOpen}
          onClose={() => setIsPopoverOpen(false)}
          anchorRef={filterButtonRef}
          title="Filtros de indicadores"
          activeCount={activeInsightsCount}
          onResetAll={onResetInsightsFilters}
        >
          {/* Produto */}
          <FilterSearchableSingle
            label="Produto"
            options={availableInsightsProducts}
            value={insightsProductFilter}
            onChange={onInsightsProductFilterChange}
            allOptionLabel="Todos os produtos"
            placeholder="Buscar produto..."
          />

          {/* Nível 2 / Subproduto */}
          <FilterSearchableSingle
            label="Subproduto"
            options={availableInsightsSubprodutos}
            value={insightsSubprodutoFilter}
            onChange={onInsightsSubprodutoFilterChange}
            allOptionLabel="Todos os subprodutos"
            placeholder="Buscar subproduto..."
          />

          {/* Mensuração */}
          <FilterSegmentedRow
            label="Mensuração"
            value={insightsMeasurementFilter}
            onChange={onInsightsMeasurementFilterChange}
            options={[
              { value: 'all', label: 'Todas as classificações' },
              ...ORDERED_MEASUREMENT_CLASSES.filter((m) => m !== 'NAO_CLASSIFICADO').map((m) => ({ value: m, label: MEASUREMENT_CONFIGS[m].label })),
            ]}
          />
        </SidebarFilterPopover>
      </div>
    );
  }

  // Conexões (graph) e outras rotas não possuem filtros contextuais adicionais
  return null;
};
