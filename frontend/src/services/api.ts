/**
 * Arquivo: api.ts
 * Propósito: Centralizar todas as requisições (chamadas de rede) que o Frontend faz para o Backend.
 * Ter isso separado torna o código dos componentes mais limpo e facilita a manutenção, 
 * caso a url da API ou a forma de buscar os dados mude no futuro.
 */

import { guarded, CircuitOpenError } from '../resilience/circuitBreaker';
import { sanitizeStandardDoc } from '../domain/padroes/sanitize';
import { StandardDoc } from '../domain/padroes/types';
import { getActiveWorkspaceId, Workspace, FALLBACK_WORKSPACES } from './workspace';

/** Parâmetro do espaço ativo para as rotas de dados. */
function workspaceParam() {
  return `workspace=${encodeURIComponent(getActiveWorkspaceId())}`;
}

/**
 * Pode atualizar do Confluence? Só na máquina onde o OMNI está instalado.
 * Também traz quando o inventário do espaço ativo foi gravado.
 * Se o servidor não responder, assume que não pode (o botão fica escondido).
 */
/** Atualização automática do Confluence: horários e o resultado da última rodada */
export interface ConfluenceAutomatica {
  ligada: boolean;
  horarios: string[];
  proxima: string | null;
  ultima: { horario: string; em: string; ok: boolean; resultados: { espaco: string; ok: boolean; mensagem?: string }[] } | null;
}

export async function fetchSyncPermission(): Promise<{ podeSincronizar: boolean; ultimaAtualizacao: string | null; automatica: ConfluenceAutomatica | null }> {
  try {
    const res = await safeFetch(`/api/sync-permission?${workspaceParam()}`);
    if (!res.ok) return { podeSincronizar: false, ultimaAtualizacao: null, automatica: null };
    const data = await res.json();
    return {
      podeSincronizar: data?.podeSincronizar === true,
      ultimaAtualizacao: typeof data?.ultimaAtualizacao === 'string' ? data.ultimaAtualizacao : null,
      automatica: data?.automatica && Array.isArray(data.automatica.horarios) ? data.automatica : null,
    };
  } catch {
    return { podeSincronizar: false, ultimaAtualizacao: null, automatica: null };
  }
}

/** Aviso quando a última atualização automática do Confluence não rodou (ex.: sessão vencida) */
export function avisoDaAutomatica(a: ConfluenceAutomatica | null): string {
  const u = a?.ultima;
  if (!u || u.ok) return '';
  const falha = u.resultados.find((r) => !r.ok);
  return `A atualização automática das ${u.horario} não rodou${falha?.mensagem ? `: ${falha.mensagem}` : '.'}`;
}

/* ---------- Controle de documentos ---------- */
export interface DocumentsResponse {
  documentos: import('../domain/documentos/status').ControlledDoc[];
  podeEditar: boolean;
  opcoes: { areas: string[]; tipos: string[]; prioridades: string[] };
}

// Últimos dados carregados: a tela abre com eles na hora e atualiza em silêncio
let documentsCache: DocumentsResponse | null = null;
let standardsCache: StandardDoc[] | null = null;
export const peekDocuments = () => documentsCache;
export const peekStandards = () => standardsCache;

async function documentsCall(path: string, init?: RequestInit) {
  if (init?.method && init.method !== 'GET') documentsCache = null;
  const res = await safeFetch(`/api/documentos${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || 'Não foi possível falar com o servidor.');
  return data;
}

export async function fetchDocuments(): Promise<DocumentsResponse> {
  const data = await documentsCall('');
  // Servidor sem a rota de documentos responde a página do app, e não JSON
  if (!data || !Array.isArray(data.documentos)) {
    throw new Error('O servidor do OMNI não respondeu o controle de documentos. Confira se a parte do servidor foi atualizada e reinicie o OMNI.');
  }
  documentsCache = data;
  return data;
}
export const createDocument = (doc: Record<string, unknown>) =>
  documentsCall('', { method: 'POST', body: JSON.stringify(doc) });
export const updateDocument = (id: string, doc: Record<string, unknown>) =>
  documentsCall(`/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(doc) });
export const reviewDocument = (id: string, review: { por: string; data: string }) =>
  documentsCall(`/${encodeURIComponent(id)}/revisao`, { method: 'POST', body: JSON.stringify(review) });
/** Resultado de cada arquivo na importação (o que o OMNI fez ou faria) */
export interface ImportPlanItem {
  arquivo: string;
  titulo?: string;
  acao: 'criar' | 'atualizar' | 'erro';
  motivo?: string;
  documento_id?: string;
  documento_titulo?: string;
  tipo?: string;
  revisao?: string;
  revisado_por?: string;
  status?: string;
  substitui?: string;
}
/** Importa arquivos do extrator. `alvo` = só aquele documento; `simular` = não grava. */
export const importDocuments = (arquivos: unknown[], opts: { alvo?: string; simular?: boolean } = {}) =>
  documentsCall('/importar', { method: 'POST', body: JSON.stringify({ arquivos, ...opts }) }) as Promise<{
    plano: ImportPlanItem[];
    documentos: import('../domain/documentos/status').ControlledDoc[];
  }>;
export const deleteDocument = (id: string) =>
  documentsCall(`/${encodeURIComponent(id)}`, { method: 'DELETE' });

