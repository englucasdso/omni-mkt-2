/**
 * Conferência por tela em segundo plano (PR 69). Usa o worker quando o navegador permite;
 * sem worker, calcula na hora (como antes). Guarda o último resultado de cada combinação
 * de entrada: Painel e "Por tela" não recalculam o que já foi calculado.
 */
import type { Artifact } from '../../types';
import { assinaturasDasTelas, conferirTelas, type AssinaturaDaTela, type CombinacoesGa4, type ResultadoDaConferencia } from './assinatura';
import { medir, registrar } from '../../services/medicao';

export interface ResumoPorTela { telasNoAr: number; telas: number; foraDoMapa: number }

const assinaturasGuardadas = new WeakMap<Artifact[], AssinaturaDaTela[]>();
/** As assinaturas de uma lista de mapas (calculadas uma vez por lista). */
export function assinaturasDe(artifacts: Artifact[]): AssinaturaDaTela[] {
  let a = assinaturasGuardadas.get(artifacts);
  if (!a) { a = medir('assinaturas das telas', () => assinaturasDasTelas(artifacts)); assinaturasGuardadas.set(artifacts, a); }
  return a;
}

let worker: Worker | null | undefined;
let proximo = 0;
const esperando = new Map<number, { ok: (v: any) => void; erro: (e: Error) => void }>();

function obterWorker(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    worker = new Worker(new URL('../../workers/conferencia.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (ev: MessageEvent) => {
      const { id, erro, ...resto } = ev.data || {};
      const p = esperando.get(id);
      if (!p) return;
      esperando.delete(id);
      if (erro) p.erro(new Error(erro)); else p.ok(resto);
    };
    worker.onerror = () => {
      worker = null;
      for (const [, p] of esperando) p.erro(new Error('worker indisponível'));
      esperando.clear();
    };
  } catch {
    worker = null;
  }
  return worker;
}

const leves = (assinaturas: AssinaturaDaTela[]) => assinaturas.map(({ mapa: _m, tela: _t, ...r }) => r);
const cacheResumo = new WeakMap<AssinaturaDaTela[], Map<CombinacoesGa4[], Promise<ResumoPorTela>>>();
const cacheCompleto = new WeakMap<AssinaturaDaTela[], Map<CombinacoesGa4[], Promise<ResultadoDaConferencia>>>();

function pedir(assinaturas: AssinaturaDaTela[], combinacoes: CombinacoesGa4[], resumo: boolean): Promise<any> {
  const w = obterWorker();
  if (!w) return Promise.reject(new Error('sem worker'));
  const id = ++proximo;
  return new Promise((ok, erro) => {
    esperando.set(id, { ok, erro });
    w.postMessage({ id, assinaturas: leves(assinaturas), combinacoes, resumo });
  });
}

/** Só os números (Painel): telas no ar, telas conferidas e combinações fora do mapa. */
/** Uma pausa: a preparação roda numa tarefa separada, depois de a tela pintar. */
const pausa = () => new Promise<void>((r) => setTimeout(r, 0));

export async function resumoPorTela(artifacts: Artifact[], combinacoes: CombinacoesGa4[]): Promise<ResumoPorTela> {
  await pausa();
  const assinaturas = assinaturasDe(artifacts);
  let m = cacheResumo.get(assinaturas);
  if (!m) { m = new Map(); cacheResumo.set(assinaturas, m); }
  const pronto = m.get(combinacoes);
  if (pronto) return pronto;
  const t0 = performance.now();
  const p = pedir(assinaturas, combinacoes, true)
    .then((r) => r.resumo as ResumoPorTela)
    .catch(() => {
      const r = conferirTelas(assinaturas, combinacoes);
      return { telasNoAr: r.telas.filter((t) => t.situacao === 'no_ar').length, telas: r.telas.length, foraDoMapa: r.foraDoMapa.length };
    })
    .finally(() => registrar('conferência por tela, em segundo plano', performance.now() - t0));
  m.set(combinacoes, p);
  return p;
}

/** Resultado completo (aba "Por tela"), com cada linha religada ao seu mapa e tela. */
export async function conferenciaCompleta(artifacts: Artifact[], combinacoes: CombinacoesGa4[]): Promise<ResultadoDaConferencia> {
  await pausa();
  const assinaturas = assinaturasDe(artifacts);
  let m = cacheCompleto.get(assinaturas);
  if (!m) { m = new Map(); cacheCompleto.set(assinaturas, m); }
  const pronto = m.get(combinacoes);
  if (pronto) return pronto;
  const p = pedir(assinaturas, combinacoes, false)
    .then((r) => {
      const res = r.resultado as ResultadoDaConferencia;
      res.telas = res.telas.map((t, i) => ({ ...t, mapa: assinaturas[i].mapa, tela: assinaturas[i].tela }));
      return res;
    })
    .catch(() => conferirTelas(assinaturas, combinacoes));
  m.set(combinacoes, p);
  return p;
}
