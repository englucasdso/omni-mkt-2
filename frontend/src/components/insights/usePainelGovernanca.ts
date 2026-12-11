import { useEffect, useMemo, useState } from 'react';
import type { Artifact } from '../../types';
import {
  chaveConteiner, fetchDepara, fetchGa4Eventos, fetchGa4Propriedades, fetchGa4Regras, fetchGtmConteineres, fetchGtmTags,
  lerConteinerEscolhido, lerConteineresEscolhidos, lerPropriedadeEscolhida,
  type Ga4Eventos, type Ga4Propriedade, type Ga4Regra, type GtmConteiner, type GtmTag, type VinculoManual,
} from '../../services/governanca';
import { chaveEvento, indiceDeEventos, telasComValores, type ContextoVinculo } from '../../domain/governanca/cruzamento';
import { classificarRecebidos, eventosCobertos, resumoDasTags, type LinhaRecebida } from '../../domain/governanca/classificacao';

export interface ConteinerResumo {
  conteiner: GtmConteiner;
  ativas: number;
  custom: number;
  governada: number | null;
  publicadaEm: string | null;
}

export type EstadoFonte = 'carregando' | 'pronto' | 'sem_escolha' | 'erro';

export interface PainelGovernanca {
  ga4: { estado: EstadoFonte; mensagem?: string; propriedade: Ga4Propriedade | null; dias: number; guardadoEm: string | null };
  gtm: { estado: EstadoFonte; mensagem?: string; conteineres: ConteinerResumo[] };
  /** Custom Event com mapa sobre o total de Custom Event (%) */
  tagsDocumentadas: number | null;
  tagsSemMapa: GtmTag[];
  /** Eventos personalizados recebidos que têm mapa (%) */
  eventosDocumentados: number | null;
  foraDoMapa: LinhaRecebida[];
  conversoes: LinhaRecebida[];
  /** Conversões que caíram pela metade ou pararam */
  quedas: LinhaRecebida[];
  /** Nomes de evento chegando no GA4 (normalizados); null sem a leitura */
  cobertos: Set<string> | null;
}

interface LeituraTags { conteiner: GtmConteiner; tags: GtmTag[]; publicadaEm: string | null }

const msg = (e: any) => String(e?.message || e || 'Falha ao ler.');

/**
 * Lê o GA4 e o Tag Manager escolhidos na Governança (a mesma escolha, guardada no navegador)
 * e aplica as mesmas regras das telas de Governança. Fonte que falhar fica de fora, sem travar a tela.
 */
