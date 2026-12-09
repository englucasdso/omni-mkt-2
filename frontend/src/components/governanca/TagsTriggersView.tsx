import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, ChevronDown, ChevronRight, ExternalLink, GitCompareArrows, History, Link2Off, Pause, Tags, TriangleAlert } from 'lucide-react';
import type { Artifact } from '../../types';
import { fetchGtmTags, GovernancaErro, type GtmConteiner, type GtmTag, type GtmTags } from '../../services/governanca';
import { chaveEvento, indiceDeEventos, mapasPeloAcionador, type OndeNoMapa } from '../../domain/governanca/cruzamento';
import { Abas, AvisoFonte, BuscaLista, CabecalhoGovernanca, dataCurta, dicaPorEtapa, fmt, Fonte, Indicador, Legenda, MapasDoEvento, paraBusca, Situacao, type TipoSituacao } from './GovernancaUi';
import { noServidor, podeComo } from '../../auth/AuthGate';
import { Skeleton } from '../Skeleton';

type Aba = 'todas' | 'alerta' | 'recentes';

interface Linha {
  tag: GtmTag;
  onde: OndeNoMapa | null;
  mapas: OndeNoMapa[];
  situacao: { tipo: TipoSituacao; texto: string };
  alerta: boolean;
}

/** Admin do OMNI: força leitura nova no Google e faz o de-para manual. */
const ehAdmin = () => podeComo('admin');
const DIAS_RECENTES = 30;

/** Nome legível do tipo de tag do Tag Manager. */
function tipoTag(t: GtmTag): string {
  if (t.ga4Evento) return 'Evento GA4';
  if (t.tipo === 'googtag' || t.tipo === 'gaawc') return 'Google tag';
  if (t.tipo === 'html') return 'HTML personalizado';
  if (/^(flc|fls|awct|sp|gclidw)$/.test(t.tipo)) return 'Mídia';
  return t.tipo || '—';
}

/**
 * Tags e acionadores: o que está implementado no contêiner (versão publicada),
 * cruzado com os mapas: tag sem mapa, tag parada e mudança recente.
 */
