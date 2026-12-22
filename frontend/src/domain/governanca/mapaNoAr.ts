import { useEffect, useMemo, useState } from 'react';
import type { Artifact, ScreenItem } from '../../types';
import {
  fetchApontamentos, fetchDepara, fetchFontesDoMapa, fetchGa4Combinacoes, fetchGa4Propriedades, fetchGa4Dimensoes, fetchGa4Eventos, fetchGa4Regras, fetchGtmTags,
  type FontesDoMapa, type Ga4Combinacoes, type Ga4Dimensoes, type Ga4Evento, type Ga4Regra, type GtmTag, type GtmTags, type VinculoManual,
} from '../../services/governanca';
import { mapHeader } from '../export/mapContract';
import { chaveEvento, indiceDeEventos, telasComValores, telasDaRegra, type OndeNoMapa, type ViaVinculo } from './cruzamento';
import { assinaturasDasTelas, conferirTelas, type TelaConferida } from './assinatura';
import { candidatasDoMapa, ROTULO_AMBIENTE, type Candidata } from './apontamentos';

/** PR 84: de onde veio a propriedade do GA4 usada no mapa */
export interface OrigemGa4 { id: string; nome: string; candidata: Candidata; produto: string; subproduto: string }
const ORDEM_SIT = ['no_ar', 'parcial', 'sem_disparo', 'nao_confere'] as const;
/** Conferência com o ambiente de onde veio (quando há mais de uma propriedade apontada) */
export type TelaConferidaComAmbiente = TelaConferida & { ambiente?: string };

/** Evento do GA4 ligado a uma tela do mapa */
export interface EventoDaTela {
  nome: string;
  total: number;
  serie: number[];
  conversao: boolean;
  via: ViaVinculo;
  /** O mesmo evento do GA4 também serve outros mapas: o volume não é só desta tela */
  compartilhado: boolean;
}

export interface NoArDaTela {
  eventos: EventoDaTela[];
  tags: GtmTag[];
  /** Parâmetros que a tela (ou a tag dela) envia e que não estão registrados como dimensão */
  semDimensao: string[];
  /** Tags da tela alteradas depois da última atualização do mapa */
  mudouDepois: GtmTag[];
  /** Algum evento ligado chegou no GA4 nos últimos 30 dias */
  chega: boolean;
}

const IGNORAR_PARAM = new Set(['event', 'eventname', 'index']);

/** Nomes de evento que a tela dispara (cru, normalizado e o parâmetro event). */
function eventosDaTela(tela: ScreenItem): Set<string> {
  const out = new Set<string>();
  for (const sn of tela.snippets || []) {
    if (sn.event_raw) out.add(chaveEvento(sn.event_raw));
    if (sn.event_normalized) out.add(chaveEvento(sn.event_normalized));
    for (const p of sn.parameters || []) {
      if (['event', 'event_name'].includes(String(p.path || p.name).toLowerCase())) {
        const v = String(p.normalized_value || p.raw_value || p.value || '');
        if (v && !v.includes('{{')) out.add(chaveEvento(v));
      }
    }
  }
  out.delete('');
  return out;
}

/** A tag GA4 é acionada por um dos eventos do dataLayer da tela? */
function tagDaTela(tag: GtmTag, eventos: Set<string>, nomesTela: string[]): boolean {
  for (const a of tag.acionadoresDetalhe || []) {
    const ev = a.eventoDataLayer;
    if (!ev?.valor) continue;
    const k = chaveEvento(ev.valor);
    if (ev.comparacao === 'equals' && eventos.has(k)) return true;
    if (ev.comparacao === 'contains' && [...eventos].some((e) => e.includes(k))) return true;
    if (ev.comparacao === 'matchRegex') {
      try { if (nomesTela.some((n) => new RegExp(ev.valor, 'i').test(n))) return true; } catch { /* regex inválida */ }
    }
  }
  return false;
}

export interface DadosNoAr {
  eventos: Ga4Evento[];
  regras: Ga4Regra[];
  tags: GtmTag[];
  manual: Record<string, VinculoManual[]>;
  dimensoes: Ga4Dimensoes | null;
}

