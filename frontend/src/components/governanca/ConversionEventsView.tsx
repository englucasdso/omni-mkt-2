import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, CircleAlert, ExternalLink, Info, Link2, Star, TriangleAlert, X } from 'lucide-react';
import type { Artifact } from '../../types';
import { chaveConteiner, fetchDepara, fetchGa4Eventos, fetchGa4Regras, fetchTagsDosConteineres, GovernancaErro, type GtmConteiner, salvarDepara, type Ga4Eventos, type Ga4Evento, type Ga4Propriedade, type Ga4Regra, type GtmTag, type VinculoManual } from '../../services/governanca';
import { chaveEvento, descreverCondicao, indiceDeEventos, pareceConversao, ROTULO_VIA, telasComValores, vincularEventoGa4, type OndeNoMapa } from '../../domain/governanca/cruzamento';
import { getStatusStyle } from '../../utils/statusUtils';
import { Abas, AvisoFonte, BuscaLista, CabecalhoGovernanca, dicaPorEtapa, fmt, Fonte, Indicador, Legenda, MapasDoEvento, paraBusca, Situacao, Tendencia, type TipoSituacao } from './GovernancaUi';
import { noServidor, podeComo } from '../../auth/AuthGate';
import { Skeleton } from '../Skeleton';
import { tituloDe, useOrdenacao } from '../TabelaOrdenavel';

type Aba = 'todos' | 'alerta' | 'candidatos';

interface Linha {
  evento: Ga4Evento;
  onde: OndeNoMapa | null;
  mapas: OndeNoMapa[];
  situacao: { tipo: TipoSituacao; texto: string };
  alerta: boolean;
  candidato: boolean;
}

/** Admin do OMNI: força leitura nova no Google e faz o de-para manual. */
const ehAdmin = () => podeComo('admin');

/**
 * Eventos de conversão: os eventos que contam como resultado de negócio,
 * cruzados com os mapas. No GA4 eles aparecem como "eventos principais".
 */
