/**
 * Cruzamento dos nomes de evento (GA4 / Tag Manager) com os mapas do OMNI.
 *
 * Um evento "está no mapa" quando o mesmo nome aparece num código de disparo:
 * no evento lido do snippet ou no valor dos parâmetros de nome de evento.
 * A comparação ignora maiúsculas, acentos, espaços e separadores
 * ("Screen Data", "screen_data" e "screen-data" são o mesmo nome).
 */
import type { Artifact } from '../../types';

export function chaveEvento(nome: string | null | undefined): string {
  return String(nome || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

/** Parâmetros que carregam o nome do evento no código de disparo. */
const PARAMETROS_DE_EVENTO = new Set(['event', 'event_name', 'eventname', 'ga_event_name', 'ga_event.name']);

export interface OndeNoMapa {
  mapa: Artifact;
  telaIndice: number;
  status: string | null;
}

/** Índice: nome do evento (normalizado) → onde aparece nos mapas, na ordem do inventário. */
export function indiceDeEventos(artifacts: Artifact[]): Map<string, OndeNoMapa[]> {
  const indice = new Map<string, OndeNoMapa[]>();
  const add = (nome: string, onde: OndeNoMapa) => {
    const k = chaveEvento(nome);
    if (!k) return;
    const lista = indice.get(k) || [];
    if (!lista.some((o) => o.mapa.id === onde.mapa.id)) lista.push(onde);
    indice.set(k, lista);
  };
  for (const mapa of artifacts) {
    if (mapa.artifact_type && mapa.artifact_type !== 'MAPA') continue;
    for (const tela of mapa.screens || []) {
      const onde: OndeNoMapa = { mapa, telaIndice: tela.screen_index, status: tela.status || null };
      for (const sn of tela.snippets || []) {
        if (sn.event_raw) add(sn.event_raw, onde);
        if (sn.event_normalized) add(sn.event_normalized, onde);
        for (const p of sn.parameters || []) {
          const chave = String(p.path || p.name || '').toLowerCase();
          if (PARAMETROS_DE_EVENTO.has(chave)) add(p.normalized_value || p.raw_value || p.value || '', onde);
        }
      }
    }
  }
  // Quando o mesmo evento está em vários mapas: primeiro os mapas GA4 (e híbridos),
  // depois o atualizado mais recentemente, que tende a ser o vigente.
  const peso = (m: Artifact) => (m.measurement_class === 'GA4' ? 0 : m.measurement_class === 'HIBRIDO' ? 1 : 2);
  indice.forEach((lista) => lista.sort((a, b) =>
    peso(a.mapa) - peso(b.mapa) || String(b.mapa.ultima_atualizacao || '').localeCompare(String(a.mapa.ultima_atualizacao || ''))));
  return indice;
}

/** Eventos automáticos do GA4: não são candidatos a conversão. */
const AUTOMATICOS = new Set([
  'page_view', 'session_start', 'first_visit', 'user_engagement', 'scroll', 'click', 'view_search_results',
  'screen_view', 'first_open', 'app_update', 'os_update', 'app_remove', 'app_clear_data', 'app_exception',
  'notification_receive', 'notification_open', 'notification_dismiss', 'form_start', 'form_submit',
  'file_download', 'video_start', 'video_progress', 'video_complete',
]);

/** Nome com cara de resultado de negócio (contratação, conclusão, compra...). */
const CARA_DE_CONVERSAO = /(sucesso|success|conclu|contrat|purchase|compra|finaliz|confirma|efetiva|aprovad|abertura_?de_?conta|cadastro|sign_?up|lead)/;

export function pareceConversao(nome: string): boolean {
  const k = chaveEvento(nome);
  return !AUTOMATICOS.has(k) && CARA_DE_CONVERSAO.test(k);
}