/** Cruza uma tela do mapa com o GA4 e o GTM do próprio mapa (puro, sem chamadas). */
export function noArDaTela(mapa: Artifact, tela: ScreenItem, dados: DadosNoAr, indice: Map<string, OndeNoMapa[]>): NoArDaTela {
  const eventosTela = eventosDaTela(tela);
  const nomesTela = (tela.snippets || []).map((s) => s.event_raw || '').filter(Boolean);
  const ligados = new Map<string, ViaVinculo>(); // chave do evento do GA4 → caminho
  const ligar = (nome: string, via: ViaVinculo) => { const k = chaveEvento(nome); if (k && !ligados.has(k)) ligados.set(k, via); };

  // 1. De-para manual
  for (const [ev, lista] of Object.entries(dados.manual)) {
    if (lista.some((v) => String(v.mapaId) === String(mapa.id) && (v.tela === null || v.tela === tela.screen_index))) ligar(ev, 'manual');
  }
  // 2. Regras de "Criar evento" que batem com esta tela
  const telasDoMapa = telasComValores([mapa]);
  for (const r of dados.regras) {
    if (telasDaRegra(r, telasDoMapa, indice).some((o) => String(o.mapa.id) === String(mapa.id) && o.telaIndice === tela.screen_index)) ligar(r.evento, 'regra');
  }
  // 3. Tags acionadas pelo evento do dataLayer da tela
  const tags = dados.tags.filter((t) => t.ga4Evento && !t.pausada && tagDaTela(t, eventosTela, nomesTela));
  for (const t of tags) if (!t.eventoDinamico && t.nomeEvento) ligar(t.nomeEvento, 'gtm');
  // 4. Mesmo nome
  eventosTela.forEach((k) => ligar(k, 'nome'));

  const porChave = new Map(dados.eventos.map((e) => [chaveEvento(e.nome), e]));
  const eventos: EventoDaTela[] = [];
  ligados.forEach((via, k) => {
    const e = porChave.get(k);
    // "Mesmo nome" sem chegada não diz nada: só entra o que chegou ou o que foi ligado de propósito
    if (!e && via === 'nome') return;
    const outros = (indice.get(k) || []).filter((o) => String(o.mapa.id) !== String(mapa.id)).length;
    eventos.push({
      nome: e?.nome || k, total: e?.total || 0, serie: e?.serie || [], conversao: Boolean(e?.conversao), via,
      compartilhado: via === 'gtm' || via === 'nome' ? outros > 0 : false,
    });
  });
  eventos.sort((a, b) => b.total - a.total);

  // Parâmetros sem dimensão: só os que a tag da tela envia ao GA4. O nome no código do mapa
  // (dataLayer) não é o nome que chega no GA4, então sem a tag não dá para afirmar nada.
  let semDimensao: string[] = [];
  if (dados.dimensoes && tags.length) {
    const registradas = new Set(dados.dimensoes.dimensoes.map((d) => chaveEvento(d.parametro)));
    const enviados = tags.flatMap((t) => (t.parametros || []).map((p) => p.nome));
    semDimensao = [...new Set(enviados.filter((n) => {
      const k = chaveEvento(n);
      return k && !IGNORAR_PARAM.has(k) && !registradas.has(k);
    }))];
  }

  const atualizado = Date.parse(mapa.ultima_atualizacao || '');
  const mudouDepois = Number.isFinite(atualizado)
    ? tags.filter((t) => t.alteradaEm && Date.parse(t.alteradaEm) > atualizado)
    : [];

  return { eventos, tags, semDimensao, mudouDepois, chega: eventos.some((e) => e.total > 0) };
}

export type EstadoNoAr = 'carregando' | 'pronto' | 'sem_fonte';

/**
 * Tudo o que a página do mapa mostra "no ar": acha o GA4 e o GTM do cabeçalho do mapa
 * e cruza cada tela. Sem ID no cabeçalho, não cruza nada (a relação tem que ser garantida).
 */
