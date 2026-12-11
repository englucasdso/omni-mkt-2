import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, ChevronDown, ChevronRight, ExternalLink, GitCompareArrows, History, Link2Off, Pause, Tags, TriangleAlert } from 'lucide-react';
import type { Artifact } from '../../types';
import { chaveConteiner, fetchGtmTags, GovernancaErro, type GtmConteiner, type GtmTag, type GtmTags } from '../../services/governanca';
import { chaveEvento, indiceDeEventos, mapasPeloAcionador, type OndeNoMapa } from '../../domain/governanca/cruzamento';
import { Abas, AvisoFonte, BuscaLista, CabecalhoGovernanca, dataCurta, dicaPorEtapa, fmt, Fonte, Indicador, Legenda, MapasDoEvento, paraBusca, Situacao, type TipoSituacao } from './GovernancaUi';
import { noServidor, podeComo } from '../../auth/AuthGate';
import { Skeleton } from '../Skeleton';
import { tituloDe, useOrdenacao } from '../TabelaOrdenavel';

type Aba = 'todas' | 'custom' | 'padrao' | 'semMapa' | 'pausadas' | 'recentes';

interface Linha {
  tag: GtmTag;
  conteiner: GtmConteiner;
  /** Acionada por evento do dataLayer (Custom Event): é a que precisa ter mapa */
  customEvent: boolean;
  /** Eventos do dataLayer dos acionadores (o de-para com o código do mapa) */
  eventosDataLayer: string[];
  onde: OndeNoMapa | null;
  mapas: OndeNoMapa[];
  situacao: { tipo: TipoSituacao; texto: string };
  alerta: boolean;
}

interface Leitura { conteiner: GtmConteiner; dados: GtmTags | null; erro: GovernancaErro | null }

/** Admin do OMNI: força leitura nova no Google e faz o de-para manual. */
const ehAdmin = () => podeComo('admin');
const DIAS_RECENTES = 30;
const comoErro = (e: any) => (e instanceof GovernancaErro ? e : new GovernancaErro(String(e?.message || e), null));

/** Nome legível do tipo de tag do Tag Manager. */
function tipoTag(t: GtmTag): string {
  if (t.ga4Evento) return 'Evento GA4';
  if (t.tipo === 'googtag' || t.tipo === 'gaawc') return 'Google tag';
  if (t.tipo === 'html') return 'HTML personalizado';
  if (/^(flc|fls|awct|sp|gclidw)$/.test(t.tipo)) return 'Mídia';
  return t.tipo || '—';
}

/**
 * Tags e acionadores: o que está implementado nos contêineres escolhidos (versão publicada),
 * cruzado com os mapas. Tag acionada por evento do dataLayer (Custom Event) precisa ter mapa;
 * a de gatilho padrão (Page View, clique, timer) fica fora da conta.
 */
