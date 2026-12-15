import { useEffect, useMemo, useState } from 'react';
import type { Artifact } from '../../types';
import {
  fetchDepara, fetchGa4Eventos, fetchGa4Regras, fetchGtmTags, resolverFonte,
  type Ga4Eventos, type Ga4Propriedade, type Ga4Regra, type GtmConteiner, type GtmTag, type VinculoManual,
} from '../../services/governanca';
import { chaveEvento, indiceDeEventos, telasComValores, type ContextoVinculo } from '../../domain/governanca/cruzamento';
import { isMap } from '../../domain/artifacts';
import { mapHeader } from '../../domain/export/mapContract';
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
  /** Lê de novo a base (ex.: depois de uma sincronização) */
  recarregar: () => void;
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
 * Lê o GA4 e o Tag Manager da fonte do time (a mesma para todo mundo, sem precisar abrir a
 * Governança antes) e aplica as mesmas regras das telas de Governança.
 * Fonte que falhar fica de fora, sem travar a tela.
 */
export function usePainelGovernanca(artifacts: Artifact[]): PainelGovernanca {
  const [propriedade, setPropriedade] = useState<Ga4Propriedade | null>(null);
  const [ga4Estado, setGa4Estado] = useState<{ estado: EstadoFonte; mensagem?: string }>({ estado: 'carregando' });
  const [eventos, setEventos] = useState<Ga4Eventos | null>(null);
  const [regras, setRegras] = useState<Ga4Regra[]>([]);
  const [manual, setManual] = useState<Record<string, VinculoManual[]>>({});
  const [gtmEstado, setGtmEstado] = useState<{ estado: EstadoFonte; mensagem?: string }>({ estado: 'carregando' });
  const [leituras, setLeituras] = useState<LeituraTags[]>([]);

  const [versao, setVersao] = useState(0);
  const cabecalhos = useMemo(() => artifacts.filter((a) => isMap(a)).map((a) => {
    const h = mapHeader(a);
    return { id: String(a.id), ga4: h.ga4 || '', gtm: h.gtm || '' };
  }).filter((m) => m.ga4 || m.gtm), [artifacts]);

  useEffect(() => {
    let vivo = true;
    resolverFonte(cabecalhos).then(async (f) => {
      if (!vivo) return;
      // GA4
      if (!f.propriedade) {
        setGa4Estado(f.erroGa4 ? { estado: 'erro', mensagem: f.erroGa4.message } : { estado: 'sem_escolha' });
      } else {
        const p = f.propriedade;
        setPropriedade(p);
        Promise.allSettled([fetchGa4Eventos(p.id), fetchGa4Regras(p.id), fetchDepara(p.id)]).then(([ev, rg, dp]) => {
          if (!vivo) return;
          if (rg.status === 'fulfilled') setRegras(rg.value.regras);
          if (dp.status === 'fulfilled') setManual(dp.value.vinculos || {});
          if (ev.status === 'fulfilled') { setEventos(ev.value); setGa4Estado({ estado: 'pronto' }); }
          else setGa4Estado({ estado: 'erro', mensagem: msg(ev.reason) });
        });
      }
      // Tag Manager: os contêineres da fonte do time
      if (!f.conteineres.length) {
        setGtmEstado(f.erroGtm ? { estado: 'erro', mensagem: f.erroGtm.message } : { estado: 'sem_escolha' });
        return;
      }
      const lidas = await Promise.all(f.conteineres.map((c) => fetchGtmTags(c.contaId, c.id)
        .then((r) => ({ conteiner: c, tags: r.tags, publicadaEm: r.versao?.publicadaEm || null }))
        .catch(() => null)));
      if (!vivo) return;
      const ok = lidas.filter((l): l is LeituraTags => Boolean(l));
      setLeituras(ok);
      setGtmEstado(ok.length ? { estado: 'pronto' } : { estado: 'erro', mensagem: 'Não foi possível ler os contêineres da fonte do time.' });
    }).catch((e) => { if (vivo) { setGa4Estado({ estado: 'erro', mensagem: msg(e) }); setGtmEstado({ estado: 'erro', mensagem: msg(e) }); } });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cabecalhos.length, versao]);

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
      recarregar: () => setVersao((v) => v + 1),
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