export const ConversionEventsView: React.FC<{
  artifacts: Artifact[];
  propriedade: Ga4Propriedade | null;
  onOpenMap: (mapa: Artifact, telaIndice?: number) => void;
  /** Falha ao listar as fontes (proxy, login...): mostrada no lugar da tela */
  erroFonte?: GovernancaErro | null;
  /** Contêiner do Tag Manager escolhido (para ligar evento → mapa pelo acionador) */
  conteineres?: GtmConteiner[];
  /** Busca do topo, que vale para todas as telas de Governança */
  buscaGlobal?: string;
}> = ({ artifacts, propriedade, onOpenMap, erroFonte, conteineres, buscaGlobal = '' }) => {
  const [dados, setDados] = useState<Ga4Eventos | null>(null);
  const [erro, setErro] = useState<GovernancaErro | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [aba, setAba] = useState<Aba>('todos');
  const [busca, setBusca] = useState('');
  const [aberto, setAberto] = useState<string | null>(null);
  // Fontes do de-para: regras de "Criar evento", tags do GTM e vínculos feitos à mão
  const [regras, setRegras] = useState<Ga4Regra[]>([]);
  const [regrasErro, setRegrasErro] = useState('');
  const [tagsGtm, setTagsGtm] = useState<GtmTag[]>([]);
  const [manual, setManual] = useState<Record<string, VinculoManual[]>>({});

  const ler = useCallback((atualizar?: boolean) => {
    if (!propriedade) return;
    setCarregando(true);
    setErro(null);
    fetchGa4Eventos(propriedade.id, atualizar)
      .then(setDados)
      .catch((e) => { setDados(null); setErro(e instanceof GovernancaErro ? e : new GovernancaErro(String(e?.message || e), null)); })
      .finally(() => setCarregando(false));
  }, [propriedade]);

  useEffect(() => { setDados(null); ler(); }, [ler]);

  useEffect(() => {
    if (!propriedade) return;
    setRegras([]); setRegrasErro(''); setManual({});
    fetchGa4Regras(propriedade.id).then((r) => setRegras(r.regras)).catch((e) => setRegrasErro(String(e?.message || e)));
    fetchDepara(propriedade.id).then((r) => setManual(r.vinculos || {})).catch(() => setManual({}));
  }, [propriedade]);

  useEffect(() => {
    setTagsGtm([]);
    if (!conteineres?.length) return;
    let vivo = true;
    fetchTagsDosConteineres(conteineres).then((t) => { if (vivo) setTagsGtm(t); });
    return () => { vivo = false; };
  }, [(conteineres || []).map(chaveConteiner).join(',')]);

  const indice = useMemo(() => indiceDeEventos(artifacts), [artifacts]);
  const telas = useMemo(() => telasComValores(artifacts), [artifacts]);
  const ctx = useMemo(() => ({ artifacts, indice, telas, regras, tags: tagsGtm, manual }), [artifacts, indice, telas, regras, tagsGtm, manual]);

  const alterarVinculo = async (evento: string, mapa: Artifact, tela: number | null, ligar: boolean) => {
    if (!propriedade) return;
    const r = await salvarDepara(propriedade.id, evento, String(mapa.id), tela, ligar);
    setManual(r.vinculos || {});
  };

  const linhas: Linha[] = useMemo(() => {
    if (!dados) return [];
    const out: Linha[] = [];
    for (const evento of dados.eventos) {
      const mapas = vincularEventoGa4(evento.nome, ctx);
      const onde = mapas[0] || null;
      if (evento.conversao) {
        const semDisparo = evento.total === 0;
        const situacao = semDisparo
          ? { tipo: 'alerta' as const, texto: `Sem disparo em ${dados.dias} dias` }
          : !onde ? { tipo: 'alerta' as const, texto: 'Sem mapa' } : { tipo: 'ok' as const, texto: 'Documentado' };
        out.push({ evento, onde, mapas, situacao, alerta: semDisparo || !onde, candidato: false });
      } else if (evento.total > 0 && pareceConversao(evento.nome)) {
        out.push({ evento, onde, mapas, situacao: { tipo: 'candidato', texto: 'Candidato a conversão' }, alerta: false, candidato: true });
      }
    }
    return out;
  }, [dados, ctx]);

  const conversoes = linhas.filter((l) => !l.candidato);
  const semDisparo = conversoes.filter((l) => l.evento.total === 0).length;
  const semMapa = conversoes.filter((l) => !l.onde).length;
  const candidatos = linhas.filter((l) => l.candidato).length;
  const termos = [paraBusca(buscaGlobal.trim()), paraBusca(busca.trim())].filter(Boolean);
  const termo = termos.join(' ');
  const visiveis = linhas
    .filter((l) => (aba === 'alerta' ? l.alerta : aba === 'candidatos' ? l.candidato : true))
    .filter((l) => { const txt = paraBusca([l.evento.nome, l.situacao.texto, ...l.mapas.map((m) => m.mapa.titulo)].join(' ')); return termos.every((t) => txt.includes(t)); });

  // Ordenar clicando no título da coluna
  const ordem = useOrdenacao(visiveis, {
    evento: (l) => l.evento.nome, disparos: (l) => l.evento.total, mapa: (l) => l.onde?.mapa.titulo, status: (l) => l.onde?.status, situacao: (l) => l.situacao.texto,
  });
  const titulo = tituloDe(ordem);

  return (
    <div className="pb-20">
      <CabecalhoGovernanca
        grupo="Conversões e coleta"
        titulo="Eventos de conversão"
        texto="Os eventos que contam como resultado de negócio, cruzados com os mapas. No GA4 eles aparecem como “eventos principais”."
        ajuda={<>
          <p>A lista traz os eventos marcados como conversão na propriedade (com a estrela) e, embaixo, os candidatos. O número é a soma de disparos dos últimos 30 dias, e a linha mostra o desenho dia a dia.</p>
          <Legenda tipo="ok" rotulo="Documentado">A conversão disparou nos últimos 30 dias e o nome do evento foi encontrado no código de disparo de um mapa.</Legenda>
          <Legenda tipo="alerta" rotulo="Sem mapa">A conversão dispara, mas nenhum mapa do OMNI tem esse nome de evento. Falta documentar, ou o mapa usa outro nome.</Legenda>
          <Legenda tipo="alerta" rotulo="Sem disparo em 30 dias">Está marcada como conversão, mas não teve nenhum disparo no período. Pode estar quebrada ou desativada.</Legenda>
          <Legenda tipo="candidato" rotulo="Candidato a conversão">Não está marcado como conversão, mas tem volume e nome de resultado (sucesso, conclusão, contratação...). Vale avaliar se deveria ser.</Legenda>
          <p>O mapa é ligado ao evento por quatro caminhos, nesta ordem de confiança: <b>de-para manual</b> (feito no OMNI), <b>regra do GA4</b> (a regex de “Criar evento” bate com o caminho da página de uma tela do mapa), <b>Tag Manager</b> (a tag que envia o evento é acionada pelo evento do dataLayer que está no mapa) e <b>mesmo nome</b>. Clique na linha para ver de onde o evento vem e ligar um mapa à mão.</p>
          <p>“Status no mapa” é o status da tela onde o evento aparece no mapa (validado, em correção, novo).</p>
        </>}
      >
        {propriedade && (
          <Fonte cor="#E8710A" nome="GA4" detalhe={`${propriedade.nome} · últimos ${dados?.dias || 30} dias`}
            guardadoEm={dados?.guardadoEm} aviso={dados?.aviso} podeAtualizar={ehAdmin()} atualizando={carregando} onAtualizar={() => ler(true)} />
        )}
      </CabecalhoGovernanca>

      {!propriedade && erroFonte && (
        <AvisoFonte titulo="Não foi possível ler o GA4 agora" mensagem={erroFonte.message} dica={dicaPorEtapa(erroFonte.etapa, noServidor())} />
      )}
      {!propriedade && !erroFonte && (
        <AvisoFonte titulo="Escolha uma propriedade do GA4" mensagem="Use o seletor no canto superior direito para escolher qual propriedade analisar." />
      )}

      {propriedade && erro && (
        <AvisoFonte titulo="Não foi possível ler o GA4 agora" mensagem={erro.message} dica={dicaPorEtapa(erro.etapa, noServidor())} />
      )}

      {propriedade && !erro && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 mt-[22px]">
            {carregando && !dados ? [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[108px] rounded-xl" />) : (
              <>
                <Indicador icone={Star} rotulo="Eventos de conversão" valor={fmt(conversoes.length)} detalhe="marcados na propriedade" onClick={() => setAba('todos')} />
                <Indicador icone={TriangleAlert} rotulo={`Sem disparo em ${dados?.dias || 30} dias`} valor={fmt(semDisparo)} detalhe="marcados, mas sem volume" alerta={semDisparo > 0} onClick={() => setAba('alerta')} />
                <Indicador icone={CircleAlert} rotulo="Sem mapa no OMNI" valor={fmt(semMapa)} detalhe="conversão sem documentação" alerta={semMapa > 0} onClick={() => setAba('alerta')} />
                <Indicador icone={Info} rotulo="Candidatos" valor={fmt(candidatos)} detalhe="volume e nome de conversão, não marcados" onClick={() => setAba('candidatos')} />
              </>
            )}
          </div>

          <div className="bg-white border border-[#E6E9EE] rounded-xl mt-[18px]">
            <div className="flex items-center justify-between px-[18px] py-3.5 border-b border-[#EEF0F3]">
              <div className="flex items-center gap-4 min-w-0">
                <p className="text-[15px] font-bold text-omni-ink shrink-0">Eventos</p>
                <BuscaLista valor={busca} onChange={setBusca} placeholder="Buscar evento ou mapa" />
              </div>
              <Abas<Aba> valor={aba} onChange={setAba} opcoes={[{ id: 'todos', rotulo: 'Todos' }, { id: 'alerta', rotulo: 'Com alerta' }, { id: 'candidatos', rotulo: 'Candidatos' }]} />
            </div>
            <table className="w-full table-fixed text-[13px] border-collapse">
              <colgroup><col className="w-[32%]" /><col className="w-[170px]" /><col /><col className="w-[130px]" /><col className="w-[170px]" /></colgroup>
              <thead>
                <tr className="bg-[#FAFBFC] border-b border-[#EEF0F3] text-[11.5px] font-semibold text-[#8A919C]">
                  {titulo('evento', 'Evento', { className: 'text-left px-[18px] py-2.5 pl-[36px]' })}
                  {titulo('disparos', `Disparos · ${dados?.dias || 30} dias`, { className: 'text-right px-[18px] py-2.5', direita: true })}
                  {titulo('mapa', 'Mapa', { className: 'text-left px-[18px] py-2.5' })}
                  {titulo('status', 'Status no mapa', { className: 'text-left px-[18px] py-2.5' })}
                  {titulo('situacao', 'Situação', { className: 'text-left px-[18px] py-2.5' })}
                </tr>
              </thead>
              <tbody>
                {carregando && !dados && [0, 1, 2, 3, 4].map((i) => (
                  <tr key={i} className="border-b border-[#F1F3F6]"><td colSpan={5} className="px-[18px] py-3"><Skeleton className="h-4 w-full" /></td></tr>
                ))}
                {ordem.ordenada.map((l) => {
                  const expandido = aberto === l.evento.nome;
                  return (
                  <React.Fragment key={l.evento.nome}>
                  <tr className={`border-b border-[#F1F3F6] cursor-pointer hover:bg-[#FBFBFC] ${expandido ? 'bg-[#FBFBFC]' : ''}`}
                    onClick={() => setAberto(expandido ? null : l.evento.nome)} aria-expanded={expandido}>
                    <td className="px-[18px] py-[11px]">
                      <span className="font-mono text-[12.5px] text-omni-ink flex items-center min-w-0">
                        {expandido ? <ChevronDown className="w-3.5 h-3.5 mr-1 text-omni-muted shrink-0" /> : <ChevronRight className="w-3.5 h-3.5 mr-1 text-omni-muted shrink-0" />}
                        {l.evento.conversao
                          ? <Star className="w-[15px] h-[15px] text-[#E0A100] mr-1.5 shrink-0" aria-label="Evento de conversão" />
                          : <span className="inline-block w-[21px]" />}
                        <span className="min-w-0 break-all">{l.evento.nome}</span>
                      </span>
                    </td>
                    <td className="px-[18px] py-[11px] text-right font-semibold tabular-nums whitespace-nowrap">
                      <Tendencia serie={l.evento.serie} alerta={l.situacao.tipo === 'alerta'} />{fmt(l.evento.total)}
                    </td>
                    <td className="px-[18px] py-[11px]" onClick={(e) => e.stopPropagation()}>
                      <MapasDoEvento lista={l.mapas} onOpenMap={onOpenMap} />
                    </td>
                    <td className="px-[18px] py-[11px] text-[11.5px] font-semibold text-omni-ink-secondary">
                      {l.onde?.status ? getStatusStyle(l.onde.status).label.toUpperCase() : <span className="text-[#A0A6B0]">—</span>}
                    </td>
                    <td className="px-[18px] py-[11px]"><Situacao tipo={l.situacao.tipo}>{l.situacao.texto}</Situacao></td>
                  </tr>
                  {expandido && (
                    <tr className="border-b border-[#F1F3F6] bg-[#FBFBFC]">
                      <td colSpan={5} className="px-[18px] pb-4 pt-1">
                        <DetalheConversao
                          linha={l}
                          propriedadeId={propriedade.id}
                          regras={regras.filter((r) => r.evento === l.evento.nome)}
                          regrasErro={regrasErro}
                          tags={tagsGtm.filter((t) => t.ga4Evento && chaveEvento(t.nomeEvento) === chaveEvento(l.evento.nome))}
                          temConteiner={Boolean(conteineres?.length)}
                          artifacts={artifacts}
                          onOpenMap={onOpenMap}
                          onAlterarVinculo={(mapa, tela, ligar) => alterarVinculo(l.evento.nome, mapa, tela, ligar)}
                        />
                      </td>
                    </tr>
                  )}
                  </React.Fragment>
                  );
                })}
                {dados && visiveis.length === 0 && (
                  <tr><td colSpan={5} className="px-[18px] py-8 text-center text-sm text-omni-muted">
                    {termo ? 'Nada encontrado para essa busca.' : aba === 'alerta' ? 'Nenhum alerta: toda conversão tem disparo e mapa.' : aba === 'candidatos' ? 'Nenhum evento com cara de conversão fora da lista.' : 'Nenhum evento de conversão marcado nesta propriedade.'}
                  </td></tr>
                )}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-omni-muted mt-3">
            Clique num evento para ver de onde ele vem e os mapas ligados. Candidatos são eventos com volume e nome de resultado (sucesso, conclusão, contratação...) que ainda não estão marcados como conversão.
          </p>
        </>
      )}
    </div>
  );
};