export const TagsTriggersView: React.FC<{
  artifacts: Artifact[];
  conteineres: GtmConteiner[];
  onOpenMap: (mapa: Artifact, telaIndice?: number) => void;
  /** Falha ao listar as fontes (proxy, login...): mostrada no lugar da tela */
  erroFonte?: GovernancaErro | null;
  /** Busca do topo, que vale para todas as telas de Governança */
  buscaGlobal?: string;
}> = ({ artifacts, conteineres, onOpenMap, erroFonte, buscaGlobal = '' }) => {
  const [leituras, setLeituras] = useState<Leitura[] | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [aba, setAba] = useState<Aba>('custom');
  const [busca, setBusca] = useState('');
  const [aberta, setAberta] = useState<string | null>(null);
  const [filtroConteiner, setFiltroConteiner] = useState<string>('');
  const chaves = conteineres.map(chaveConteiner).join(',');

  const ler = useCallback((atualizar?: boolean) => {
    if (!conteineres.length) return;
    setCarregando(true);
    Promise.all(conteineres.map((c) => fetchGtmTags(c.contaId, c.id, atualizar)
      .then((dados) => ({ conteiner: c, dados, erro: null }))
      .catch((e) => ({ conteiner: c, dados: null, erro: comoErro(e) }))))
      .then(setLeituras)
      .finally(() => setCarregando(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chaves]);

  useEffect(() => { setLeituras(null); setFiltroConteiner(''); ler(); }, [ler]);

  const indice = useMemo(() => indiceDeEventos(artifacts), [artifacts]);
  const varios = conteineres.length > 1;
  const lidas = (leituras || []).filter((l) => l.dados);
  const falhas = (leituras || []).filter((l) => l.erro);

  const todasLinhas: Linha[] = useMemo(() => lidas.flatMap(({ conteiner, dados }) => dados!.tags.map((tag) => {
    const eventosDataLayer = (tag.acionadoresDetalhe || []).map((a) => a.eventoDataLayer?.valor || '').filter(Boolean);
    const customEvent = tag.ga4Evento && eventosDataLayer.length > 0;
    // Pelo acionador (evento do dataLayer que está no mapa) e, depois, pelo nome do evento
    const mapas: OndeNoMapa[] = [];
    if (tag.ga4Evento) {
      const vistos = new Set<string>();
      const porNome = tag.eventoDinamico ? [] : (indice.get(chaveEvento(tag.nomeEvento)) || []).map((o) => ({ ...o, via: 'nome' as const, detalhe: 'o mesmo nome aparece no código de disparo' }));
      for (const o of [...mapasPeloAcionador(tag, indice), ...porNome]) {
        if (vistos.has(o.mapa.id)) continue;
        vistos.add(o.mapa.id);
        mapas.push(o);
      }
    }
    const onde = mapas[0] || null;
    let situacao: Linha['situacao'];
    if (tag.acionadores.length === 0) situacao = { tipo: 'alerta', texto: 'Sem acionador' };
    else if (tag.pausada) situacao = { tipo: 'neutro', texto: 'Pausada' };
    else if (!tag.ga4Evento) situacao = { tipo: 'neutro', texto: 'Fora do escopo de mapas' };
    else if (onde) situacao = { tipo: 'ok', texto: 'Documentada' };
    else if (customEvent) situacao = { tipo: 'alerta', texto: 'Custom Event sem mapa' };
    else if (tag.eventoDinamico) situacao = { tipo: 'neutro', texto: 'Nome de evento dinâmico' };
    else situacao = { tipo: 'neutro', texto: 'Gatilho padrão' };
    return { tag, conteiner, customEvent, eventosDataLayer, onde, mapas, situacao, alerta: situacao.tipo === 'alerta' };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  })), [leituras, indice]);

  // Filtro rápido por contêiner (com mais de um escolhido)
  const linhas = filtroConteiner ? todasLinhas.filter((l) => chaveConteiner(l.conteiner) === filtroConteiner) : todasLinhas;
  const ativas = linhas.filter((l) => !l.tag.pausada);
  const custom = ativas.filter((l) => l.customEvent);
  const customComMapa = custom.filter((l) => l.mapas.length > 0).length;
  const semMapa = custom.filter((l) => l.mapas.length === 0);
  const padrao = ativas.filter((l) => l.tag.ga4Evento && !l.customEvent);
  const semAcionador = linhas.filter((l) => l.tag.acionadores.length === 0).length;
  const pausadas = linhas.filter((l) => l.tag.pausada);
  const pausadasComMapa = pausadas.filter((l) => l.mapas.length > 0).length;
  const governada = custom.length ? Math.round((customComMapa / custom.length) * 100) : null;

  // Mapa × implementação: eventos documentados nos mapas versus tags de evento GA4
  const cruzamento = useMemo(() => {
    const doMapa = new Set(indice.keys());
    const nasTags = new Set<string>();
    for (const l of linhas) {
      if (!l.tag.ga4Evento) continue;
      if (!l.tag.eventoDinamico) nasTags.add(chaveEvento(l.tag.nomeEvento));
      for (const a of l.tag.acionadoresDetalhe || []) if (a.eventoDataLayer?.comparacao === 'equals') nasTags.add(chaveEvento(a.eventoDataLayer.valor));
    }
    let comTag = 0;
    doMapa.forEach((k) => { if (nasTags.has(k)) comTag += 1; });
    return { totalMapa: doMapa.size, comTag, semTag: doMapa.size - comTag, dinamicas: linhas.filter((l) => l.tag.eventoDinamico).length };
  }, [indice, linhas]);

  // Mudança recente sem o mapa acompanhar: tag alterada depois da última atualização do mapa
  const desatualizados = linhas.filter((l) => l.onde && l.tag.alteradaEm && l.onde.mapa.ultima_atualizacao
    && new Date(l.tag.alteradaEm) > new Date(l.onde.mapa.ultima_atualizacao));

  const limiteRecente = Date.now() - DIAS_RECENTES * 86_400_000;
  const recentes = linhas.filter((l) => l.tag.alteradaEm && new Date(l.tag.alteradaEm).getTime() >= limiteRecente);
  // Busca do topo e da lista: tag, evento GA4, evento do dataLayer (de-para), mapa e contêiner
  const termos = [paraBusca(buscaGlobal.trim()), paraBusca(busca.trim())].filter(Boolean);
  const textoBusca = (l: Linha) => paraBusca([l.tag.nome, l.tag.nomeEvento, l.situacao.texto, l.conteiner.nome, l.conteiner.publicId, ...l.tag.acionadores, ...l.eventosDataLayer, ...l.mapas.map((m) => m.mapa.titulo)].join(' '));
  const daAba = (l: Linha) => aba === 'custom' ? l.customEvent && !l.tag.pausada
    : aba === 'padrao' ? l.tag.ga4Evento && !l.customEvent && !l.tag.pausada
    : aba === 'semMapa' ? l.customEvent && !l.tag.pausada && l.mapas.length === 0
    : aba === 'pausadas' ? l.tag.pausada
    : aba === 'recentes' ? Boolean(l.tag.alteradaEm && new Date(l.tag.alteradaEm).getTime() >= limiteRecente)
    : true;
  const visiveis = linhas
    .filter(daAba)
    .filter((l) => termos.every((t) => textoBusca(l).includes(t)))
    .sort((a, b) => Number(b.alerta) - Number(a.alerta) || (b.tag.alteradaEm || '').localeCompare(a.tag.alteradaEm || ''));
  // Ordenar clicando no título da coluna
  const ordem = useOrdenacao(visiveis, {
    tag: (l) => l.tag.nome, conteiner: (l) => l.conteiner.nome, datalayer: (l) => l.eventosDataLayer[0], alterada: (l) => l.tag.alteradaEm, mapa: (l) => l.mapas[0]?.mapa.titulo, situacao: (l) => l.situacao.texto,
  });
  const titulo = tituloDe(ordem);
  const versaoUnica = (filtroConteiner ? lidas.find((l) => chaveConteiner(l.conteiner) === filtroConteiner) : lidas.length === 1 ? lidas[0] : null)?.dados || null;
  const colunas = varios ? 6 : 5;

  return (
    <div className="pb-20">
      <CabecalhoGovernanca
        grupo="Implementação e mudanças"
        titulo="Tags e acionadores"
        texto="O que está publicado no Tag Manager, cruzado com os mapas que apontam para estes contêineres e esta propriedade."
        ajuda={<>
          <p>A lista traz as tags da versão publicada de cada contêiner escolhido em Fonte. As tags acionadas por evento do dataLayer (Custom Event) são as que precisam de mapa; as de gatilho padrão (Page View, clique, timer) ficam fora da conta.</p>
          <Legenda tipo="ok" rotulo="Documentada">Tag ligada a um mapa: pelo evento do dataLayer que dispara o acionador (o mesmo do código do mapa) ou pelo nome do evento.</Legenda>
          <Legenda tipo="alerta" rotulo="Custom Event sem mapa">Tag acionada por evento do dataLayer, publicada, mas nenhum mapa do OMNI tem esse evento. Implementação sem documentação.</Legenda>
          <Legenda tipo="alerta" rotulo="Sem acionador">A tag não tem acionador: está publicada, mas nunca dispara.</Legenda>
          <Legenda tipo="neutro" rotulo="Gatilho padrão">Tag de evento GA4 disparada por Page View, clique, timer ou outro gatilho que não é do dataLayer. Fica fora da % governada.</Legenda>
          <Legenda tipo="neutro" rotulo="Pausada">A tag foi pausada no Tag Manager e não dispara.</Legenda>
          <Legenda tipo="neutro" rotulo="Fora do escopo de mapas">Tag que não é de evento GA4 (mídia, Google tag, HTML). Não é documentada nos mapas.</Legenda>
          <p>A busca acha a tag pelo nome, pelo evento do GA4, pelo evento do dataLayer e pelo nome do mapa ligado.</p>
        </>}
      >
        {conteineres.length > 0 && (
          <Fonte cor="#2E7DD7" nome="Tag Manager"
            detalhe={varios ? `${conteineres.length} contêineres` : `contêiner ${conteineres[0].publicId || conteineres[0].nome}${versaoUnica?.versao.id ? ` · versão publicada ${versaoUnica.versao.id}` : ''}`}
            guardadoEm={lidas[0]?.dados?.guardadoEm} aviso={lidas.find((l) => l.dados?.aviso)?.dados?.aviso} podeAtualizar={ehAdmin()} atualizando={carregando} onAtualizar={() => ler(true)} />
        )}
      </CabecalhoGovernanca>

      {!conteineres.length && erroFonte && (
        <AvisoFonte titulo="Não foi possível ler o Tag Manager agora" mensagem={erroFonte.message} dica={dicaPorEtapa(erroFonte.etapa, noServidor())} />
      )}
      {!conteineres.length && !erroFonte && (
        <AvisoFonte titulo="Escolha um contêiner do Tag Manager" mensagem="Use o botão Fonte, no canto superior direito, para escolher o GA4 e os contêineres." />
      )}
      {falhas.map((f) => (
        <AvisoFonte key={chaveConteiner(f.conteiner)} titulo={`Não foi possível ler o contêiner ${f.conteiner.nome} agora`} mensagem={f.erro!.message} dica={dicaPorEtapa(f.erro!.etapa, noServidor())} />
      ))}

      {conteineres.length > 0 && (lidas.length > 0 || carregando) && (
        <>
          {varios && (
            <div className="flex flex-wrap items-center gap-2 mt-4" role="tablist" aria-label="Filtrar por contêiner">
              {[{ k: '', rotulo: `Todos · ${conteineres.length}` }, ...conteineres.map((c) => ({ k: chaveConteiner(c), rotulo: `${c.nome} · ${c.publicId}` }))].map((o) => (
                <button key={o.k || 'todos'} type="button" role="tab" aria-selected={filtroConteiner === o.k} onClick={() => setFiltroConteiner(o.k)}
                  className={`text-xs font-semibold px-3 py-1.5 rounded-full cursor-pointer transition-colors ${filtroConteiner === o.k ? 'bg-omni-ink text-white' : 'bg-[#F1F3F6] text-omni-ink-secondary hover:bg-[#E6E9EE]'}`}>
                  {o.rotulo}
                </button>
              ))}
            </div>
          )}

          {/* % governada: tags de Custom Event com mapa sobre o total de Custom Event */}
          {governada !== null && (
            <div className="mt-4 bg-white border border-[#E6E9EE] rounded-xl px-5 py-4 flex items-center gap-4">
              <div className="relative w-14 h-14 shrink-0" aria-hidden="true">
                <svg viewBox="0 0 36 36" className="w-14 h-14 -rotate-90">
                  <circle cx="18" cy="18" r="15.5" fill="none" stroke="#EEF0F3" strokeWidth="4" />
                  <circle cx="18" cy="18" r="15.5" fill="none" stroke="#A3122E" strokeWidth="4" strokeLinecap="round" strokeDasharray={`${(governada / 100) * 97.4} 97.4`} />
                </svg>
                <span className="absolute inset-0 flex items-center justify-center text-[13px] font-bold text-omni-ink tabular-nums">{governada}%</span>
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-[15px] font-bold text-omni-ink">{governada}% das tags de Custom Event estão documentadas em mapa</p>
                <p className="text-[13px] text-omni-ink-secondary mt-0.5">
                  {fmt(customComMapa)} de {fmt(custom.length)} tags ativas acionadas por evento do dataLayer têm mapa. As {fmt(padrao.length)} de gatilho padrão (Page View, clique, timer) ficam fora da conta.
                </p>
              </div>
              {semMapa.length > 0 && (
                <button type="button" onClick={() => setAba('semMapa')}
                  className="shrink-0 inline-flex items-center gap-1.5 h-8 px-3.5 rounded-full border border-[#F6D7A8] bg-[#FFFBF4] text-xs font-semibold text-[#B45309] hover:bg-[#FDF1DE] cursor-pointer">
                  <TriangleAlert className="w-3.5 h-3.5" /> Ver as {fmt(semMapa.length)} sem mapa
                </button>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 mt-[18px]">
            {carregando && !leituras ? [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[108px] rounded-xl" />) : (
              <>
                <Indicador icone={Tags} rotulo="Tags ativas" valor={fmt(ativas.length)} detalhe="na versão publicada" onClick={() => setAba('todas')} ativo={aba === 'todas'} />
                <Indicador icone={Link2Off} rotulo="Custom Event sem mapa" valor={fmt(semMapa.length)} detalhe="evento do dataLayer sem mapa" alerta={semMapa.length > 0} onClick={() => setAba('semMapa')} ativo={aba === 'semMapa'} />
                <Indicador icone={TriangleAlert} rotulo="Sem acionador" valor={fmt(semAcionador)} detalhe="nunca disparam" alerta={semAcionador > 0} onClick={() => setAba('todas')} />
                <Indicador icone={Pause} rotulo="Pausadas" valor={fmt(pausadas.length)} detalhe={`mapa diz que deveriam rodar: ${fmt(pausadasComMapa)}`} onClick={() => setAba('pausadas')} ativo={aba === 'pausadas'} />
              </>
            )}
          </div>

          {lidas.length > 0 && (
            <div className="grid grid-cols-1 lg:grid-cols-[1.1fr_1fr] gap-3.5 mt-[18px]">
              <div className="bg-white border border-[#E6E9EE] rounded-xl px-[18px] py-4 min-w-0">
                <p className="text-sm font-bold text-omni-ink flex items-center gap-2"><History className="w-4 h-4 text-omni-muted" /> Última publicação</p>
                {versaoUnica ? (
                  <>
                    {versaoUnica.versao.link && (
                      <a href={versaoUnica.versao.link} target="_blank" rel="noreferrer" className="float-right -mt-6 inline-flex items-center gap-1 text-[12.5px] font-semibold text-omni-bordo hover:underline">
                        Ver no Tag Manager <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                    <Linha2 rotulo={`Versão ${versaoUnica.versao.id || '—'}`} valor={versaoUnica.versao.publicadaEm ? new Date(versaoUnica.versao.publicadaEm).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—'} />
                    <Linha2 rotulo="Nome da versão" valor={versaoUnica.versao.nome || 'sem nome'} />
                  </>
                ) : lidas.map((l) => (
                  <Linha2 key={chaveConteiner(l.conteiner)} rotulo={`${l.conteiner.nome} · versão ${l.dados!.versao.id || '—'}`}
                    valor={l.dados!.versao.publicadaEm ? new Date(l.dados!.versao.publicadaEm).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) : '—'} />
                ))}
                <Linha2 rotulo={`Alteradas nos últimos ${DIAS_RECENTES} dias`} valor={`${fmt(recentes.length)} tags`} />
                {desatualizados.length > 0 ? (
                  <div className="flex justify-between items-center gap-3 text-[13px] py-[7px]">
                    <span className="text-[#B45309] font-semibold shrink-0">Mapa não atualizado depois da mudança</span>
                    <button type="button" onClick={() => onOpenMap(desatualizados[0].onde!.mapa, desatualizados[0].onde!.telaIndice)}
                      className="text-omni-bordo hover:underline inline-flex items-center gap-1 text-right cursor-pointer min-w-0">
                      <span className="truncate">{desatualizados[0].onde!.mapa.titulo}</span>{desatualizados.length > 1 ? <span className="shrink-0"> e mais {desatualizados.length - 1}</span> : null} <ArrowUpRight className="w-[13px] h-[13px] shrink-0" />
                    </button>
                  </div>
                ) : <Linha2 rotulo="Mapas atrás da implementação" valor="nenhum" ultima />}
              </div>
              <div className="bg-white border border-[#E6E9EE] rounded-xl px-[18px] py-4">
                <p className="text-sm font-bold text-omni-ink flex items-center gap-2"><GitCompareArrows className="w-4 h-4 text-omni-muted" /> Mapa × implementação</p>
                <Linha2 rotulo="Eventos do mapa com tag" valor={`${fmt(cruzamento.comTag)} de ${fmt(cruzamento.totalMapa)}`} />
                <Linha2 rotulo="Eventos do mapa sem tag" valor={fmt(cruzamento.semTag)} alerta={cruzamento.semTag > 0} />
                <Linha2 rotulo="Tags de Custom Event sem mapa" valor={fmt(semMapa.length)} alerta={semMapa.length > 0} />
                <Linha2 rotulo="Tags com nome de evento dinâmico" valor={fmt(cruzamento.dinamicas)} ultima />
              </div>
            </div>
          )}

          <div className="bg-white border border-[#E6E9EE] rounded-xl mt-[18px] overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 px-[18px] py-3.5 border-b border-[#EEF0F3]">
              <div className="flex items-center gap-4 min-w-0">
                <p className="text-[15px] font-bold text-omni-ink shrink-0">Tags</p>
                <BuscaLista valor={busca} onChange={setBusca} placeholder="Buscar tag, evento ou mapa" />
              </div>
              <Abas<Aba> valor={aba} onChange={setAba} opcoes={[
                { id: 'custom', rotulo: `Custom Event · ${fmt(custom.length)}` },
                { id: 'padrao', rotulo: `Gatilho padrão · ${fmt(padrao.length)}` },
                { id: 'semMapa', rotulo: `Sem mapa · ${fmt(semMapa.length)}` },
                { id: 'pausadas', rotulo: `Pausadas · ${fmt(pausadas.length)}` },
                { id: 'recentes', rotulo: `Alteradas em ${DIAS_RECENTES} dias` },
                { id: 'todas', rotulo: 'Todas' },
              ]} />
            </div>
            {buscaGlobal.trim() && <p className="px-[18px] pt-2.5 text-xs text-omni-muted">Filtrando pela busca do topo: “{buscaGlobal.trim()}”</p>}
            <table className="w-full table-fixed text-[13px] border-collapse">
              <colgroup>
                <col style={{ width: varios ? '28%' : '32%' }} />
                {varios && <col style={{ width: '13%' }} />}
                <col style={{ width: varios ? '17%' : '20%' }} />
                <col style={{ width: '9%' }} />
                <col style={{ width: varios ? '19%' : '23%' }} />
                <col style={{ width: varios ? '14%' : '16%' }} />
              </colgroup>
              <thead>
                <tr className="bg-[#FAFBFC] border-b border-[#EEF0F3] text-[11.5px] font-semibold text-[#8A919C]">
                  {titulo('tag', 'Tag', { className: 'text-left px-[18px] py-2.5' })}
                  {varios && titulo('conteiner', 'Contêiner', { className: 'text-left px-3 py-2.5' })}
                  {titulo('datalayer', 'Evento do dataLayer', { className: 'text-left px-3 py-2.5' })}
                  {titulo('alterada', 'Alterada', { className: 'text-left px-3 py-2.5' })}
                  {titulo('mapa', 'Mapa (de-para)', { className: 'text-left px-3 py-2.5' })}
                  {titulo('situacao', 'Situação', { className: 'text-left px-3 py-2.5' })}
                </tr>
              </thead>
              <tbody>
                {carregando && !leituras && [0, 1, 2, 3, 4].map((i) => (
                  <tr key={i} className="border-b border-[#F1F3F6]"><td colSpan={colunas} className="px-[18px] py-3"><Skeleton className="h-4 w-full" /></td></tr>
                ))}
                {ordem.ordenada.map((l) => {
                  const id = `${chaveConteiner(l.conteiner)}:${l.tag.id}`;
                  const expandida = aberta === id;
                  return (
                  <React.Fragment key={id}>
                  <tr className={`border-b border-[#F1F3F6] cursor-pointer hover:bg-[#FBFBFC] ${expandida ? 'bg-[#FBFBFC]' : ''}`}
                    onClick={() => setAberta(expandida ? null : id)} aria-expanded={expandida}>
                    <td className="px-[18px] py-[11px]">
                      <div className="flex items-start gap-1.5 min-w-0">
                        {expandida ? <ChevronDown className="w-3.5 h-3.5 mt-0.5 text-omni-muted shrink-0" /> : <ChevronRight className="w-3.5 h-3.5 mt-0.5 text-omni-muted shrink-0" />}
                        <div className="min-w-0">
                          <span className="block truncate text-omni-ink" title={l.tag.nome}>{l.tag.nome}</span>
                          <span className="block truncate text-[11.5px] text-omni-muted font-mono" title={l.tag.nomeEvento}>
                            {l.tag.ga4Evento ? `evento: ${l.tag.nomeEvento || '—'}` : tipoTag(l.tag)}
                          </span>
                        </div>
                      </div>
                    </td>
                    {varios && <td className="px-3 py-[11px]"><span className="inline-block max-w-full truncate align-middle text-[11.5px] font-semibold px-2 py-[3px] rounded-md bg-[#F1F3F6] text-omni-ink-secondary" title={`${l.conteiner.nome} · ${l.conteiner.publicId}`}>{l.conteiner.nome}</span></td>}
                    <td className="px-3 py-[11px] font-mono text-[12px] text-omni-ink-secondary truncate" title={l.eventosDataLayer.join(', ') || l.tag.acionadores.join(', ')}>
                      {l.eventosDataLayer.length ? l.eventosDataLayer.join(', ') : <span className="font-ui text-[12px] text-[#A0A6B0]">{l.tag.acionadores.length ? l.tag.acionadores.join(', ') : '—'}</span>}
                    </td>
                    <td className="px-3 py-[11px] text-omni-ink-secondary tabular-nums">{dataCurta(l.tag.alteradaEm)}</td>
                    <td className="px-3 py-[11px] min-w-0" onClick={(e) => e.stopPropagation()}><div className="min-w-0 overflow-hidden"><MapasDoEvento lista={l.mapas} onOpenMap={onOpenMap} /></div></td>
                    <td className="px-3 py-[11px]"><Situacao tipo={l.situacao.tipo}>{l.situacao.texto}</Situacao></td>
                  </tr>
                  {expandida && (
                    <tr className="border-b border-[#F1F3F6] bg-[#FBFBFC]">
                      <td colSpan={colunas} className="px-[18px] pb-4 pt-1">
                        <DetalheTag tag={l.tag} />
                      </td>
                    </tr>
                  )}
                  </React.Fragment>
                  );
                })}
                {leituras && visiveis.length === 0 && (
                  <tr><td colSpan={colunas} className="px-[18px] py-8 text-center text-sm text-omni-muted">
                    {termos.length ? 'Nada encontrado para essa busca.' : aba === 'semMapa' ? 'Toda tag de Custom Event tem mapa.' : aba === 'pausadas' ? 'Nenhuma tag pausada.' : aba === 'recentes' ? `Nenhuma tag alterada nos últimos ${DIAS_RECENTES} dias.` : 'Nenhuma tag nesta aba.'}
                  </td></tr>
                )}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-omni-muted mt-3">
            Lê a versão publicada de cada contêiner. O mapa é ligado à tag pelo evento do dataLayer que dispara o acionador ou pelo nome do evento GA4 no código de disparo.
          </p>
        </>
      )}
    </div>
  );
};

/** Detalhe da tag: o que dá para ver sem sair do OMNI, e o link para o Tag Manager. */
const DetalheTag: React.FC<{ tag: GtmTag }> = ({ tag }) => (
  <div className="ml-5 grid grid-cols-1 lg:grid-cols-[1fr_1fr] gap-4 text-[12.5px]">
    <div className="space-y-2">
      {tag.ga4Evento && (
        <Campo rotulo="Nome do evento"><span className="font-mono">{tag.nomeEvento || '—'}</span></Campo>
      )}
      {tag.medicao && <Campo rotulo="ID de medição"><span className="font-mono">{tag.medicao}</span></Campo>}
      <Campo rotulo="Acionadores">
        {tag.acionadoresDetalhe?.length
          ? tag.acionadoresDetalhe.map((a) => <span key={a.nome} className="block">{a.nome}{a.tipo ? <span className="text-omni-muted"> · {a.tipo}</span> : null}</span>)
          : <span className="text-[#B45309] font-semibold">Nenhum: a tag nunca dispara</span>}
      </Campo>
      {tag.bloqueios && tag.bloqueios.length > 0 && <Campo rotulo="Exceções">{tag.bloqueios.join(', ')}</Campo>}
      <Campo rotulo="Situação no contêiner">{tag.pausada ? 'Pausada' : 'Ativa'}{tag.alteradaEm ? ` · alterada em ${new Date(tag.alteradaEm).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}` : ''}</Campo>
      {tag.observacao && <Campo rotulo="Observação">{tag.observacao}</Campo>}
      {tag.link ? (
        <a href={tag.link} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}
          className="inline-flex items-center gap-1.5 mt-1 font-semibold text-omni-bordo hover:underline">
          Abrir no Tag Manager <ExternalLink className="w-3.5 h-3.5" />
        </a>
      ) : null}
    </div>
    <div>
      <p className="text-[11.5px] font-semibold text-omni-muted mb-1.5">Parâmetros do evento</p>
      {tag.parametros && tag.parametros.length > 0 ? (
        <div className="rounded-lg border border-omni-line bg-white overflow-hidden">
          {tag.parametros.map((p) => (
            <div key={p.nome} className="grid grid-cols-[180px_1fr] gap-3 px-3 py-1.5 border-b border-omni-line-subtle last:border-0 font-mono text-[12px]">
              <span className="text-omni-ink truncate" title={p.nome}>{p.nome}</span>
              <span className="text-omni-ink-secondary break-all">{p.valor || '—'}</span>
            </div>
          ))}
        </div>
      ) : <p className="text-omni-muted">{tag.ga4Evento ? 'A tag não envia parâmetros próprios.' : 'Não é uma tag de evento GA4.'}</p>}
    </div>
  </div>
);

const Campo: React.FC<{ rotulo: string; children: React.ReactNode }> = ({ rotulo, children }) => (
  <div className="grid grid-cols-[140px_1fr] gap-3">
    <span className="text-omni-muted">{rotulo}</span>
    <span className="text-omni-ink">{children}</span>
  </div>
);

const Linha2: React.FC<{ rotulo: string; valor: string; alerta?: boolean; ultima?: boolean }> = ({ rotulo, valor, alerta, ultima }) => (
  <div className={`flex justify-between gap-3 text-[13px] py-[7px] text-omni-ink ${ultima ? '' : 'border-b border-dashed border-[#EEF0F3]'}`}>
    <span>{rotulo}</span>
    <span className={alerta ? 'text-[#B45309] font-semibold tabular-nums' : 'text-omni-muted tabular-nums'}>{valor}</span>
  </div>
);
