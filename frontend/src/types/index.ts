export type ArtifactType = 'RAIZ' | 'NO' | 'MAPA' | 'DOCUMENTACAO' | 'NAO_CLASSIFICADO';
export type MeasurementClass = 'GA4' | 'GA3' | 'HIBRIDO' | 'NAO_CLASSIFICADO';
export type ScreenStatus = 'NOVO' | 'VALIDADO' | 'CORREÇÃO' | 'CORRECAO' | 'EXCLUIR' | 'DESCONTINUAR';
export type ValueType = 'PLACEHOLDER' | 'HARDCODED' | 'JAVASCRIPT_REFERENCE' | 'BOOLEAN' | 'NUMBER' | 'NULL' | 'EMPTY' | 'UNKNOWN';

export interface HeaderField {
  value: string;
  raw_label: string;
  source: string;
}

export interface SemanticHeader {
  produto_servico?: HeaderField;
  numero_task?: HeaderField;
  figma_xd?: HeaderField;
  ga4_stream_id?: HeaderField;
  firebase?: HeaderField;
  gtm_id?: HeaderField;
  dominio?: HeaderField;
  status_homologacao?: HeaderField;
  [key: string]: HeaderField | undefined;
}

export interface ParameterItem {
  name: string;
  name_raw?: string;
  name_normalized?: string;
  path: string;
  path_raw?: string;
  path_normalized?: string;
  raw_value: string;
  normalized_value: string;
  value?: string;
  value_type: ValueType;
  map_id?: string;
  screen_id?: string;
}

export interface SnippetItem {
  snippet_id: string;
  snippet_index?: number;
  map_id: string;
  screen_id: string;
  raw_code: string;
  event_raw: string;
  event_normalized: string;
  base_key: string;
  detected_paths: string[];
  signature: string[];
  pattern_id: string;
  measurement_class: MeasurementClass;
  /** Tipo do código: dataLayer (web), Firebase nativo (Android/iOS) ou objeto solto. */
  code_kind?: 'datalayer' | 'firebase' | 'objeto';
  parameters: ParameterItem[];
  unicode_diagnostics?: {
    type: string;
    mapId: string;
    screenIndex: number | null;
    snippetIndex: number | null;
    stage: string;
    occurrences: number;
  };
}

export interface ScreenItem {
  map_id: string;
  screen_id: string;
  screen_index: number;
  status_raw: string;
  status: ScreenStatus;
  instruction: string;
  /** Print da tela (linha "Tela" do mapa), caminho do Confluence */
  image_name?: string;
  /** Imagem anexada na homologação/evidência */
  evidence_image?: string;
  additional_information?: string;
  evidence?: string;
  /** Linha "Informações Evidência" do mapa: o texto que acompanha a evidência */
  evidence_info?: string;
  snippets: SnippetItem[];
  /** Padrão novo de mapa: status próprio de cada sistema, quando o mapa traz os ícones. */
  status_by_os?: { android?: ScreenStatus; ios?: ScreenStatus };
  /** Etapa da jornada (título de seção da página) em que a tela aparece. */
  section?: string;
  /** Layout em que a tela foi encontrada, quando não é o padrão (ex.: 'print_da_tela'). */
  layout?: string;
}

export interface StatusSummary {
  VALIDADO: number;
  'CORREÇÃO': number;
  NOVO: number;
  EXCLUIR: number;
  DESCONTINUAR: number;
  CORRECAO?: number;
  [key: string]: number | undefined;
}

export interface ParameterSummaryItem {
  path: string;
  name: string;
  occurrences: number;
  screens_count: number;
  distinct_values_count: number;
  distinct_values: string[];
  value_types: Record<string, number>;
}

export interface PatternSummaryItem {
  pattern_id: string;
  event: string;
  signature: string[];
  measurement_class: string;
  count: number;
  screens_count: number;
}

