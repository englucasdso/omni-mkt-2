/**
 * Pré-carregamento na abertura do OMNI: enquanto a tela de espera está na frente, lê em
 * segundo plano o que as telas vão pedir (a base completa do GA4/GTM para a Insights, a fonte do time, histórico da
 * Insights, documentos, trilhas e padrões). As respostas ficam guardadas nesta aba
 * (cacheLeituras), e as telas abrem direto, sem esqueleto.
 * Roda uma vez por aba. O que falhar fica para a própria tela tentar de novo.
 */
import type { Artifact } from '../types';
import { isMap } from '../domain/artifacts';
import { mapHeader } from '../domain/export/mapContract';
import {
  fetchBaseCompleta, fetchDepara, fetchGa4Dimensoes, fetchGa4Eventos, fetchGa4Historico, fetchGa4Regras, fetchGtmHistorico, fetchGtmTags, resolverFonte,
} from './governanca';
import { fetchHistoricoInsights } from './insights';
import { fetchDocuments, fetchStandards } from './api';
import { fetchTrilhas } from './trilhas';

let feito = false;

/** Cabeçalhos dos mapas (GA4 e GTM como estão no Confluence), na mesma forma que as telas mandam. */
export const cabecalhosDosMapas = (artifacts: Artifact[]) => artifacts.filter((a) => isMap(a)).map((a) => {
  const h = mapHeader(a);
  return { id: String(a.id), ga4: h.ga4 || '', gtm: h.gtm || '' };
}).filter((m) => m.ga4 || m.gtm);

export async function preCarregarTelas(artifacts: Artifact[]) {
  if (feito || !artifacts.length) return;
  feito = true;
  const tarefas: Promise<unknown>[] = [fetchBaseCompleta(), fetchHistoricoInsights(), fetchDocuments(), fetchTrilhas(), fetchStandards()];
  const fonte = await resolverFonte(cabecalhosDosMapas(artifacts)).catch(() => null);
  if (fonte?.propriedade) {
    const id = fonte.propriedade.id;
    tarefas.push(fetchGa4Eventos(id), fetchGa4Regras(id), fetchDepara(id), fetchGa4Dimensoes(id), fetchGa4Historico(id));
  }
  for (const c of fonte?.conteineres || []) tarefas.push(fetchGtmTags(c.contaId, c.id), fetchGtmHistorico(c.contaId, c.id));
  await Promise.allSettled(tarefas);
}
