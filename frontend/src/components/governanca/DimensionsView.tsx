import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CircleAlert, Gauge, SlidersHorizontal, Unplug } from 'lucide-react';
import type { Artifact } from '../../types';
import { chaveConteiner, fetchGa4Dimensoes, fetchTagsDosConteineres, GovernancaErro, type GtmConteiner, type Ga4Dimensoes, type Ga4Propriedade, type GtmTag } from '../../services/governanca';
import { chaveEvento, type OndeNoMapa } from '../../domain/governanca/cruzamento';
import { Abas, AvisoFonte, BuscaLista, CabecalhoGovernanca, dicaPorEtapa, fmt, Fonte, Indicador, Legenda, MapasDoEvento, paraBusca, Situacao, type TipoSituacao } from './GovernancaUi';
import { noServidor, podeComo } from '../../auth/AuthGate';
import { Skeleton } from '../Skeleton';
import { tituloDe, useOrdenacao } from '../TabelaOrdenavel';

type Aba = 'todos' | 'sem_registro' | 'sem_uso';

/** Admin do OMNI: força leitura nova no Google e faz o de-para manual. */
const ehAdmin = () => podeComo('admin');

/** Parâmetros que não fazem sentido como dimensão personalizada. */
const IGNORAR = new Set(['event', 'event_name', '']);

const ESCOPO: Record<string, string> = { EVENT: 'Evento', USER: 'Usuário', ITEM: 'Item' };

interface Linha {
  chave: string;
  parametro: string;
  nomeGa4: string;
  escopo: string;
  registrada: boolean;
  mapas: OndeNoMapa[];
  tags: string[];
  situacao: { tipo: TipoSituacao; texto: string };
}

/** Nome do parâmetro como chega no GA4: a última parte do caminho no código do mapa. */
const folha = (caminho: string) => String(caminho || '').split('.').pop() || '';

/**
 * Parâmetros e dimensões: o que está registrado como dimensão personalizada no GA4,
 * cruzado com os parâmetros dos mapas e das tags. Parâmetro sem registro chega ao GA4,
 * mas não aparece nos relatórios.
 */
