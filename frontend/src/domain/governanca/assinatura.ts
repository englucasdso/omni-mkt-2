/**
 * Conferência de cada tela dos mapas no GA4 pelo snippet, e não só pelo nome do evento.
 *
 * A chave maior é o tipo do evento: interação (Event_Data e variações) ou visualização
 * (Screen_Data e variações). Depois, os valores fixos dos parâmetros que identificam a tela:
 * action, element_name, location, product, flow e index (path fica de fora; {{placeholder}} também).
 * O GA4 devolve as combinações que chegaram (eventName + esses parâmetros, os que a propriedade
 * tem como dimensão), e cada tela vira: no ar, parcial, sem disparo ou não dá para conferir.
 */
import type { Artifact, ScreenItem as Screen } from '../../types';

export const PARAMETROS_DA_TELA = ['action', 'element_name', 'location', 'product', 'flow', 'index'] as const;
export type ParametroDaTela = (typeof PARAMETROS_DA_TELA)[number];
export type TipoDaTela = 'interacao' | 'visualizacao';

/** Combinações que chegaram no GA4 (vêm da sincronização) */
export interface CombinacoesGa4 {
  propriedade: string;
  dias: number;
  /** Parâmetros que a propriedade tem como dimensão personalizada */
  parametros: string[];
  semDimensao: string[];
  linhas: { evento: string; valores: Record<string, string>; total: number }[];
}