export const TagsTriggersView: React.FC<{
  artifacts: Artifact[];
  conteiner: GtmConteiner | null;
  onOpenMap: (mapa: Artifact, telaIndice?: number) => void;
  /** Falha ao listar as fontes (proxy, login...): mostrada no lugar da tela */
  erroFonte?: GovernancaErro | null;
}> = ({ artifacts, conteiner, onOpenMap, erroFonte }) => {
  const [dados, setDados] = useState<GtmTags | null>(null);
  const [erro, setErro] = useState<GovernancaErro | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [aba, setAba] = useState<Aba>('todas');
  const [busca, setBusca] = useState('');
  const [aberta, setAberta] = useState<string | null>(null);

  const ler = useCallback((atualizar?: boolean) => {
    if (!conteiner) return;
    setCarregando(true);
    setErro(null);
    fetchGtmTags(conteiner.contaId, conteiner.id, atualizar)
      .then(setDados)
      .catch((e) => { setDados(null); setErro(e instanceof GovernancaErro ? e : new GovernancaErro(String(e?.message || e), null)); })
      .finally(() => setCarregando(false));
  }, [conteiner]);

  useEffect(() => { setDados(null); ler(); }, [ler]);

  const indice = useMemo(() => indiceDeEventos(artifacts), [artifacts]);

  const linhas: Linha[] = useMemo(() => {
    if (!dados) return [];
    return dados.tags.map((tag) => {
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
      else if (tag.eventoDinamico && !onde) situacao = { tipo: 'neutro', texto: 'Nome de evento dinâmico' };
      else if (!onde) situacao = { tipo: 'alerta', texto: 'Sem mapa (órfã)' };
      else situacao = { tipo: 'ok', texto: 'Documentada' };
      return { tag, onde, mapas, situacao, alerta: situacao.tipo === 'alerta' };
    });
  }, [dados, indice]);

  const ativas = linhas.filter((l) => !l.tag.pausada).length;
  const orfas = linhas.filter((l) => l.situacao.texto === 'Sem mapa (órfã)').length;
  const semAcionador = linhas.filter((l) => l.tag.acionadores.length === 0).length;
  const pausadas = linhas.filter((l) => l.tag.pausada);
  const pausadasComMapa = pausadas.filter((l) => l.mapas.length > 0).length;

  // Mapa × implementação: eventos documentados nos mapas versus tags de evento GA4
  // (o evento do mapa tem tag quando é o nome do evento da tag ou o evento do dataLayer que a aciona)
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
    return {
      totalMapa: doMapa.size,
      comTag,
      semTag: doMapa.size - comTag,
      tagsSemMapa: orfas,
      dinamicas: linhas.filter((l) => l.tag.eventoDinamico).length,
    };
  }, [indice, linhas, orfas]);

  // Mudança recente sem o mapa acompanhar: tag alterada depois da última atualização do mapa
  const desatualizados = useMemo(() => linhas.filter((l) => l.onde && l.tag.alteradaEm && l.onde.mapa.ultima_atualizacao
    && new Date(l.tag.alteradaEm) > new Date(l.onde.mapa.ultima_atualizacao)), [linhas]);

  const limiteRecente = Date.now() - DIAS_RECENTES * 86_400_000;
  const termo = paraBusca(busca.trim());
  const visiveis = linhas
    .filter((l) => (aba === 'alerta' ? l.alerta : aba === 'recentes' ? Boolean(l.tag.alteradaEm && new Date(l.tag.alteradaEm).getTime() >= limiteRecente) : true))
    .filter((l) => !termo || paraBusca([l.tag.nome, l.tag.nomeEvento, l.situacao.texto, ...l.tag.acionadores, ...l.mapas.map((m) => m.mapa.titulo)].join(' ')).includes(termo))
    .sort((a, b) => Number(b.alerta) - Number(a.alerta) || (b.tag.alteradaEm || '').localeCompare(a.tag.alteradaEm || ''));

  return (
    <div className="pb-20">
      <CabecalhoGovernanca
        grupo="Implementação e mudanças"
        titulo="Tags e acionadores"
        texto="O que está implementado no contêiner, cruzado com os mapas: tag sem mapa, tag parada e mudança recente."
        ajuda={<>
          <p>A lista traz as tags da versão publicada do contêiner (a que está no ar). Só as tags de evento GA4 são cruzadas com os mapas, pelo nome do evento.</p>
          <Legenda tipo="ok" rotulo="Documentada">Tag de evento GA4 com acionador ligada a um mapa: pelo evento do dataLayer que dispara o acionador (o mesmo do código do mapa) ou pelo nome do evento.</Legenda>
          <Legenda tipo="alerta" rotulo="Sem mapa (órfã)">Tag de evento GA4 publicada, mas nenhum mapa do OMNI tem esse nome de evento. Implementação sem documentação.</Legenda>
          <Legenda tipo="alerta" rotulo="Sem acionador">A tag não tem acionador: está publicada, mas nunca dispara.</Legenda>
          <Legenda tipo="neutro" rotulo="Pausada">A tag foi pausada no Tag Manager e não dispara.</Legenda>
          <Legenda tipo="neutro" rotulo="Nome de evento dinâmico">O nome do evento vem de uma variável ({'{{...}}'}) e o acionador não aponta um evento do dataLayer que esteja nos mapas.</Legenda>
          <Legenda tipo="neutro" rotulo="Fora do escopo de mapas">Tag que não é de evento GA4 (mídia, Google tag, HTML). Não é documentada nos mapas.</Legenda>
          <p>Quando o mesmo nome de evento está em vários mapas, aparece o mais provável (GA4 e atualizado mais recentemente) e um “+N” com os outros.</p>
        </>}
      >
        {conteiner && (
          <Fonte cor="#2E7DD7" nome="Tag Manager" detalhe={`contêiner ${conteiner.publicId || conteiner.nome}${dados?.versao.id ? ` · versão publicada ${dados.versao.id}` : ''}`}
            guardadoEm={dados?.guardadoEm} aviso={dados?.aviso} podeAtualizar={ehAdmin()} atualizando={carregando} onAtualizar={() => ler(true)} />
        )}
      </CabecalhoGovernanca>

      {!conteiner && erroFonte && (
        <AvisoFonte titulo="Não foi possível ler o Tag Manager agora" mensagem={erroFonte.message} dica={dicaPorEtapa(erroFonte.etapa, noServidor())} />
      )}
      {!conteiner && !erroFonte && (
        <AvisoFonte titulo="Escolha um contêiner do Tag Manager" mensagem="Use o seletor no canto superior direito para escolher qual contêiner analisar." />
      )}

      {conteiner && erro && (
        <AvisoFonte titulo="Não foi possível ler o Tag Manager agora" mensagem={erro.message} dica={dicaPorEtapa(erro.etapa, noServidor())} />
      )}

      {conteiner && !erro && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 mt-[22px]">
            {carregando && !dados ? [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[108px] rounded-xl" />) : (
              <>
                <Indicador icone={Tags} rotulo="Tags ativas" valor={fmt(ativas)} detalhe="na versão publicada" onClick={() => setAba('todas')} />
                <Indicador icone={Link2Off} rotulo="Órfãs" valor={fmt(orfas)} detalhe="evento GA4 sem mapa" alerta={orfas > 0} onClick={() => setAba('alerta')} />
                <Indicador icone={TriangleAlert} rotulo="Sem acionador" valor={fmt(semAcionador)} detalhe="nunca disparam" alerta={semAcionador > 0} onClick={() => setAba('alerta')} />
                <Indicador icone={Pause} rotulo="Pausadas" valor={fmt(pausadas.length)} detalhe={`mapa diz que deveriam rodar: ${fmt(pausadasComMapa)}`} />
              </>
            )}
          </div>

          {dados && (
            <div className="grid grid-cols-1 lg:grid-cols-[1.1fr_1fr] gap-3.5 mt-[18px]">
              <div className="bg-white border border-[#E6E9EE] rounded-xl px-[18px] py-4">
                <p className="text-sm font-bold text-omni-ink flex items-center gap-2"><History className="w-4 h-4 text-omni-muted" /> Última publicação</p>
                {dados.versao.link && (
                  <a href={dados.versao.link} target="_blank" rel="noreferrer" className="float-right -mt-6 inline-flex items-center gap-1 text-[12.5px] font-semibold text-omni-bordo hover:underline">
                    Ver no Tag Manager <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
                <Linha2 rotulo={`Versão ${dados.versao.id || '—'}`} valor={dados.versao.publicadaEm ? new Date(dados.versao.publicadaEm).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—'} />
                <Linha2 rotulo="Nome da versão" valor={dados.versao.nome || 'sem nome'} />
                <Linha2 rotulo={`Alteradas nos últimos ${DIAS_RECENTES} dias`} valor={`${fmt(linhas.filter((l) => l.tag.alteradaEm && new Date(l.tag.alteradaEm).getTime() >= limiteRecente).length)} tags`} />
                {desatualizados.length > 0 ? (
                  <div className="flex justify-between items-center gap-3 text-[13px] py-[7px]">
                    <span className="text-[#B45309] font-semibold">Mapa não atualizado depois da mudança</span>
                    <button type="button" onClick={() => onOpenMap(desatualizados[0].onde!.mapa, desatualizados[0].onde!.telaIndice)}
                      className="text-omni-bordo hover:underline inline-flex items-center gap-1 text-right cursor-pointer">
                      {desatualizados[0].onde!.mapa.titulo}{desatualizados.length > 1 ? ` e mais ${desatualizados.length - 1}` : ''} <ArrowUpRight className="w-[13px] h-[13px]" />
                    </button>
                  </div>
                ) : <Linha2 rotulo="Mapas atrás da implementação" valor="nenhum" ultima />}
              </div>
              <div className="bg-white border border-[#E6E9EE] rounded-xl px-[18px] py-4">
                <p className="text-sm font-bold text-omni-ink flex items-center gap-2"><GitCompareArrows className="w-4 h-4 text-omni-muted" /> Mapa × implementação</p>
                <Linha2 rotulo="Eventos do mapa com tag" valor={`${fmt(cruzamento.comTag)} de ${fmt(cruzamento.totalMapa)}`} />
                <Linha2 rotulo="Eventos do mapa sem tag" valor={fmt(cruzamento.semTag)} alerta={cruzamento.semTag > 0} />
                <Linha2 rotulo="Tags de evento sem mapa" valor={fmt(cruzamento.tagsSemMapa)} alerta={cruzamento.tagsSemMapa > 0} />
                <Linha2 rotulo="Tags com nome de evento dinâmico" valor={fmt(cruzamento.dinamicas)} ultima />
              </div>
            </div>
          )}

          <div className="bg-white border border-[#E6E9EE] rounded-xl mt-[18px]">
            <div className="flex items-center justify-between px-[18px] py-3.5 border-b border-[#EEF0F3]">
              <div className="flex items-center gap-4 min-w-0">
                <p className="text-[15px] font-bold text-omni-ink shrink-0">Tags</p>
                <BuscaLista valor={busca} onChange={setBusca} placeholder="Buscar tag, evento ou mapa" />
              </div>
              <Abas<Aba> valor={aba} onChange={setAba} opcoes={[{ id: 'todas', rotulo: 'Todas' }, { id: 'alerta', rotulo: 'Com alerta' }, { id: 'recentes', rotulo: `Alteradas em ${DIAS_RECENTES} dias` }]} />
            </div>
            <table className="w-full text-[13px] border-collapse">
              <thead>
                <tr className="bg-[#FAFBFC] border-b border-[#EEF0F3] text-[11.5px] font-semibold text-[#8A919C]">
                  <th className="text-left px-[18px] py-2.5">Tag</th>
                  <th className="text-left px-[18px] py-2.5">Tipo</th>
                  <th className="text-left px-[18px] py-2.5">Acionador</th>
                  <th className="text-left px-[18px] py-2.5">Alterada em</th>
                  <th className="text-left px-[18px] py-2.5">Mapa</th>
                  <th className="text-left px-[18px] py-2.5">Situação</th>
                </tr>
              </thead>
              <tbody>
                {carregando && !dados && [0, 1, 2, 3, 4].map((i) => (
                  <tr key={i} className="border-b border-[#F1F3F6]"><td colSpan={6} className="px-[18px] py-3"><Skeleton className="h-4 w-full" /></td></tr>
                ))}
                {visiveis.map((l) => {
                  const expandida = aberta === l.tag.id;
                  return (
                  <React.Fragment key={l.tag.id}>
                  <tr className={`border-b border-[#F1F3F6] cursor-pointer hover:bg-[#FBFBFC] ${expandida ? 'bg-[#FBFBFC]' : ''}`}
                    onClick={() => setAberta(expandida ? null : l.tag.id)} aria-expanded={expandida}>
                    <td className="px-[18px] py-[11px]">
                      <div className="flex items-start gap-1.5">
                        {expandida ? <ChevronDown className="w-3.5 h-3.5 mt-0.5 text-omni-muted shrink-0" /> : <ChevronRight className="w-3.5 h-3.5 mt-0.5 text-omni-muted shrink-0" />}
                        <div>
                          <span className="font-mono text-[12.5px] text-omni-ink">{l.tag.nome}</span>
                          {l.tag.ga4Evento && l.tag.nomeEvento && l.tag.nomeEvento !== l.tag.nome && (
                            <span className="block text-[11.5px] text-omni-muted font-mono">evento: {l.tag.nomeEvento}</span>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-[18px] py-[11px] text-omni-ink-secondary">{tipoTag(l.tag)}</td>
                    <td className="px-[18px] py-[11px] text-omni-ink-secondary">{l.tag.acionadores.length ? l.tag.acionadores.join(', ') : <span className="text-[#A0A6B0]">—</span>}</td>
                    <td className="px-[18px] py-[11px] text-omni-ink-secondary tabular-nums">{dataCurta(l.tag.alteradaEm)}</td>
                    <td className="px-[18px] py-[11px]" onClick={(e) => e.stopPropagation()}><MapasDoEvento lista={l.mapas} onOpenMap={onOpenMap} /></td>
                    <td className="px-[18px] py-[11px]"><Situacao tipo={l.situacao.tipo}>{l.situacao.texto}</Situacao></td>
                  </tr>
                  {expandida && (
                    <tr className="border-b border-[#F1F3F6] bg-[#FBFBFC]">
                      <td colSpan={6} className="px-[18px] pb-4 pt-1">
                        <DetalheTag tag={l.tag} />
                      </td>
                    </tr>
                  )}
                  </React.Fragment>
                  );
                })}
                {dados && visiveis.length === 0 && (
                  <tr><td colSpan={6} className="px-[18px] py-8 text-center text-sm text-omni-muted">
                    {termo ? `Nada encontrado para “${busca.trim()}”.` : aba === 'alerta' ? 'Nenhum alerta: toda tag de evento tem acionador e mapa.' : aba === 'recentes' ? `Nenhuma tag alterada nos últimos ${DIAS_RECENTES} dias.` : 'Nenhuma tag na versão publicada.'}
                  </td></tr>
                )}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-omni-muted mt-3">
            Lê a versão publicada do contêiner. O mapa é ligado à tag pelo evento do dataLayer que dispara o acionador ou pelo nome do evento GA4 no código de disparo.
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