export const DimensionsView: React.FC<{
  artifacts: Artifact[];
  propriedade: Ga4Propriedade | null;
  erroFonte?: GovernancaErro | null;
  conteineres?: GtmConteiner[];
  /** Busca do topo, que vale para todas as telas de Governança */
  buscaGlobal?: string;
  onOpenMap: (mapa: Artifact, telaIndice?: number) => void;
}> = ({ artifacts, propriedade, erroFonte, conteineres, onOpenMap, buscaGlobal = '' }) => {
  const [dados, setDados] = useState<Ga4Dimensoes | null>(null);
  const [erro, setErro] = useState<GovernancaErro | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [tags, setTags] = useState<GtmTag[]>([]);
  const [aba, setAba] = useState<Aba>('todos');
  const [busca, setBusca] = useState('');

  const ler = useCallback((atualizar?: boolean) => {
    if (!propriedade) return;
    setCarregando(true);
    setErro(null);
    fetchGa4Dimensoes(propriedade.id, atualizar)
      .then(setDados)
      .catch((e) => { setDados(null); setErro(e instanceof GovernancaErro ? e : new GovernancaErro(String(e?.message || e), null)); })
      .finally(() => setCarregando(false));
  }, [propriedade]);
  useEffect(() => { setDados(null); ler(); }, [ler]);

  useEffect(() => {
    setTags([]);
    if (!conteineres?.length) return;
    let vivo = true;
    fetchTagsDosConteineres(conteineres).then((t) => { if (vivo) setTags(t); });
    return () => { vivo = false; };
  }, [(conteineres || []).map(chaveConteiner).join(',')]);

  // Parâmetro (pelo nome final) → telas dos mapas que o enviam
  const nosMapas = useMemo(() => {
    const m = new Map<string, { nome: string; mapas: OndeNoMapa[] }>();
    for (const mapa of artifacts) {
      if (mapa.measurement_class === 'GA3') continue;
      for (const tela of mapa.screens || []) {
        for (const sn of tela.snippets || []) {
          for (const p of sn.parameters || []) {
            const nome = folha(p.path || p.name);
            const k = chaveEvento(nome);
            if (IGNORAR.has(k)) continue;
            const item = m.get(k) || { nome, mapas: [] };
            if (!item.mapas.some((o) => o.mapa.id === mapa.id)) item.mapas.push({ mapa, telaIndice: tela.screen_index, status: tela.status || null });
            m.set(k, item);
          }
        }
      }
    }
    return m;
  }, [artifacts]);

  // Parâmetro → tags GA4 que o enviam
  const nasTags = useMemo(() => {
    const m = new Map<string, { nome: string; tags: string[] }>();
    for (const t of tags) {
      for (const p of t.parametros || []) {
        const k = chaveEvento(p.nome);
        if (IGNORAR.has(k)) continue;
        const item = m.get(k) || { nome: p.nome, tags: [] };
        if (!item.tags.includes(t.nome)) item.tags.push(t.nome);
        m.set(k, item);
      }
    }
    return m;
  }, [tags]);

  const linhas: Linha[] = useMemo(() => {
    if (!dados) return [];
    const out = new Map<string, Linha>();
    for (const d of dados.dimensoes) {
      const k = chaveEvento(d.parametro);
      out.set(k, { chave: k, parametro: d.parametro, nomeGa4: d.nome, escopo: ESCOPO[d.escopo] || d.escopo, registrada: true, mapas: [], tags: [], situacao: { tipo: 'ok', texto: '' } });
    }
    nosMapas.forEach((v, k) => {
      const l = out.get(k) || { chave: k, parametro: v.nome, nomeGa4: '', escopo: '', registrada: false, mapas: [], tags: [], situacao: { tipo: 'ok' as TipoSituacao, texto: '' } };
      l.mapas = v.mapas;
      out.set(k, l);
    });
    nasTags.forEach((v, k) => {
      const l = out.get(k) || { chave: k, parametro: v.nome, nomeGa4: '', escopo: '', registrada: false, mapas: [], tags: [], situacao: { tipo: 'ok' as TipoSituacao, texto: '' } };
      l.tags = v.tags;
      out.set(k, l);
    });
    return [...out.values()].map((l) => ({
      ...l,
      situacao: !l.registrada
        ? { tipo: 'alerta' as const, texto: 'Sem registro no GA4' }
        : l.mapas.length || l.tags.length ? { tipo: 'ok' as const, texto: 'Registrada' } : { tipo: 'neutro' as const, texto: 'Sem uso nos mapas' },
    })).sort((a, b) => Number(a.registrada) - Number(b.registrada) || b.mapas.length - a.mapas.length || a.parametro.localeCompare(b.parametro));
  }, [dados, nosMapas, nasTags]);

  const porEscopo = (e: string) => (dados?.dimensoes || []).filter((d) => d.escopo === e).length;
  const evento = porEscopo('EVENT');
  const usuario = porEscopo('USER');
  const semRegistro = linhas.filter((l) => !l.registrada).length;
  const semUso = linhas.filter((l) => l.registrada && !l.mapas.length && !l.tags.length).length;
  const termos = [paraBusca(buscaGlobal.trim()), paraBusca(busca.trim())].filter(Boolean);
  const termo = termos.join(' ');
  const visiveis = linhas
    .filter((l) => (aba === 'sem_registro' ? !l.registrada : aba === 'sem_uso' ? l.registrada && !l.mapas.length && !l.tags.length : true))
    .filter((l) => { const txt = paraBusca(`${l.parametro} ${l.nomeGa4} ${l.situacao.texto} ${l.tags.join(' ')}`); return termos.every((t) => txt.includes(t)); });
  const perto = (n: number, lim: number) => lim > 0 && n / lim >= 0.9;

  // Ordenar clicando no título da coluna
  const ordem = useOrdenacao(visiveis, {
    parametro: (l) => l.parametro, nome: (l) => l.nomeGa4, escopo: (l) => l.escopo, mapas: (l) => l.mapas.length, tags: (l) => l.tags.length, situacao: (l) => l.situacao.texto,
  });
  const titulo = tituloDe(ordem);

  return (
    <div className="pb-20">
      <CabecalhoGovernanca
        grupo="Conversões e coleta"
        titulo="Parâmetros e dimensões"
        texto="Os parâmetros que os mapas e as tags enviam, cruzados com as dimensões personalizadas registradas no GA4. Parâmetro sem registro chega, mas não aparece nos relatórios."
        ajuda={<>
          <p>Cada linha é um parâmetro: registrado no GA4, documentado nos mapas (pela última parte do caminho no código, como <span className="font-mono">product</span> em <span className="font-mono">product.product</span>) ou enviado pelas tags GA4 do contêiner escolhido.</p>
          <Legenda tipo="ok" rotulo="Registrada">Está registrada como dimensão personalizada e aparece nos mapas ou nas tags.</Legenda>
          <Legenda tipo="alerta" rotulo="Sem registro no GA4">Os mapas ou as tags enviam o parâmetro, mas ele não está registrado: o dado chega e ninguém consegue usar nos relatórios.</Legenda>
          <Legenda tipo="neutro" rotulo="Sem uso nos mapas">Está registrada, mas nenhum mapa nem tag usa esse nome. Pode vir de outro lugar (app, propriedade do usuário) ou estar sobrando.</Legenda>
          <p>Os limites são os do Google para a propriedade ({dados?.nivel === '360' ? 'GA4 360' : 'GA4 padrão'}). Perto do limite, novas dimensões não podem ser criadas sem arquivar alguma.</p>
        </>}
      >
        {propriedade && (
          <Fonte cor="#E8710A" nome="GA4" detalhe={`${propriedade.nome} · ${dados?.nivel === '360' ? 'GA4 360' : 'GA4 padrão'}`}
            guardadoEm={dados?.guardadoEm} aviso={dados?.aviso} podeAtualizar={ehAdmin()} atualizando={carregando} onAtualizar={() => ler(true)} />
        )}
      </CabecalhoGovernanca>

      {!propriedade && erroFonte && <AvisoFonte titulo="Não foi possível ler o GA4 agora" mensagem={erroFonte.message} dica={dicaPorEtapa(erroFonte.etapa, noServidor())} />}
      {!propriedade && !erroFonte && <AvisoFonte titulo="Escolha uma propriedade do GA4" mensagem="Use o seletor no canto superior direito para escolher qual propriedade analisar." />}
      {propriedade && erro && <AvisoFonte titulo="Não foi possível ler o GA4 agora" mensagem={erro.message} dica={dicaPorEtapa(erro.etapa, noServidor())} />}

      {propriedade && !erro && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 mt-[22px]">
            {carregando && !dados ? [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[108px] rounded-xl" />) : (
              <>
                <Indicador icone={Gauge} rotulo="Dimensões de evento" valor={`${fmt(evento)} de ${fmt(dados?.limites.evento || 0)}`} detalhe="usadas do limite da propriedade" alerta={perto(evento, dados?.limites.evento || 0)} />
                <Indicador icone={SlidersHorizontal} rotulo="Dimensões de usuário" valor={`${fmt(usuario)} de ${fmt(dados?.limites.usuario || 0)}`} detalhe={`${fmt(dados?.metricas.length || 0)} ${(dados?.metricas.length || 0) === 1 ? 'métrica personalizada' : 'métricas personalizadas'}`} alerta={perto(usuario, dados?.limites.usuario || 0)} />
                <Indicador icone={CircleAlert} rotulo="Sem registro no GA4" valor={fmt(semRegistro)} detalhe="enviados, mas fora dos relatórios" alerta={semRegistro > 0} onClick={() => setAba('sem_registro')} />
                <Indicador icone={Unplug} rotulo="Sem uso nos mapas" valor={fmt(semUso)} detalhe="registradas, sem mapa nem tag" onClick={() => setAba('sem_uso')} />
              </>
            )}
          </div>

          <div className="bg-white border border-[#E6E9EE] rounded-xl mt-[18px]">
            <div className="flex items-center justify-between px-[18px] py-3.5 border-b border-[#EEF0F3] gap-3">
              <div className="flex items-center gap-4 min-w-0">
                <p className="text-[15px] font-bold text-omni-ink shrink-0">Parâmetros</p>
                <BuscaLista valor={busca} onChange={setBusca} placeholder="Buscar parâmetro ou dimensão" />
              </div>
              <Abas<Aba> valor={aba} onChange={setAba} opcoes={[{ id: 'todos', rotulo: 'Todos' }, { id: 'sem_registro', rotulo: 'Sem registro' }, { id: 'sem_uso', rotulo: 'Sem uso nos mapas' }]} />
            </div>
            <table className="w-full table-fixed text-[13px] border-collapse">
              <colgroup><col className="w-[22%]" /><col className="w-[20%]" /><col className="w-[90px]" /><col /><col className="w-[110px]" /><col className="w-[170px]" /></colgroup>
              <thead>
                <tr className="bg-[#FAFBFC] border-b border-[#EEF0F3] text-[11.5px] font-semibold text-[#8A919C]">
                  {titulo('parametro', 'Parâmetro', { className: 'text-left px-[18px] py-2.5' })}
                  {titulo('nome', 'Nome no GA4', { className: 'text-left px-[18px] py-2.5' })}
                  {titulo('escopo', 'Escopo', { className: 'text-left px-[18px] py-2.5' })}
                  {titulo('mapas', 'Nos mapas', { className: 'text-left px-[18px] py-2.5' })}
                  {titulo('tags', 'Nas tags', { className: 'text-left px-[18px] py-2.5' })}
                  {titulo('situacao', 'Situação', { className: 'text-left px-[18px] py-2.5' })}
                </tr>
              </thead>
              <tbody>
                {carregando && !dados && [0, 1, 2, 3, 4].map((i) => (
                  <tr key={i} className="border-b border-[#F1F3F6]"><td colSpan={6} className="px-[18px] py-3"><Skeleton className="h-4 w-full" /></td></tr>
                ))}
                {ordem.ordenada.map((l) => (
                  <tr key={l.chave} className="border-b border-[#F1F3F6] last:border-0">
                    <td className="px-[18px] py-[11px] font-mono text-[12.5px] text-omni-ink break-all">{l.parametro}</td>
                    <td className="px-[18px] py-[11px] text-omni-ink-secondary">{l.nomeGa4 || <span className="text-[#A0A6B0]">—</span>}</td>
                    <td className="px-[18px] py-[11px] text-omni-ink-secondary">{l.escopo || <span className="text-[#A0A6B0]">—</span>}</td>
                    <td className="px-[18px] py-[11px]">
                      {l.mapas.length ? (
                        <div className="flex items-center gap-2"><span className="tabular-nums text-omni-ink-secondary">{fmt(l.mapas.length)}</span><MapasDoEvento lista={l.mapas} onOpenMap={onOpenMap} /></div>
                      ) : <span className="text-[#A0A6B0]">—</span>}
                    </td>
                    <td className="px-[18px] py-[11px] text-omni-ink-secondary" title={l.tags.join('\n')}>{l.tags.length ? `${fmt(l.tags.length)} ${l.tags.length === 1 ? 'tag' : 'tags'}` : <span className="text-[#A0A6B0]">—</span>}</td>
                    <td className="px-[18px] py-[11px]"><Situacao tipo={l.situacao.tipo}>{l.situacao.texto}</Situacao></td>
                  </tr>
                ))}
                {dados && visiveis.length === 0 && (
                  <tr><td colSpan={6} className="px-[18px] py-8 text-center text-sm text-omni-muted">
                    {termo ? 'Nada encontrado para essa busca.' : aba === 'sem_registro' ? 'Todo parâmetro dos mapas e das tags está registrado.' : aba === 'sem_uso' ? 'Toda dimensão registrada aparece em algum mapa ou tag.' : 'Nenhum parâmetro encontrado.'}
                  </td></tr>
                )}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-omni-muted mt-3">
            Mapas em Universal Analytics ficam de fora. {conteineres?.length ? 'As tags são as dos contêineres escolhidos em Fonte.' : 'Escolha um contêiner em Fonte para incluir os parâmetros das tags.'}
          </p>
        </>
      )}
    </div>
  );
};