export interface Artifact {
  id: string;
  titulo: string;
  link: string;
  ultima_atualizacao: string;
  responsavel: string;
  versao: number | string;
  nivel: string | number;
  depth?: number;
  taxonomy_depth?: number;
  pai: string;
  parent_id?: string | null;
  parent_title?: string | null;
  ancestor_ids?: string[];
  ancestor_titles?: string[];
  full_path?: string;
  has_children?: boolean;
  children_count?: number;
  is_leaf?: boolean;
  space?: string;
  produto: string;
  subproduto: string;
  produto_id?: string | null;
  subproduto_id?: string | null;
  subproduto_path?: string[];
  subproduto_path_ids?: string[];
  descendant_path_ids?: string[];
  descendant_path_titles?: string[];
  categorias?: string[];
  categoria_ids?: string[];
  artifact_type?: ArtifactType;
  measurement_class?: MeasurementClass;
  header?: SemanticHeader;
  screens?: ScreenItem[];
  status_summary?: StatusSummary;
  declared_status?: string | null;
  calculated_status?: string;
  homologation_status?: 'HOMOLOGADO' | 'PARCIAL' | 'NAO_HOMOLOGADO';
  homologation_percentage?: number;
  validated_screens?: number;
  total_screens?: number;
  homologado?: boolean;
  status_divergent?: boolean;
  divergence_reason?: string;
  parameter_summary?: ParameterSummaryItem[];
  pattern_summary?: PatternSummaryItem[];
  gtm_ids?: string[];
  structural_metadata?: any;
  signature_hash?: string;
  // Retrocompatibilidade
  tipo_mapa: string;
  produto_servico?: string;
  numero_da_task?: string;
  figma_xd?: string;
  propriedade_ga4_stream_id?: string;
  firebase?: string;
  gtm_id?: string;
  dominio_exclusivo_web?: string;
}

export type UserRole =
  | "admin"
  | "gestor360"
  | "estrategico"
  | "artefatos"
  | "eventos";

export type UserStatus = "ativo" | "inativo" | "active";

export interface User {
  id: string;
  name: string;
  nickname?: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  createdAt: string;
  updatedAt?: string;
  lastAccess?: string;
}

export interface SearchResponse {
  total: number;
  resultados: Artifact[];
}

export interface TaxonomyNodeReference {
  id: string;
  name: string;
  depth: number;
}

export interface ResolvedArtifactTaxonomy {
  product: TaxonomyNodeReference | null;
  subproduct: TaxonomyNodeReference | null;
  descendantPath: TaxonomyNodeReference[];
  displayPath: string;
  productKey: string;
  subproductKey: string;
  produto_id: string;
  produto_nome: string;
  subproduto_id: string;
  subproduto_nome: string;
  descendant_path_ids: string[];
  descendant_path_titles: string[];
}

export interface ParameterOccurrenceSummary {
  screenId: string;
  screenIndex: number;
  screenTitle: string;
  snippetIndex: number;
  event: string;
  quality: string;
  qualityLabel: string;
  rawCodePreview: string;
  rawCodeFull?: string;
  matchedTerms: string[];
}

export interface ParameterArtifactGroupSummary {
  artifactId: string;
  totalOccurrences: number;
  uniqueScreensCount: number;
  uniqueSnippetsCount: number;
  bestQuality: string;
  bestQualityLabel: string;
  bestQualityScore: number;
  isPartial: boolean;
  occurrences: ParameterOccurrenceSummary[];
}

export type ContentMatchType =
  | 'EXACT_ID'
  | 'EXACT_TITLE'
  | 'TITLE_PREFIX'
  | 'TITLE_PHRASE'
  | 'ALL_TITLE_TOKENS'
  | 'METADATA'
  | 'TAXONOMY'
  | 'SCREEN_OR_SNIPPET'
  | 'PARTIAL';

export interface ContentMatchSummary {
  artifactId: string;
  matchType: ContentMatchType;
  score: number;
  matchedFields: string[];
  label: string;
}

export interface ActiveSearch {
  mode: 'conteudo' | 'parametros' | 'pergunta';
  query: string;
  resultsCount: number;
  timestamp: number;
  filteredIds: string[];
  parameterCriteria?: any[];
  questionText?: string;
  scope?: 'SNIPPET' | 'SCREEN';
  operator?: 'AND' | 'OR';
  parameterGroups?: Record<string, ParameterArtifactGroupSummary>;
  contentMatches?: Record<string, ContentMatchSummary>;
  matchedTerms?: string[];
  queryKind?: string;
  questionMessage?: string;
  questionMatches?: Record<string, QuestionMatchSummary>;
}

export interface QuestionMatchSummary {
  reason: string;
  evidence: string[];
  confidence: 'ALTA' | 'MEDIA' | 'BAIXA';
  screenId?: string;
  screenIndex?: number;
  screenTitle?: string;
  snippetIndex?: number;
  event?: string;
}