export function useNoArDoMapa(mapa: Artifact | null, artifacts: Artifact[]) {
  const [fontes, setFontes] = useState<FontesDoMapa | null>(null);
  const [estado, setEstado] = useState<EstadoNoAr>('carregando');
  const [dados, setDados] = useState<DadosNoAr | null>(null);
  const [versao, setVersao] = useState<GtmTags['versao'] | null>(null);
  // PR 81: a mesma conferência de GA4 e GTM › Eventos recebidos (combinação de parâmetros por tela)
  const [comb, setComb] = useState<Ga4Combinacoes | null>(null);
  // PR 84: conferência em cada propriedade candidata (apontadas + cabeçalho)
  const [porCandidata, setPorCandidata] = useState<{ c: Candidata; telas: TelaConferida[] }[]>([]);
  const [origem, setOrigem] = useState<OrigemGa4 | null>(null);
  const [pidCabecalho, setPidCabecalho] = useState<string | null>(null);
  const [erro, setErro] = useState('');

  useEffect(() => {
    if (!mapa) return;
    let vivo = true;
    const h = mapHeader(mapa);
    setEstado('carregando'); setFontes(null); setDados(null); setErro(''); setComb(null); setPorCandidata([]); setOrigem(null); setPidCabecalho(null);
    (async () => {
      try {
        const [f0, apont, props] = await Promise.all([
          h.ga4 || h.gtm ? fetchFontesDoMapa(h.ga4 || '', h.gtm || '') : Promise.resolve({ ga4: null, gtm: null } as FontesDoMapa),
          fetchApontamentos().catch(() => null),
          fetchGa4Propriedades().catch(() => null),
        ]);
        if (!vivo) return;
        const pidCab = f0.ga4?.encontrado ? f0.ga4.propriedade!.id : null;
        setPidCabecalho(pidCab);
        const candidatas = candidatasDoMapa(apont, mapa.produto || '', mapa.subproduto || '', pidCab);
        const ct = f0.gtm?.encontrado ? f0.gtm.conteiner! : null;
        if (!candidatas.length && !ct) { setFontes(f0); setEstado('sem_fonte'); return; }
        const nadaC = <T,>(p: Promise<T>) => p.catch(() => null);
        // Testa todas as propriedades candidatas e fica com a que acha mais telas no ar
        const combs = await Promise.all(candidatas.map((c) => nadaC(fetchGa4Combinacoes(c.id))));
        if (!vivo) return;
        const assinaturas = assinaturasDasTelas([mapa]);
        const resultados = candidatas.map((c, i) => {
          const cb = combs[i] && Array.isArray(combs[i]!.linhas) ? combs[i]! : null;
          return { c, cb, telas: cb ? conferirTelas(assinaturas, [cb]).telas : [] };
        });
        let iPrincipal = 0;
        let melhor = -1;
        resultados.forEach((r, i) => {
          const noAr = new Set(r.telas.filter((t) => t.situacao === 'no_ar').map((t) => t.telaIndice)).size;
          if (r.cb && noAr > melhor) { melhor = noAr; iPrincipal = i; }
        });
        const principal = resultados[iPrincipal] || null;
        setPorCandidata(resultados.filter((r) => r.cb).map((r) => ({ c: r.c, telas: r.telas })));
        setComb(principal?.cb || null);
        // A propriedade escolhida vira a "fonte" do mapa (o resto da tela segue como antes)
        const f: FontesDoMapa = { ...f0 };
        if (principal) {
          const p = props?.itens.find((x) => x.id === principal.c.id) || (f0.ga4?.propriedade?.id === principal.c.id ? f0.ga4.propriedade : null);
          const prop = p || { id: principal.c.id, nome: `Propriedade ${principal.c.id}`, conta: '' };
          f.ga4 = principal.c.origem === 'cabecalho' ? f0.ga4 : { encontrado: true, valor: principal.c.id, propriedade: prop };
          setOrigem({ id: prop.id, nome: prop.nome, candidata: principal.c, produto: mapa.produto || '', subproduto: mapa.subproduto || '' });
        }
        setFontes(f);
        const pid = principal?.c.id || '';
        const nada = <T,>(p: Promise<T>) => p.catch(() => null);
        const [ev, rg, dp, dm, tg] = await Promise.all([
          pid ? nada(fetchGa4Eventos(pid)) : null,
          pid ? nada(fetchGa4Regras(pid)) : null,
          pid ? nada(fetchDepara(pid)) : null,
          pid ? nada(fetchGa4Dimensoes(pid)) : null,
          ct ? nada(fetchGtmTags(ct.contaId, ct.id)) : null,
        ]);
        if (!vivo) return;
        setVersao(tg?.versao || null);
        setDados({ eventos: ev?.eventos || [], regras: rg?.regras || [], manual: dp?.vinculos || {}, dimensoes: dm || null, tags: tg?.tags || [] });
        setEstado('pronto');
      } catch (e: any) {
        if (!vivo) return;
        setErro(e?.message || 'Não foi possível ler o GA4 e o Tag Manager agora.');
        setEstado('sem_fonte');
      }
    })();
    return () => { vivo = false; };
  }, [mapa?.id]);

  const indice = useMemo(() => indiceDeEventos(artifacts), [artifacts]);
  const porTela = useMemo(() => {
    const m = new Map<number, NoArDaTela>();
    if (!mapa || !dados) return m;
    for (const t of mapa.screens || []) m.set(t.screen_index, noArDaTela(mapa, t, dados, indice));
    return m;
  }, [mapa, dados, indice]);

  /** Conferência por tela (pode haver mais de um código de disparo por tela: interação e visualização) */
  const conferencia = useMemo(() => {
    const m = new Map<number, TelaConferidaComAmbiente[]>();
    if (!mapa || !porCandidata.length) return m;
    // Por tela, a melhor conferência entre as propriedades candidatas (com o ambiente, se houver apontamento)
    const varias = porCandidata.length > 1 || porCandidata.some((r) => r.c.origem !== 'cabecalho');
    const melhorPorChave = new Map<string, TelaConferidaComAmbiente>();
    for (const r of porCandidata) {
      for (const t of r.telas) {
        const atual = melhorPorChave.get(t.chave);
        if (!atual || ORDEM_SIT.indexOf(t.situacao) < ORDEM_SIT.indexOf(atual.situacao)) {
          melhorPorChave.set(t.chave, varias && (t.situacao === 'no_ar' || t.situacao === 'parcial') ? { ...t, ambiente: ROTULO_AMBIENTE[r.c.ambiente] } : t);
        }
      }
    }
    for (const t of melhorPorChave.values()) m.set(t.telaIndice, [...(m.get(t.telaIndice) || []), t]);
    return m;
  }, [mapa, porCandidata]);

  const resumo = useMemo(() => {
    const telas = [...porTela.values()];
    const conferidas = [...conferencia.values()].flat();
    const telasConferidas = new Set(conferidas.filter((t) => t.situacao !== 'nao_confere').map((t) => t.telaIndice));
    const noAr = new Set(conferidas.filter((t) => t.situacao === 'no_ar').map((t) => t.telaIndice));
    const parcial = new Set(conferidas.filter((t) => t.situacao === 'parcial' && !noAr.has(t.telaIndice)).map((t) => t.telaIndice));
    return {
      total: telas.length,
      chegando: telas.filter((t) => t.chega).length,
      /** Pela conferência de combinações (null quando o GA4 ainda não tem a leitura) */
      conferencia: comb ? { conferidas: telasConferidas.size, noAr: noAr.size, parcial: parcial.size, semDisparo: Math.max(0, telasConferidas.size - noAr.size - parcial.size) } : null,
      semDimensao: new Set(telas.flatMap((t) => t.semDimensao)).size,
      mudouDepois: [...new Map(telas.flatMap((t) => t.mudouDepois).map((t) => [t.id, t])).values()],
    };
  }, [porTela, conferencia, comb]);

  // O cabeçalho do mapa aponta outra propriedade que a escolhida
  const avisoCabecalho = origem && origem.candidata.origem !== 'cabecalho' && pidCabecalho && pidCabecalho !== origem.id
    ? `O cabeçalho do mapa aponta outra propriedade (${pidCabecalho})` : '';
  return { fontes, estado, erro, porTela, conferencia, diasCombinacoes: comb?.dias || 0, resumo, versao, temGa4: Boolean(fontes?.ga4?.encontrado),
    origemGa4: origem, avisoCabecalho,
    /** O cabeçalho tem GA4, mas a propriedade não foi achada agora */
    avisoGa4: fontes?.ga4 && !fontes.ga4.encontrado ? `O GA4 deste mapa (${fontes.ga4.valor || 'cabeçalho'}) não foi encontrado agora${fontes.ga4.erro ? `: ${fontes.ga4.erro}` : ''}. A conferência volta quando o GA4 responder.` : '',
    temGtm: Boolean(fontes?.gtm?.encontrado) };
}