/** Detalhe da conversão: de onde ela nasce, os mapas ligados (e por qual caminho) e o de-para manual. */
const DetalheConversao: React.FC<{
  linha: Linha;
  propriedadeId: string;
  regras: Ga4Regra[];
  regrasErro: string;
  tags: GtmTag[];
  temConteiner: boolean;
  artifacts: Artifact[];
  onOpenMap: (mapa: Artifact, telaIndice?: number) => void;
  onAlterarVinculo: (mapa: Artifact, tela: number | null, ligar: boolean) => Promise<void>;
}> = ({ linha, propriedadeId, regras, regrasErro, tags, temConteiner, artifacts, onOpenMap, onAlterarVinculo }) => {
  const [procura, setProcura] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const termo = paraBusca(procura.trim());
  // Mapas agrupados pelo caminho que os ligou (cada regra, tag ou o nome), para não repetir a explicação
  const grupos = useMemo(() => {
    const m = new Map<string, { chave: string; via?: OndeNoMapa['via']; detalhe: string; itens: OndeNoMapa[] }>();
    for (const o of linha.mapas) {
      const chave = `${o.via || ''}|${o.detalhe || ''}`;
      if (!m.has(chave)) m.set(chave, { chave, via: o.via, detalhe: o.detalhe || '', itens: [] });
      m.get(chave)!.itens.push(o);
    }
    return [...m.values()];
  }, [linha.mapas]);
  const sugestoes = termo.length < 2 ? [] : artifacts
    .filter((a) => (a.screens || []).length > 0 && paraBusca(`${a.titulo} ${a.id}`).includes(termo))
    .slice(0, 8);
  const mudar = async (mapa: Artifact, tela: number | null, ligar: boolean) => {
    setSalvando(true); setErro('');
    try { await onAlterarVinculo(mapa, tela, ligar); setProcura(''); } catch (e: any) { setErro(e?.message || 'Não foi possível salvar.'); }
    finally { setSalvando(false); }
  };

  return (
    <div className="ml-5 grid grid-cols-1 lg:grid-cols-2 gap-5 text-[12.5px]" onClick={(e) => e.stopPropagation()}>
      <div className="space-y-3">
        <p className="text-[11.5px] font-semibold text-omni-muted">De onde o evento vem</p>
        {regras.map((r, i) => (
          <div key={i} className="rounded-lg border border-omni-line bg-white p-3 space-y-1">
            <p className="font-semibold text-omni-ink">Criado no GA4 (regra de “Criar evento”) · fluxo {r.fluxo}</p>
            {r.condicoes.map((c, j) => <p key={j} className="font-mono text-[12px] text-omni-ink-secondary break-all">{descreverCondicao(c)}</p>)}
            <p className="text-omni-muted">{r.copiaParametros ? 'Copia os parâmetros do evento de origem.' : 'Não copia os parâmetros do evento de origem.'}</p>
          </div>
        ))}
        {tags.map((t) => (
          <div key={t.id} className="rounded-lg border border-omni-line bg-white p-3 space-y-1">
            <p className="font-semibold text-omni-ink">Enviado pela tag {t.nome}</p>
            {(t.acionadoresDetalhe || []).map((a) => (
              <p key={a.nome} className="text-omni-ink-secondary">Acionador {a.nome}{a.eventoDataLayer ? <> · evento do dataLayer <span className="font-mono">{a.eventoDataLayer.valor}</span></> : a.tipo ? ` · ${a.tipo}` : ''}</p>
            ))}
            {t.link && <a href={t.link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-omni-bordo hover:underline">Abrir no Tag Manager <ExternalLink className="w-3.5 h-3.5" /></a>}
          </div>
        ))}
        {regras.length === 0 && tags.length === 0 && (
          <p className="text-omni-ink-secondary">
            Nenhuma regra de “Criar evento” na propriedade{temConteiner ? ' nem tag GA4 no contêiner escolhido' : ''} gera esse evento: ele chega com esse nome direto do site ou do app.
            {!temConteiner && ' Escolha um contêiner em Tags e acionadores para o OMNI procurar a tag também.'}
          </p>
        )}
        {regrasErro && <p className="text-[#B45309]">Não foi possível ler as regras de “Criar evento” agora ({regrasErro}).</p>}
        <a href={`https://analytics.google.com/analytics/web/#/p${propriedadeId}/admin/events/overview`} target="_blank" rel="noreferrer"
          className="inline-flex items-center gap-1 font-semibold text-omni-bordo hover:underline">Abrir os eventos no GA4 <ExternalLink className="w-3.5 h-3.5" /></a>
      </div>

      <div className="space-y-3">
        <p className="text-[11.5px] font-semibold text-omni-muted">Mapas ligados</p>
        {linha.mapas.length === 0 && <p className="text-omni-ink-secondary">Nenhum mapa ligado a este evento.</p>}
        {grupos.map((g) => (
          <div key={g.chave} className="rounded-lg border border-omni-line bg-white">
            <div className="px-3 py-2 border-b border-omni-line-subtle">
              <p className="text-[11.5px] font-semibold text-omni-ink">{g.via ? ROTULO_VIA[g.via] : 'Ligado'} · {fmt(g.itens.length)} {g.itens.length === 1 ? 'mapa' : 'mapas'}</p>
              <p className="text-[11.5px] text-omni-muted break-words">{g.detalhe}</p>
              {g.via !== 'manual' && g.itens.length > 10 && (
                <p className="text-[11.5px] text-[#B45309] mt-1">Muitos mapas batem por esse caminho: ele é genérico. Use o de-para manual para apontar o mapa certo.</p>
              )}
            </div>
            <div className="divide-y divide-omni-line-subtle">
              {g.itens.slice(0, 8).map((o) => (
                <div key={o.mapa.id} className="flex items-center gap-2 px-3 py-1.5">
                  <button type="button" onClick={() => onOpenMap(o.mapa, o.telaIndice)} className="min-w-0 flex-1 truncate text-omni-bordo hover:underline text-left">{o.mapa.titulo} · Tela {o.telaIndice + 1}</button>
                  {o.via === 'manual' && ehAdmin() && (
                    <button type="button" disabled={salvando} onClick={() => mudar(o.mapa, null, false)} title="Desfazer este vínculo" aria-label="Desfazer este vínculo"
                      className="shrink-0 p-1 rounded text-omni-muted hover:text-omni-bordo hover:bg-omni-mist cursor-pointer"><X className="w-3.5 h-3.5" /></button>
                  )}
                </div>
              ))}
              {g.itens.length > 8 && <p className="px-3 py-1.5 text-omni-muted">e mais {fmt(g.itens.length - 8)}</p>}
            </div>
          </div>
        ))}
        {ehAdmin() ? (
          <div className="space-y-1.5">
            <p className="text-omni-ink-secondary inline-flex items-center gap-1.5"><Link2 className="w-3.5 h-3.5" /> Ligar a um mapa à mão (de-para)</p>
            <input value={procura} onChange={(e) => setProcura(e.target.value)} placeholder="Nome ou ID do mapa" aria-label="Procurar mapa para ligar"
              className="w-full max-w-md h-8 px-2.5 bg-white border border-omni-line rounded-lg text-xs text-omni-ink focus:outline-none focus:ring-2 focus:ring-omni-rubi/20 focus:border-omni-rubi" />
            {sugestoes.length > 0 && (
              <div className="max-w-md rounded-lg border border-omni-line bg-white shadow-sm divide-y divide-omni-line-subtle">
                {sugestoes.map((a) => (
                  <div key={a.id} className="px-2.5 py-1.5">
                    <p className="text-omni-ink truncate">{a.titulo}</p>
                    <div className="flex flex-wrap gap-1 mt-1">
                      <button type="button" disabled={salvando} onClick={() => mudar(a, null, true)} className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-omni-mist hover:bg-[#FBE9EC] hover:text-omni-bordo cursor-pointer">Mapa inteiro</button>
                      {(a.screens || []).slice(0, 12).map((t) => (
                        <button key={t.screen_index} type="button" disabled={salvando} onClick={() => mudar(a, t.screen_index, true)}
                          className="text-[11px] px-2 py-0.5 rounded-md bg-omni-mist hover:bg-[#FBE9EC] hover:text-omni-bordo cursor-pointer">Tela {t.screen_index + 1}</button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
            {erro && <p className="text-[#B45309]">{erro}</p>}
          </div>
        ) : (
          <p className="text-omni-muted">O de-para manual é feito pelo admin do OMNI.</p>
        )}
      </div>
    </div>
  );
};
