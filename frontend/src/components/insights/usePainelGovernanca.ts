import { useEffect, useMemo, useState } from 'react';
import type { Artifact } from '../../types';
import {
  chaveConteiner, fetchBaseCompleta, fetchRelacao,
  type BaseCompleta, type Ga4Propriedade, type GtmConteiner, type GtmTag, type RelacaoFontes,
} from '../../services/governanca';
import { chaveEvento, indiceDeEventos, telasComValores, type ContextoVinculo } from '../../domain/governanca/cruzamento';
import { cabecalhosDosMapas } from '../../services/preCarregar';
import { type CombinacoesGa4 } from '../../domain/governanca/assinatura';
import { resumoPorTela, type ResumoPorTela } from '../../domain/governanca/conferenciaEmSegundoPlano';
import { medir } from '../../services/medicao';
import { classificarRecebidos, eventosCobertos, resumoDasTags, type LinhaRecebida } from '../../domain/governanca/classificacao';

export interface ConteinerResumo {
  conteiner: GtmConteiner;
  ativas: number;
  custom: number;
  governada: number | null;
  publicadaEm: string | null;
}

export type EstadoFonte = 'carregando' | 'pronto' | 'sem_escolha' | 'erro';

/** Linha de evento com a propriedade de onde veio (a Insights soma todas) */
export type LinhaDaPropriedade = LinhaRecebida & { propriedadeId: string; propriedadeNome: string };

export interface PainelGovernanca {
  /** Lê de novo a base (ex.: depois de uma sincronização) */
  recarregar: () => void;
  ga4: { estado: EstadoFonte; mensagem?: string; propriedades: Ga4Propriedade[]; dias: number; guardadoEm: string | null };
  gtm: { estado: EstadoFonte; mensagem?: string; conteineres: ConteinerResumo[] };
  /** O que a tela está vendo: tudo, ou só as fontes citadas nos mapas do filtro */
  vendo: { filtrado: boolean; propriedades: number; conteineres: number };
  /** Custom Event com mapa sobre o total de Custom Event (%) */
  tagsDocumentadas: number | null;
  tagsCustom: number;
  tagsSemMapa: GtmTag[];
  /** Eventos personalizados recebidos que têm mapa (%) */
  eventosDocumentados: number | null;
  /** Eventos (personalizados e padrão) com disparo nos últimos dias, somando as propriedades */
  eventosNoAr: number | null;
  /** Conferência pelo snippet (tipo do evento + parâmetros da tela), quando a base já tem as combinações */
  porTela: { telasNoAr: number; telas: number; combinacoes: number; foraDoMapa: number } | null;
  foraDoMapa: LinhaDaPropriedade[];
  conversoes: LinhaDaPropriedade[];
  /** Conversões que caíram pela metade ou pararam */
  quedas: LinhaDaPropriedade[];
  /** Nomes de evento chegando no GA4 (normalizados); null sem a leitura */
  cobertos: Set<string> | null;
}

const msg = (e: any) => String(e?.message || e || 'Falha ao ler.');

/**
 * GA4 e Tag Manager para a Insights: TODAS as propriedades e TODOS os contêineres da base
 * (o que a sincronização salvou), com as mesmas regras das telas de Governança.
 * Por padrão vê tudo. Com filtro (filtrados = os mapas do recorte), conta só as propriedades
 * e os contêineres citados nesses mapas.
 */