const compacto = (v: string) => String(v || '').toLowerCase().replace(/[^a-z0-9]/g, '');
/** O valor como o GA4 recebe: sem as aspas do código ('valor', "valor", `valor`) */
export const semAspas = (v: unknown) => String(v ?? '').trim().replace(/^(['"`])([\s\S]*)\1$/, '$2').trim();
const norm = (v: unknown) => semAspas(v).toLowerCase();

/** Interação, visualização ou nenhum dos dois (pelo nome, com as variações) */
export function tipoDoEvento(nome: string): TipoDaTela | null {
  const c = compacto(nome);
  if (c.includes('eventdata')) return 'interacao';
  if (c.includes('screendata')) return 'visualizacao';
  return null;
}

export interface AssinaturaDaTela {
  chave: string;
  mapa: Artifact;
  tela: Screen;
  telaIndice: number;
  tipo: TipoDaTela;
  /** O nome do evento como está no código do mapa */
  eventoNoMapa: string;
  /** Valores fixos dos parâmetros da tela (sem placeholder) */
  valores: Partial<Record<ParametroDaTela, string>>;
}

/** Uma assinatura por código de disparo de tela (interação ou visualização), sem repetir dentro da tela. */
export function assinaturasDasTelas(artifacts: Artifact[]): AssinaturaDaTela[] {
  const out: AssinaturaDaTela[] = [];
  for (const mapa of artifacts) {
    if (mapa.artifact_type && mapa.artifact_type !== 'MAPA') continue;
    (mapa.screens || []).forEach((tela, i) => {
      const vistas = new Set<string>();
      for (const sn of tela.snippets || []) {
        const tipo = tipoDoEvento(sn.event_raw || sn.event_normalized || '');
        if (!tipo) continue;
        const valores: Partial<Record<ParametroDaTela, string>> = {};
        for (const p of sn.parameters || []) {
          const nome = norm(p.name_normalized || p.name || String(p.path || '').split('.').pop());
          const par = PARAMETROS_DA_TELA.find((x) => x === nome);
          const valor = semAspas(p.raw_value ?? p.value ?? p.normalized_value ?? '');
          // Sem valor de verdade: placeholder, "-", null, undefined
          if (!par || !valor || valor.includes('{{') || /^(-+|null|undefined|n\/a)$/i.test(valor) || valores[par]) continue;
          valores[par] = valor;
        }
        const chave = `${mapa.id}:${tela.screen_index ?? i}:${tipo}:${JSON.stringify(valores)}`;
        if (vistas.has(chave)) continue;
        vistas.add(chave);
        out.push({ chave, mapa, tela, telaIndice: tela.screen_index ?? i, tipo, eventoNoMapa: sn.event_raw || '', valores });
      }
    });
  }
  return out;
}

export type SituacaoDaTela = 'no_ar' | 'parcial' | 'sem_disparo' | 'nao_confere';
export interface ParametroConferido {
  parametro: ParametroDaTela;
  esperado: string;
  /** O que chegou (null: não chegou ou não dá para saber) */
  recebido: string | null;
  estado: 'ok' | 'diferente' | 'sem_dimensao' | 'nao_chegou';
}
export interface TelaConferida extends AssinaturaDaTela {
  situacao: SituacaoDaTela;
  total: number;
  /** O nome que chegou no GA4 (ex.: "screen data"), quando chegou */
  eventoRecebido: string | null;
  parametros: ParametroConferido[];
}
export interface ResultadoDaConferencia {
  telas: TelaConferida[];
  /** Combinações de tela que chegam e nenhuma tela dos mapas tem */
  foraDoMapa: CombinacoesGa4['linhas'];
  /** As propriedades leram combinações? (sem isso, falta sincronizar depois da PR 62) */
  temLeitura: boolean;
  semDimensao: string[];
}

type Linha = CombinacoesGa4['linhas'][number] & { tipo: TipoDaTela; usada: boolean };

/**
 * Confere as telas contra as combinações (de uma ou mais propriedades).
 * No ar: chega uma combinação com todos os valores conferíveis iguais (e pelo menos 2 conferidos,
 * ou nenhum parâmetro sem dimensão). Parcial: a combinação mais parecida bate metade ou mais.
 * Sem disparo: nada parecido. Não dá para conferir: sem parâmetros com dimensão para comparar.
 */
export function conferirTelas(assinaturas: AssinaturaDaTela[], combinacoes: CombinacoesGa4[]): ResultadoDaConferencia {
  const lidas = combinacoes.filter(Boolean);
  const comDimensao = new Set(lidas.flatMap((c) => c.parametros));
  const linhas: Linha[] = [];
  for (const c of lidas) for (const l of c.linhas) {
    const tipo = tipoDoEvento(l.evento);
    if (tipo) linhas.push({ ...l, tipo, usada: false });
  }
  // Índices para não comparar cada tela com todas as linhas
  const porChave = new Map<string, Linha[]>();
  const indexar = (k: string, l: Linha) => { const a = porChave.get(k); if (a) a.push(l); else porChave.set(k, [l]); };
  for (const l of linhas) {
    for (const p of ['location', 'action', 'element_name'] as const) if (l.valores[p]) indexar(`${l.tipo}|${p}|${norm(l.valores[p])}`, l);
    indexar(`${l.tipo}|*`, l);
  }

  const telas: TelaConferida[] = assinaturas.map((a) => {
    const conferiveis = (Object.keys(a.valores) as ParametroDaTela[]).filter((p) => comDimensao.has(p));
    const semDim = (Object.keys(a.valores) as ParametroDaTela[]).filter((p) => !comDimensao.has(p));
    const base = { ...a, total: 0, eventoRecebido: null as string | null };
    const marcarSemDim = (p: ParametroDaTela): ParametroConferido => ({ parametro: p, esperado: a.valores[p]!, recebido: null, estado: 'sem_dimensao' });
    if (!lidas.length || conferiveis.length === 0) {
      return { ...base, situacao: 'nao_confere', parametros: (Object.keys(a.valores) as ParametroDaTela[]).map(marcarSemDim) };
    }
    const ancora = (['location', 'action', 'element_name'] as const).find((p) => conferiveis.includes(p));
    const candidatas = ancora ? (porChave.get(`${a.tipo}|${ancora}|${norm(a.valores[ancora])}`) || []) : (porChave.get(`${a.tipo}|*`) || []);
    const acertos = (l: Linha) => conferiveis.filter((p) => norm(l.valores[p]) === norm(a.valores[p])).length;
    const exatas = candidatas.filter((l) => acertos(l) === conferiveis.length);
    if (exatas.length) {
      exatas.forEach((l) => { l.usada = true; });
      const fraca = conferiveis.length < 2 && semDim.length > 0;
      return {
        ...base,
        situacao: fraca ? 'nao_confere' : 'no_ar',
        total: exatas.reduce((n, l) => n + l.total, 0),
        eventoRecebido: exatas[0].evento,
        parametros: [
          ...conferiveis.map((p): ParametroConferido => ({ parametro: p, esperado: a.valores[p]!, recebido: exatas[0].valores[p] ?? null, estado: 'ok' })),
          ...semDim.map(marcarSemDim),
        ],
      };
    }
    // A mais parecida (pela âncora, ou por qualquer outro parâmetro de identificação)
    const outras = (['location', 'action', 'element_name'] as const)
      .filter((p) => conferiveis.includes(p) && p !== ancora)
      .flatMap((p) => porChave.get(`${a.tipo}|${p}|${norm(a.valores[p])}`) || []);
    let melhor: Linha | null = null;
    let nota = 0;
    for (const l of [...candidatas, ...outras]) {
      const n = acertos(l);
      if (n > nota || (n === nota && melhor && l.total > melhor.total)) { melhor = l; nota = n; }
    }
    if (melhor && nota >= Math.max(1, Math.ceil(conferiveis.length / 2))) {
      melhor.usada = true;
      return {
        ...base,
        situacao: 'parcial',
        total: melhor.total,
        eventoRecebido: melhor.evento,
        parametros: [
          ...conferiveis.map((p): ParametroConferido => {
            const r = melhor!.valores[p] ?? null;
            return { parametro: p, esperado: a.valores[p]!, recebido: r, estado: norm(r) === norm(a.valores[p]) ? 'ok' : r === null ? 'nao_chegou' : 'diferente' };
          }),
          ...semDim.map(marcarSemDim),
        ],
      };
    }
    return {
      ...base,
      situacao: 'sem_disparo',
      parametros: [
        ...conferiveis.map((p): ParametroConferido => ({ parametro: p, esperado: a.valores[p]!, recebido: null, estado: 'nao_chegou' })),
        ...semDim.map(marcarSemDim),
      ],
    };
  });

  return {
    telas,
    foraDoMapa: linhas.filter((l) => !l.usada && Object.keys(l.valores).length > 0).map(({ evento, valores, total }) => ({ evento, valores, total })).sort((a, b) => b.total - a.total),
    temLeitura: lidas.length > 0,
    semDimensao: PARAMETROS_DA_TELA.filter((p) => !comDimensao.has(p)),
  };
}