export function usePainelGovernanca(artifacts: Artifact[]): PainelGovernanca {
  const [propriedade, setPropriedade] = useState<Ga4Propriedade | null>(null);
  const [ga4Estado, setGa4Estado] = useState<{ estado: EstadoFonte; mensagem?: string }>({ estado: 'carregando' });
  const [eventos, setEventos] = useState<Ga4Eventos | null>(null);
  const [regras, setRegras] = useState<Ga4Regra[]>([]);
  const [manual, setManual] = useState<Record<string, VinculoManual[]>>({});
  const [gtmEstado, setGtmEstado] = useState<{ estado: EstadoFonte; mensagem?: string }>({ estado: 'carregando' });
  const [leituras, setLeituras] = useState<LeituraTags[]>([]);

  useEffect(() => {
    let vivo = true;
    const id = lerPropriedadeEscolhida();
    if (!id) {
      setGa4Estado({ estado: 'sem_escolha' });
      setGtmEstado({ estado: 'sem_escolha' });
      return;
    }
    fetchGa4Propriedades()
      .then(async ({ itens }) => {
        const p = (Array.isArray(itens) ? itens : []).find((x) => x.id === id) || { id, nome: id, conta: '' };
        if (!vivo) return;
        setPropriedade(p);
        const [ev, rg, dp] = await Promise.allSettled([fetchGa4Eventos(p.id), fetchGa4Regras(p.id), fetchDepara(p.id)]);
        if (!vivo) return;
        if (rg.status === 'fulfilled') setRegras(Array.isArray(rg.value?.regras) ? rg.value.regras : []);
        if (dp.status === 'fulfilled') setManual(dp.value?.vinculos || {});
        if (ev.status === 'fulfilled' && Array.isArray(ev.value?.eventos)) { setEventos(ev.value); setGa4Estado({ estado: 'pronto' }); }
        else if (ev.status === 'fulfilled') setGa4Estado({ estado: 'erro', mensagem: 'O servidor devolveu uma leitura do GA4 sem eventos.' });
        else setGa4Estado({ estado: 'erro', mensagem: msg(ev.reason) });
      })
      .catch((e) => { if (vivo) { setGa4Estado({ estado: 'erro', mensagem: msg(e) }); setGtmEstado({ estado: 'erro', mensagem: msg(e) }); } });

    // Contêineres escolhidos para essa propriedade (ou o único escolhido antes)
    const varios = lerConteineresEscolhidos();
    const chaves = varios && varios.propriedade === id ? varios.conteineres : [lerConteinerEscolhido()].filter(Boolean);
    if (!chaves.length) { setGtmEstado({ estado: 'sem_escolha' }); return () => { vivo = false; }; }
    fetchGtmConteineres()
      .then(async ({ itens }) => {
        const escolhidos = (Array.isArray(itens) ? itens : []).filter((c) => chaves.includes(chaveConteiner(c)));
        const lidas = await Promise.all(escolhidos.map((c) => fetchGtmTags(c.contaId, c.id)
          .then((r) => ({ conteiner: c, tags: Array.isArray(r?.tags) ? r.tags : [], publicadaEm: r?.versao?.publicadaEm || null }))
          .catch(() => null)));
        if (!vivo) return;
        const ok = lidas.filter((l): l is LeituraTags => Boolean(l));
        setLeituras(ok);
        setGtmEstado(ok.length ? { estado: 'pronto' } : { estado: 'erro', mensagem: 'Não foi possível ler os contêineres escolhidos.' });
      })
      .catch((e) => { if (vivo) setGtmEstado({ estado: 'erro', mensagem: msg(e) }); });
    return () => { vivo = false; };
  }, []);

  const indice = useMemo(() => indiceDeEventos(artifacts), [artifacts]);
  const telas = useMemo(() => telasComValores(artifacts), [artifacts]);
  const tags = useMemo(() => leituras.flatMap((l) => l.tags), [leituras]);

  return useMemo(() => {
    const ctx: ContextoVinculo = { artifacts, indice, telas, regras, tags, manual };
    const linhas = eventos ? classificarRecebidos(eventos, ctx) : [];
    const personalizados = linhas.filter((l) => l.recebido && !l.padrao);
    const documentados = personalizados.filter((l) => l.mapas.length > 0).length;
    // Mesma conta da aba "Fora do mapa" em Eventos recebidos (o que caiu fica na aba de quedas)
    const fora = personalizados.filter((l) => l.situacao.aba === 'fora');
    const conversoes = linhas.filter((l) => l.recebido && l.conversao).sort((a, b) => b.total - a.total);
    const resumoTags = leituras.length ? resumoDasTags(tags, indice) : null;
    const nomesRecebidos = new Set((eventos?.eventos || []).filter((e) => e.total > 0).map((e) => chaveEvento(e.nome)));
    return {
      ga4: { ...ga4Estado, propriedade, dias: eventos?.dias || 30, guardadoEm: eventos?.guardadoEm || null },
      gtm: {
        ...gtmEstado,
        conteineres: leituras.map((l) => {
          const r = resumoDasTags(l.tags, indice);
          return { conteiner: l.conteiner, ativas: r.ativas, custom: r.custom, governada: r.governada, publicadaEm: l.publicadaEm };
        }),
      },
      tagsDocumentadas: resumoTags ? resumoTags.governada : null,
      tagsSemMapa: resumoTags ? resumoTags.semMapa : [],
      eventosDocumentados: eventos && personalizados.length ? Math.round((documentados / personalizados.length) * 100) : null,
      foraDoMapa: fora.sort((a, b) => b.total - a.total),
      conversoes,
      quedas: conversoes.filter((l) => l.situacao.aba === 'queda'),
      cobertos: eventos ? eventosCobertos(nomesRecebidos, tags) : null,
    };
  }, [artifacts, indice, telas, regras, tags, manual, eventos, leituras, ga4Estado, gtmEstado, propriedade]);
}