export function usePainelGovernanca(artifacts: Artifact[], filtrados: Artifact[] | null = null): PainelGovernanca {
  const [base, setBase] = useState<BaseCompleta | null>(null);
  const [rel, setRel] = useState<RelacaoFontes | null>(null);
  const [estado, setEstado] = useState<{ estado: EstadoFonte; mensagem?: string }>({ estado: 'carregando' });
  const [versao, setVersao] = useState(0);
  const cabecalhos = useMemo(() => cabecalhosDosMapas(artifacts), [artifacts]);

  useEffect(() => {
    let vivo = true;
    Promise.all([fetchBaseCompleta(), cabecalhos.length ? fetchRelacao(cabecalhos).catch(() => null) : Promise.resolve(null)])
      .then(([b, r]) => {
        if (!vivo) return;
        // Os números são montados numa tarefa separada da leitura (PR 69): a tela não fica presa
        setTimeout(() => {
          if (!vivo) return;
          setBase(b);
          setRel(r);
          setEstado(b.propriedades.length || b.conteineres.length ? { estado: 'pronto' } : { estado: 'sem_escolha' });
        }, 0);
      })
      .catch((e) => { if (vivo) setEstado({ estado: 'erro', mensagem: msg(e) }); });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cabecalhos.length, versao]);

  const indice = useMemo(() => indiceDeEventos(artifacts), [artifacts]);
  const telas = useMemo(() => telasComValores(artifacts), [artifacts]);

  const calculado = useMemo(() => medir('Painel: números do GA4 e do GTM', () => {
    const recarregar = () => setVersao((v) => v + 1);
    const vazio = { foraDoMapa: [], conversoes: [], quedas: [], tagsSemMapa: [], tagsDocumentadas: null, tagsCustom: 0, eventosDocumentados: null, eventosNoAr: null, porTela: null, cobertos: null };
    if (!base || estado.estado !== 'pronto') {
      return {
        recarregar, ...vazio,
        ga4: { ...estado, propriedades: [], dias: 30, guardadoEm: null },
        gtm: { ...estado, conteineres: [] },
        vendo: { filtrado: Boolean(filtrados), propriedades: 0, conteineres: 0 },
      };
    }

    // Recorte: as propriedades e os contêineres citados nos mapas do filtro (sem filtro: todos)
    let props = base.propriedades.filter((p) => p.eventos);
    let conts = base.conteineres.filter((c) => c.tags);
    if (filtrados) {
      const ids = new Set(filtrados.map((a) => String(a.id)));
      const pids = new Set<string>();
      const cks = new Set<string>();
      for (const [pid, r] of Object.entries(rel?.propriedades || {})) {
        if (r.mapas.some((m) => ids.has(String(m)))) pids.add(pid);
        for (const [ck, mapas] of Object.entries(r.conteineres)) if (mapas.some((m) => ids.has(String(m)))) cks.add(ck);
      }
      props = props.filter((p) => pids.has(p.id));
      conts = conts.filter((c) => cks.has(chaveConteiner(c.conteiner)));
    }

    // Tags de todos os contêineres do recorte
    const tags = conts.flatMap((c) => c.tags || []);
    const resumoTags = conts.length ? resumoDasTags(tags, indice) : null;

    // Eventos de cada propriedade, classificados com as regras e o de-para dela
    const linhas: LinhaDaPropriedade[] = [];
    let dias = 30;
    let guardadoEm: string | null = null;
    let noAr = 0;
    const nomesRecebidos = new Set<string>();
    for (const p of props) {
      const ev = p.eventos!;
      dias = ev.dias || dias;
      if (ev.guardadoEm && (!guardadoEm || ev.guardadoEm > guardadoEm)) guardadoEm = ev.guardadoEm;
      const ctx: ContextoVinculo = { artifacts, indice, telas, regras: p.regras, tags, manual: p.depara };
      for (const l of classificarRecebidos(ev, ctx)) linhas.push({ ...l, propriedadeId: p.id, propriedadeNome: p.nome });
      for (const e of ev.eventos || []) if (e.total > 0) { noAr += 1; nomesRecebidos.add(chaveEvento(e.nome)); }
    }
    // Pelo snippet: cada tela do recorte conferida nas combinações que chegaram (todas as propriedades do recorte)
    const combinacoes = props.map((p) => p.combinacoes).filter(Boolean) as CombinacoesGa4[];
    // A conferência por tela roda em segundo plano (PR 69): aqui só o total de combinações
    const totalCombinacoes = combinacoes.reduce((n, c) => n + c.linhas.filter((l) => Object.keys(l.valores).length > 0).length, 0);
    const personalizados = linhas.filter((l) => l.recebido && !l.padrao);
    const documentados = personalizados.filter((l) => l.mapas.length > 0).length;
    const conversoes = linhas.filter((l) => l.recebido && l.conversao).sort((a, b) => b.total - a.total);

    return {
      recarregar,
      ga4: { estado: props.length ? 'pronto' : 'sem_escolha', propriedades: props.map(({ id, nome, conta }) => ({ id, nome, conta })), dias, guardadoEm },
      gtm: {
        estado: conts.length ? 'pronto' : 'sem_escolha',
        conteineres: conts.map((c) => {
          const r = resumoDasTags(c.tags || [], indice);
          return { conteiner: c.conteiner, ativas: r.ativas, custom: r.custom, governada: r.governada, publicadaEm: c.publicadaEm };
        }).sort((a, b) => b.ativas - a.ativas),
      },
      vendo: { filtrado: Boolean(filtrados), propriedades: props.length, conteineres: conts.length },
      tagsDocumentadas: resumoTags ? resumoTags.governada : null,
      tagsCustom: resumoTags ? resumoTags.custom : 0,
      tagsSemMapa: resumoTags ? resumoTags.semMapa : [],
      // Com as combinações: % das combinações de tela que chegam e têm tela nos mapas; sem elas, pelo nome
      eventosDocumentadosPeloNome: props.length && personalizados.length ? Math.round((documentados / personalizados.length) * 100) : null,
      combinacoesGa4: combinacoes.length ? combinacoes : null,
      totalCombinacoes,
      eventosNoAr: props.length ? noAr : null,
      // Mesma conta da aba "Fora do mapa" em Eventos recebidos (o que caiu fica na aba de quedas)
      foraDoMapa: personalizados.filter((l) => l.situacao.aba === 'fora').sort((a, b) => b.total - a.total),
      conversoes,
      quedas: conversoes.filter((l) => l.situacao.aba === 'queda'),
      cobertos: props.length ? eventosCobertos(nomesRecebidos, tags) : null,
    };
  }), [artifacts, filtrados, base, rel, estado, indice, telas]);

  // Telas no ar: calculada fora da tela e encaixada quando fica pronta
  const [resumo, setResumo] = useState<{ de: CombinacoesGa4[]; r: ResumoPorTela } | null>(null);
  const combinacoesGa4 = (calculado as any).combinacoesGa4 as CombinacoesGa4[] | null | undefined;
  useEffect(() => {
    if (!combinacoesGa4) return;
    let vivo = true;
    resumoPorTela(filtrados || artifacts, combinacoesGa4).then((r) => { if (vivo) setResumo({ de: combinacoesGa4, r }); }).catch(() => {});
    return () => { vivo = false; };
  }, [combinacoesGa4, filtrados, artifacts]);

  return useMemo(() => {
    const { combinacoesGa4: c, totalCombinacoes, eventosDocumentadosPeloNome, ...resto } = calculado as any;
    const r = c && resumo && resumo.de === c ? resumo.r : null;
    const porTela = r ? { ...r, combinacoes: totalCombinacoes } : null;
    return {
      ...resto,
      porTela,
      // Com as combinações: % das combinações de tela que chegam e têm tela nos mapas; sem elas, pelo nome
      eventosDocumentados: porTela && porTela.combinacoes
        ? Math.round(((porTela.combinacoes - porTela.foraDoMapa) / porTela.combinacoes) * 100)
        : eventosDocumentadosPeloNome ?? null,
    } as PainelGovernanca;
  }, [calculado, resumo]);
}