/** Espaços que o OMNI consegue ler. Se o servidor não responder, usa a lista conhecida. */
export async function fetchWorkspaces(): Promise<Workspace[]> {
  try {
    const res = await safeFetch('/api/workspaces');
    if (!res.ok) return FALLBACK_WORKSPACES;
    const data = await res.json();
    const list = Array.isArray(data?.workspaces) ? data.workspaces : [];
    return list.length > 0 ? list : FALLBACK_WORKSPACES;
  } catch {
    return FALLBACK_WORKSPACES;
  }
}

/** fetch que troca o erro genérico de rede ("Failed to fetch") por uma mensagem clara. */
export async function safeFetch(input: string, init?: RequestInit): Promise<Response> {
  try {
    const res = await fetch(input, init);
    // Sessão vencida ou acesso retirado: volta para a tela de login
    if (res.status === 401) window.dispatchEvent(new Event('omni:login-required'));
    return res;
  } catch (error) {
    // Cancelamento pedido pela própria tela não é falha do servidor
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new Error('O servidor do OMNI não respondeu. Confira se ele está rodando (npm run dev) e tente de novo.');
  }
}

/** Mensagem curta e legível para mostrar ao usuário a partir de qualquer erro. */
export function describeError(error: unknown): string {
  if (error instanceof CircuitOpenError) {
    return `O servidor falhou várias vezes seguidas. Nova tentativa liberada em ${Math.ceil(error.retryInMs / 1000)}s.`;
  }
  if (error instanceof SyntaxError) return 'O servidor devolveu uma resposta inválida.';
  if (error instanceof Error && error.message) return error.message.split('\n')[0].trim();
  return 'Erro desconhecido.';
}

/** Garante o formato { total, resultados: [] } antes de a tela usar os dados. */
function ensureSearchResponse(data: any, what: string) {
  if (!data || !Array.isArray(data.resultados)) {
    throw new Error(`O servidor devolveu ${what} num formato inesperado.`);
  }
  return { ...data, total: typeof data.total === 'number' ? data.total : data.resultados.length };
}

/**
 * Busca o inventário completo (todos os artefatos) do backend.
 * Chamado primariamente quando o usuário acessa a aba "Inventário".
 */
export async function fetchInventory() {
  return guarded('api:inventario', async () => {
    const res = await safeFetch(`/api/inventario?${workspaceParam()}`);
    if (!res.ok) throw new Error(`O servidor respondeu com erro ${res.status} ao carregar a base.`);
    return ensureSearchResponse(await res.json(), 'a base');
  });
}

/**
 * Realiza uma busca inteligente no backend com base no texto digitado pelo usuário.
 * O backend se encarregará de procurar artefatos que batem com os termos recebidos.
 * 
 * @param query - O texto que o usuário digitou no campo de busca.
 */
export async function searchContent(query: string) {
  // EncodeURIComponent é usado para garantir que espaços e caracteres especiais 
  // na busca não quebrem o formato da URL (ex: "mapa site" vira "mapa%20site").
  return guarded('api:busca', async () => {
    const res = await safeFetch(`/api/search?q=${encodeURIComponent(query)}&${workspaceParam()}`);
    if (!res.ok) throw new Error(`O servidor respondeu com erro ${res.status} na busca.`);
    return ensureSearchResponse(await res.json(), 'a busca');
  });
}

export async function fetchUsers() {
  const res = await fetch('/api/users');
  if (!res.ok) throw new Error("Falha ao carregar usuários");
  return res.json();
}

export async function createUser(user: any) {
  const res = await fetch('/api/users', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(user)
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || "Falha ao criar usuário");
  }
  return res.json();
}

export async function updateUser(id: string, user: any) {
  const res = await fetch(`/api/users/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(user)
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || "Falha ao atualizar usuário");
  }
  return res.json();
}

export async function deleteUser(id: string) {
  const res = await fetch(`/api/users/${id}`, {
    method: 'DELETE'
  });
  if (!res.ok) throw new Error("Falha ao deletar usuário");
  return res.json();
}

// --- Base de padrões ---------------------------------------------------------------

/** Documentos de padrões importados (extrator do Confluence) */
export async function fetchStandards() {
  return guarded('api:padroes', async () => {
    const res = await safeFetch('/api/padroes');
    if (!res.ok) throw new Error(`O servidor respondeu com erro ${res.status} ao carregar os padrões.`);
    const data = await res.json();
    standardsCache = cleanDocs(data?.documentos);
    return standardsCache;
  });
}

/** Tira restos da barra de ferramentas do Confluence, inclusive de documentos importados antes da correção */
const cleanDocs = (list: unknown): StandardDoc[] =>
  Array.isArray(list) ? (list as StandardDoc[]).map(sanitizeStandardDoc) : [];

/** Envia os arquivos gerados pelo extrator. Devolve a lista atualizada e os avisos. */
export async function importStandards(docs: unknown[]) {
  standardsCache = null;
  const res = await safeFetch('/api/padroes', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ documentos: docs }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `O servidor respondeu com erro ${res.status} ao importar.`);
  return { documentos: cleanDocs(data.documentos), importados: data.importados || [], erros: data.erros || [] };
}

/** Troca um documento por um arquivo novo do extrator */
export async function replaceStandard(id: string, doc: unknown) {
  standardsCache = null;
  const res = await safeFetch(`/api/padroes/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(doc),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `O servidor respondeu com erro ${res.status} ao substituir.`);
  return { documentos: cleanDocs(data.documentos), importados: data.importados || [], erros: data.erros || [] };
}

export async function deleteStandard(id: string) {
  standardsCache = null;
  const res = await safeFetch(`/api/padroes/${encodeURIComponent(id)}`, { method: 'DELETE' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `O servidor respondeu com erro ${res.status} ao remover.`);
  return cleanDocs(data.documentos);
}
