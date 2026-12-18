/**
 * Agenda diária em horário de Brasília (America/Sao_Paulo, UTC-3; o Brasil não tem
 * horário de verão desde 2019). Usada pelas rodadas automáticas do Confluence e do GA4/GTM.
 * Precisa do servidor ligado no horário: se estiver desligado, a rodada daquele horário não acontece.
 */
const OFFSET_MS = -3 * 60 * 60_000;

/** "2026-12-15" no dia de Brasília. */
export function diaDeBrasilia(ms = Date.now()) {
  return new Date(ms + OFFSET_MS).toISOString().slice(0, 10);
}

/** "07:00" → { h: 7, m: 0 }; inválido → null. */
export function lerHorario(hhmm) {
  const m = String(hhmm || '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? { h, m: min } : null;
}

/** Sábado ou domingo no relógio de Brasília. */
export const fimDeSemana = (ms) => [0, 6].includes(new Date(ms + OFFSET_MS).getUTCDay());

/** Próximo instante (ms) em que o relógio de Brasília marca hh:mm, depois de agora (só dias úteis, se pedir). */
export function proximaVez(hhmm, agora = Date.now(), soDiasUteis = false) {
  const hr = lerHorario(hhmm);
  if (!hr) throw new Error(`Horário inválido: ${hhmm}`);
  const local = new Date(agora + OFFSET_MS);
  let alvo = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), hr.h, hr.m) - OFFSET_MS;
  if (alvo <= agora) alvo += 24 * 60 * 60_000;
  while (soDiasUteis && fimDeSemana(alvo)) alvo += 24 * 60 * 60_000;
  return alvo;
}

/** Lista "07:00,16:00" → ["07:00", "16:00"], só os válidos, sem repetir. */
export function lerHorarios(texto, padrao) {
  const lista = String(texto ?? '').split(',').map((s) => s.trim()).filter((s) => lerHorario(s));
  return [...new Set(lista.length ? lista : padrao)];
}

/** Hora de Brasília de um instante: "16:30". */
export const horaDeBrasilia = (ms) => new Date(ms + OFFSET_MS).toISOString().slice(11, 16);

/**
 * Roda fn todo dia no horário (Brasília); com soDiasUteis, pula sábado e domingo.
 * Devolve { proxima() } com o próximo instante. O relógio não segura o processo aberto (unref).
 */
export function agendarDiario(rotulo, hhmm, fn, { soDiasUteis = false } = {}) {
  let proxima = proximaVez(hhmm, Date.now(), soDiasUteis);
  const armar = () => {
    proxima = proximaVez(hhmm, Date.now(), soDiasUteis);
    const t = setTimeout(async () => {
      try { await fn(hhmm); } catch (e) { console.error(`[Agenda] ${rotulo} às ${hhmm} falhou: ${e?.message || e}`); }
      armar();
    }, Math.min(proxima - Date.now(), 2 ** 31 - 1));
    t.unref?.();
  };
  armar();
  return { proxima: () => proxima };
}
