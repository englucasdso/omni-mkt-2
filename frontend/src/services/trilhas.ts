import { safeFetch } from './api';

export interface TrilhaMeta { descricao: string; ordem: number | null }
export interface TrilhasResposta { trilhas: Record<string, TrilhaMeta>; lidos: string[]; podeEditar: boolean }

async function chamar<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await safeFetch(`/api/trilhas${path}`, { ...init, headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || 'Não foi possível falar com o servidor.');
  return data as T;
}

export const fetchTrilhas = () => chamar<TrilhasResposta>('');
export const marcarLido = (docId: string, lido: boolean) =>
  chamar<{ lidos: string[] }>('/progresso', { method: 'PUT', body: JSON.stringify({ docId, lido }) });
export const salvarTrilha = (nome: string, dados: { descricao?: string; ordem?: number | null }) =>
  chamar<{ trilhas: Record<string, TrilhaMeta> }>('/trilha', { method: 'PUT', body: JSON.stringify({ nome, ...dados }) });
export const ordenarTrilha = (nome: string, ids: string[]) =>
  chamar<{ documentos: unknown[] }>('/ordem', { method: 'PUT', body: JSON.stringify({ nome, ids }) });
