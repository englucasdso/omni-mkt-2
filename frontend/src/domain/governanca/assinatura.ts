/**
 * Conferência de cada tela dos mapas no GA4 pelo snippet, e não só pelo nome do evento.
 *
 * A chave maior é o tipo do evento: interação (Event_Data e variações) ou visualização
 * (Screen_Data e variações). Depois, os valores fixos dos parâmetros que identificam a tela
 * (regra do time, 22/12): interação = element_name, action e location; visualização = screen name e path;
 * nos dois, product, flow e index. Os de usuário ficam de fora; {{placeholder}} também.
 * Precisão: no ar só com 3 ou mais parâmetros batendo juntos (nunca um só). O index é o último a confirmar:
 * se os outros batem e só ele não chega, o evento está no ar (com aviso).
 */
import type { Artifact, ScreenItem as Screen } from '../../types';

export const PARAMETROS_DA_TELA = ['element_name', 'action', 'location', 'screen_name', 'screen_path', 'product', 'flow', 'index'] as const;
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

/** Parâmetros que, juntos, identificam a tela (o index confirma por último) */
const PRINCIPAIS: ParametroDaTela[] = PARAMETROS_DA_TELA.filter((p) => p !== 'index');
/** Mínimo de parâmetros batendo juntos para dizer que a tela está no ar */
export const MINIMO_PARA_CONFERIR = 3;

/** Formato do código de disparo: categorizado (screen, ga_event, product, user), puro (chaves soltas) ou antigo (GA3/EP padrão) */
export type FormatoDoSnippet = 'categorizado' | 'puro' | 'antigo';
export const ROTULO_FORMATO: Record<FormatoDoSnippet, string> = { categorizado: 'formato categorizado', puro: 'formato puro', antigo: 'formato antigo (GA3)' };
const CATEGORIAS = new Set(['screen', 'ga_event', 'event', 'product', 'user']);
const CHAVES_ANTIGAS = /^(eventcategory|eventaction|eventlabel|tipo_acao|local_acao|nome_elemento|firebase_screen|firebase_screen_class|page_title|usuario_logado|produto|fluxo)$/;

/** Nome canônico do parâmetro pelo caminho no código (screen.name → screen_name; ga_event.action → action; apelidos em português) */
const APELIDOS: Record<string, ParametroDaTela> = {
  element_name: 'element_name', nome_elemento: 'element_name', elemento: 'element_name',
  action: 'action', tipo_acao: 'action',
  location: 'location', local_acao: 'location',
  screen_name: 'screen_name', firebase_screen: 'screen_name',
  screen_path: 'screen_path',
  product: 'product', produto: 'product',
  flow: 'flow', fluxo: 'flow',
  index: 'index',
};
export function parametroDaTela(caminho: string): ParametroDaTela | null {
  const partes = String(caminho || '').toLowerCase().split('.').map((x) => x.trim()).filter(Boolean);
  if (!partes.length) return null;
  const ultima = partes[partes.length - 1];
  if (partes.length >= 2 && partes[partes.length - 2] === 'screen' && (ultima === 'name' || ultima === 'path')) return ultima === 'name' ? 'screen_name' : 'screen_path';
  if (partes.includes('user')) return null; // parâmetros de usuário não identificam a tela
  return APELIDOS[ultima] || null;
}

export function formatoDoSnippet(caminhos: string[]): FormatoDoSnippet {
  const cs = caminhos.map((c) => String(c || '').toLowerCase());
  if (cs.some((c) => CHAVES_ANTIGAS.test(c.split('.').pop() || ''))) return 'antigo';
  if (cs.some((c) => c.includes('.') && CATEGORIAS.has(c.split('.')[0]))) return 'categorizado';
  return 'puro';
}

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
  formato: FormatoDoSnippet;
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
          const par = parametroDaTela(String(p.path || p.name_normalized || p.name || ''));
          const valor = semAspas(p.raw_value ?? p.value ?? p.normalized_value ?? '');
          // Sem valor de verdade: placeholder, "-", null, undefined
          if (!par || !valor || valor.includes('{{') || /^(-+|null|undefined|n\/a)$/i.test(valor) || valores[par]) continue;
          valores[par] = valor;
        }
        const chave = `${mapa.id}:${tela.screen_index ?? i}:${tipo}:${JSON.stringify(valores)}`;
        if (vistas.has(chave)) continue;
        vistas.add(chave);
        out.push({
          chave, mapa, tela, telaIndice: tela.screen_index ?? i, tipo, eventoNoMapa: sn.event_raw || '', valores,
          formato: formatoDoSnippet((sn.parameters || []).map((p) => String(p.path || p.name || ''))),
        });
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
  /** No ar, mas o index não chega ou chega diferente */
  avisoIndex?: string;
}
export interface ResultadoDaConferencia {
  telas: TelaConferida[];
  /** Combinações de tela que chegam e nenhuma tela dos mapas tem */
  foraDoMapa: CombinacoesGa4['linhas'];
  /** As propriedades leram combinações? (sem isso, falta sincronizar depois da PR 62) */
  temLeitura: boolean;
  semDimensao: string[];
}

