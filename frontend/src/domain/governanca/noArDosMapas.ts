import { useEffect, useState } from 'react';
import type { Artifact } from '../../types';
import { fetchApontamentos, fetchFontesDoMapa, fetchGa4Combinacoes, fetchGa4Propriedades, type Ga4Combinacoes } from '../../services/governanca';
import { mapHeader } from '../export/mapContract';
import { assinaturasDasTelas, conferirTelas, type AssinaturaDaTela, type SituacaoDaTela } from './assinatura';
import { candidatasDoMapa, ROTULO_AMBIENTE, type Ambiente, type Candidata } from './apontamentos';

/**
 * PR 85: "No GA4" do resumo do mapa e do compilado do produto (Mapas › Produtos).
 * A mesma conferência do Visualizar mapa (PR 84): cada evento (código de disparo de tela) é conferido
 * em todas as propriedades candidatas do mapa (apontadas em Configurações › Propriedades + cabeçalho)
 * e fica com o melhor resultado. Aqui só conta; o detalhe tela a tela continua no Visualizar mapa.
 */
export interface NoArDosMapas {
  estado: 'carregando' | 'pronto' | 'sem_fonte';
  /** Eventos que dá para conferir (têm a combinação de parâmetros e a propriedade tem as dimensões) */
  conferidos: number;
  noAr: number;
  parcial: number;
  semDisparo: number;
  /** Propriedades onde algo chegou, com o ambiente quando veio de apontamento */
  propriedades: string[];
}

const ORDEM: SituacaoDaTela[] = ['no_ar', 'parcial', 'sem_disparo', 'nao_confere'];
// Leituras guardadas enquanto a página está aberta: abrir outro mapa ou produto não lê tudo de novo
const combinacoes = new Map<string, Promise<Ga4Combinacoes | null>>();
const fontes = new Map<string, Promise<string | null>>();
const combinacoesDe = (id: string) => {
  if (!combinacoes.has(id)) combinacoes.set(id, fetchGa4Combinacoes(id).then((c) => (c && Array.isArray(c.linhas) ? c : null)).catch(() => null));
  return combinacoes.get(id)!;
};
const propriedadeDoCabecalho = (valor: string) => {
  if (!fontes.has(valor)) fontes.set(valor, fetchFontesDoMapa(valor, '').then((f) => (f.ga4?.encontrado ? f.ga4.propriedade!.id : null)).catch(() => null));
  return fontes.get(valor)!;
};

export function useNoArDosMapas(mapas: Artifact[] | null): NoArDosMapas | null {
  const [r, setR] = useState<NoArDosMapas | null>(null);
  const chave = (mapas || []).map((m) => m.id).join(',');
  useEffect(() => {
    if (!mapas || !mapas.length) { setR(null); return; }
    let vivo = true;
    setR({ estado: 'carregando', conferidos: 0, noAr: 0, parcial: 0, semDisparo: 0, propriedades: [] });
    (async () => {
      const [apont, props] = await Promise.all([fetchApontamentos().catch(() => null), fetchGa4Propriedades().catch(() => null)]);
      // Candidatas de cada mapa
      const cabecalhos = [...new Set(mapas.map((m) => mapHeader(m).ga4 || '').filter(Boolean))];
      const doCab = new Map(await Promise.all(cabecalhos.map(async (v) => [v, await propriedadeDoCabecalho(v)] as const)));
      const porPropriedade = new Map<string, { c: Candidata; assinaturas: AssinaturaDaTela[] }[]>();
      const assinaturas = assinaturasDasTelas(mapas);
      const doMapa = new Map<string, AssinaturaDaTela[]>();
      for (const a of assinaturas) doMapa.set(String(a.mapa.id), [...(doMapa.get(String(a.mapa.id)) || []), a]);
      for (const m of mapas) {
        const lista = doMapa.get(String(m.id));
        if (!lista) continue;
        const cab = mapHeader(m).ga4 || '';
        for (const c of candidatasDoMapa(apont, m.produto || '', m.subproduto || '', cab ? doCab.get(cab) || null : null)) {
          porPropriedade.set(c.id, [...(porPropriedade.get(c.id) || []), { c, assinaturas: lista }]);
        }
      }
      if (!porPropriedade.size) { if (vivo) setR({ estado: 'sem_fonte', conferidos: 0, noAr: 0, parcial: 0, semDisparo: 0, propriedades: [] }); return; }
      // Uma conferência por propriedade, com todas as telas dos mapas que a têm como candidata
      const melhor = new Map<string, { s: SituacaoDaTela; id: string; ambiente: Ambiente | null }>();
      let algumaLida = false;
      for (const [id, grupos] of porPropriedade) {
        const cb = await combinacoesDe(id);
        if (!vivo) return;
        if (!cb) continue;
        algumaLida = true;
        const ambientes = new Map<string, Ambiente | null>();
        for (const g of grupos) for (const a of g.assinaturas) ambientes.set(a.chave, g.c.origem === 'cabecalho' ? null : g.c.ambiente);
        const unicas = [...new Map(grupos.flatMap((g) => g.assinaturas).map((a) => [a.chave, a])).values()];
        for (const t of conferirTelas(unicas, [cb]).telas) {
          const atual = melhor.get(t.chave);
          if (!atual || ORDEM.indexOf(t.situacao) < ORDEM.indexOf(atual.s)) melhor.set(t.chave, { s: t.situacao, id, ambiente: ambientes.get(t.chave) ?? null });
        }
      }
      if (!vivo) return;
      if (!algumaLida) { setR({ estado: 'sem_fonte', conferidos: 0, noAr: 0, parcial: 0, semDisparo: 0, propriedades: [] }); return; }
      const vals = [...melhor.values()];
      const conta = (s: SituacaoDaTela) => vals.filter((v) => v.s === s).length;
      const usadas = new Map<string, number>();
      for (const v of vals) {
        if (v.s !== 'no_ar' && v.s !== 'parcial') continue;
        const nome = props?.itens.find((p) => p.id === v.id)?.nome || `Propriedade ${v.id}`;
        const rotulo = v.ambiente ? `${nome} (${ROTULO_AMBIENTE[v.ambiente]})` : nome;
        usadas.set(rotulo, (usadas.get(rotulo) || 0) + 1);
      }
      setR({
        estado: 'pronto', noAr: conta('no_ar'), parcial: conta('parcial'), semDisparo: conta('sem_disparo'),
        conferidos: vals.filter((v) => v.s !== 'nao_confere').length,
        propriedades: [...usadas.entries()].sort((a, b) => b[1] - a[1]).map(([n]) => n),
      });
    })().catch(() => { if (vivo) setR({ estado: 'sem_fonte', conferidos: 0, noAr: 0, parcial: 0, semDisparo: 0, propriedades: [] }); });
    return () => { vivo = false; };
  }, [chave]);
  return r;
}