type Linha = CombinacoesGa4['linhas'][number] & { tipo: TipoDaTela; usada: boolean; n: Record<string, string>; id: number[] };

/** Parâmetros que separam uma tela da outra: por eles se acha a combinação mais parecida */
const ANCORAS = ['element_name', 'location', 'action', 'screen_name', 'screen_path'] as const;

/** Máximo de combinações comparadas por tela na busca da mais parecida (as de maior volume primeiro). */
const MAX_CANDIDATAS = 80;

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
  // Cada valor vira um número: comparar números é bem mais rápido que comparar textos
  const ids = new Map<string, number>();
  const idDe = (v: string) => { let i = ids.get(v); if (i === undefined) { i = ids.size; ids.set(v, i); } return i; };
  for (const c of lidas) for (const l of c.linhas) {
    const tipo = tipoDoEvento(l.evento);
    if (!tipo) continue;
    // Valores normalizados uma vez só (antes era a cada comparação: com a base inteira, travava o Painel)
    const n: Record<string, string> = {};
    for (const p of PARAMETROS_DA_TELA) n[p] = l.valores[p] === undefined ? '\u0000' : norm(l.valores[p]);
    const id = PARAMETROS_DA_TELA.map((p) => idDe(n[p]));
    linhas.push({ ...l, tipo, usada: false, n, id });
  }
  // Maior volume primeiro: a busca da mais parecida olha as mais relevantes antes do limite
  linhas.sort((x, y) => y.total - x.total);
  // Índices para não comparar cada tela com todas as linhas
  const porChave = new Map<string, Linha[]>();
  const indexar = (k: string, l: Linha) => { const a = porChave.get(k); if (a) a.push(l); else porChave.set(k, [l]); };
  for (const l of linhas) {
    for (const p of ANCORAS) if (l.valores[p]) indexar(`${l.tipo}|${p}|${l.n[p]}`, l);
    indexar(`${l.tipo}|*`, l);
  }
  // Índice exato: tipo + os valores dos parâmetros conferidos (um por conjunto de parâmetros, criado quando aparece)
  const exatosPor = new Map<string, Map<string, Linha[]>>();
  const exatasDe = (tipo: TipoDaTela, ps: string[], alvo: Record<string, string>) => {
    const conj = `${tipo}|${ps.join(',')}`;
    let m = exatosPor.get(conj);
    if (!m) {
      m = new Map();
      for (const l of linhas) {
        if (l.tipo !== tipo) continue;
        const k = ps.map((p) => l.n[p]).join('\u0001');
        const a = m.get(k); if (a) a.push(l); else m.set(k, [l]);
      }
      exatosPor.set(conj, m);
    }
    return m.get(ps.map((p) => alvo[p]).join('\u0001')) || [];
  };

  const telas: TelaConferida[] = assinaturas.map((a) => {
    const conferiveis = (Object.keys(a.valores) as ParametroDaTela[]).filter((p) => comDimensao.has(p));
    const semDim = (Object.keys(a.valores) as ParametroDaTela[]).filter((p) => !comDimensao.has(p));
    const base = { ...a, total: 0, eventoRecebido: null as string | null };
    const marcarSemDim = (p: ParametroDaTela): ParametroConferido => ({ parametro: p, esperado: a.valores[p]!, recebido: null, estado: 'sem_dimensao' });
    // Os que identificam a tela (sem o index, que confirma por último)
    const principais = conferiveis.filter((p) => PRINCIPAIS.includes(p));
    const temIndex = conferiveis.includes('index');
    // Precisão: 3 ou mais parâmetros juntos. Com menos, não dá para afirmar (o mesmo location pode estar em outro mapa)
    if (!lidas.length || principais.length + (temIndex ? 1 : 0) < MINIMO_PARA_CONFERIR || principais.length < 2) {
      return { ...base, situacao: 'nao_confere', parametros: (Object.keys(a.valores) as ParametroDaTela[]).map(marcarSemDim) };
    }
    const alvo: Record<string, string> = {};
    for (const p of conferiveis) alvo[p] = norm(a.valores[p]);
    const conferido = (l: Linha, p: ParametroDaTela): ParametroConferido => {
      const r = l.valores[p] ?? null;
      return { parametro: p, esperado: a.valores[p]!, recebido: r, estado: r !== null && norm(r) === alvo[p] ? 'ok' : r === null ? 'nao_chegou' : 'diferente' };
    };

    // 1. Todos os principais batendo (e o index, quando dá para conferir)
    const exatas = exatasDe(a.tipo, principais, alvo);
    if (exatas.length) {
      const comIndex = temIndex ? exatas.filter((l) => l.n.index === alvo.index) : exatas;
      // Só o index não bate: o evento chega, a tela exata não se confirma (no ar, com aviso)
      const usadas = comIndex.length ? comIndex : exatas;
      // Poucos principais e o index não confirma: fica impreciso
      if (!comIndex.length && principais.length < MINIMO_PARA_CONFERIR) {
        const l = exatas[0];
        l.usada = true;
        return { ...base, situacao: 'parcial', total: l.total, eventoRecebido: l.evento, parametros: [...conferiveis.map((p) => conferido(l, p)), ...semDim.map(marcarSemDim)] };
      }
      usadas.forEach((l) => { l.usada = true; });
      const ref = usadas[0];
      const chegaIndex = exatas.map((l) => l.valores.index).filter(Boolean);
      return {
        ...base,
        situacao: 'no_ar',
        total: usadas.reduce((n, l) => n + l.total, 0),
        eventoRecebido: ref.evento,
        avisoIndex: temIndex && !comIndex.length
          ? (chegaIndex.length ? `O evento chega, mas com index ${[...new Set(chegaIndex)].slice(0, 3).join(', ')} (o mapa pede ${a.valores.index}).` : 'O evento chega, mas sem o index.')
          : undefined,
        parametros: [...conferiveis.map((p) => conferido(ref, p)), ...semDim.map(marcarSemDim)],
      };
    }

    // 2. A mais parecida (pelos parâmetros que separam uma tela da outra)
    const pos = conferiveis.map((p) => PARAMETROS_DA_TELA.indexOf(p));
    const esperado = conferiveis.map((p) => ids.get(alvo[p]) ?? -1);
    const candidatas = ANCORAS.filter((p) => conferiveis.includes(p))
      .flatMap((p) => (porChave.get(`${a.tipo}|${p}|${alvo[p]}`) || []).slice(0, MAX_CANDIDATAS));
    let melhor: Linha | null = null;
    let nota = 0;
    for (const l of candidatas.length ? candidatas : (porChave.get(`${a.tipo}|*`) || []).slice(0, MAX_CANDIDATAS)) {
      let n = 0;
      const v = l.id;
      for (let k = 0; k < pos.length; k += 1) if (v[pos[k]] === esperado[k]) n += 1;
      if (n > nota || (n === nota && melhor && l.total > melhor.total)) { melhor = l; nota = n; }
    }
    // Parcial: metade ou mais batendo, e pelo menos 2 juntos (nunca um parâmetro só)
    if (melhor && nota >= Math.max(2, Math.ceil(conferiveis.length / 2))) {
      melhor.usada = true;
      return {
        ...base, situacao: 'parcial', total: melhor.total, eventoRecebido: melhor.evento,
        parametros: [...conferiveis.map((p) => conferido(melhor!, p)), ...semDim.map(marcarSemDim)],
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
    foraDoMapa: linhas.filter((l) => !l.usada && Object.keys(l.valores).length > 0).map(({ evento, valores, total }) => ({ evento, valores, total })),
    temLeitura: lidas.length > 0,
    semDimensao: PARAMETROS_DA_TELA.filter((p) => !comDimensao.has(p)),
  };
}
