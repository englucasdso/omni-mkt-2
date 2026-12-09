import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, FileQuestion, TrendingDown, Unplug } from 'lucide-react';
import type { Artifact } from '../../types';
import { fetchGa4Eventos, GovernancaErro, type Ga4Eventos, type Ga4Propriedade } from '../../services/governanca';
import { chaveEvento, vincularEventoGa4, type OndeNoMapa } from '../../domain/governanca/cruzamento';
import { useContextoVinculo } from '../../domain/governanca/useContextoVinculo';
import { Abas, AvisoFonte, BuscaLista, CabecalhoGovernanca, dicaPorEtapa, fmt, Fonte, Indicador, Legenda, MapasDoEvento, paraBusca, Situacao, Tendencia, type TipoSituacao } from './GovernancaUi';
import { noServidor, podeComo } from '../../auth/AuthGate';
import { Skeleton } from '../Skeleton';

type Aba = 'todos' | 'fora' | 'queda' | 'sem_disparo';

/** Admin do OMNI: força leitura nova no Google e faz o de-para manual. */
const ehAdmin = () => podeComo('admin');

/** Eventos que o próprio GA4 coleta (medição otimizada e automáticos): não precisam de mapa. */
const AUTOMATICOS = new Set([
  'page_view', 'session_start', 'first_visit', 'user_engagement', 'scroll', 'click', 'view_search_results',
  'file_download', 'form_start', 'form_submit', 'video_start', 'video_progress', 'video_complete',
  'first_open', 'screen_view', 'app_remove', 'os_update', 'app_update', 'app_clear_data', 'notification_receive',
  'notification_open', 'notification_dismiss', 'notification_foreground', 'error', 'app_exception',
].map(chaveEvento));

interface Linha {
  nome: string;
  total: number;
  serie: number[];
  variacao: number | null;
  mapas: OndeNoMapa[];
  recebido: boolean;
  situacao: { tipo: TipoSituacao; texto: string; aba: Aba | null };
}

const soma = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/** Últimos 7 dias contra os 7 anteriores (em %), só com volume que permita comparar. */
export function variacaoSemanal(serie: number[]): number | null {
  const ult = soma(serie.slice(-7));
  const ant = soma(serie.slice(-14, -7));
  if (ant < 100) return null;
  return Math.round(((ult - ant) / ant) * 100);
}

/** Parou: tinha disparo no período e os últimos 3 dias estão zerados. */
const parou = (serie: number[]) => soma(serie) > 0 && soma(serie.slice(-3)) === 0;

/**
 * Eventos recebidos: tudo o que chegou no GA4 nos últimos 30 dias, cruzado com os mapas.
 * Mostra o que chega sem documentação, o que parou ou caiu e o que o mapa promete e não chega.
 */
export const ReceivedEventsView: React.FC<{
  artifacts: Artifact[];
  propriedade: Ga4Propriedade | null;
  erroFonte?: GovernancaErro | null;
  conteinerGtm?: { contaId: string; id: string } | null;
  onOpenMap: (mapa: Artifact, telaIndice?: number) => void;
}> = ({ artifacts, propriedade, erroFonte, conteinerGtm, onOpenMap }) => {
  const [dados, setDados] = useState<Ga4Eventos | null>(null);
  const [erro, setErro] = useState<GovernancaErro | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [aba, setAba] = useState<Aba>('todos');
  const [busca, setBusca] = useState('');
  const { ctx } = useContextoVinculo(artifacts, propriedade, conteinerGtm);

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

  const linhas: Linha[] = useMemo(() => {
    if (!dados) return [];
    const recebidos = dados.eventos.filter((e) => e.total > 0);
    const nomesRecebidos = new Set(recebidos.map((e) => chaveEvento(e.nome)));
    const out: Linha[] = recebidos.map((e) => {
      const mapas = vincularEventoGa4(e.nome, ctx);
      const variacao = variacaoSemanal(e.serie);
      const k = chaveEvento(e.nome);
      let situacao: Linha['situacao'];
      if (parou(e.serie)) situacao = { tipo: 'alerta', texto: 'Parou de chegar', aba: 'queda' };
      else if (variacao !== null && variacao <= -50) situacao = { tipo: 'alerta', texto: `Caiu ${Math.abs(variacao)}%`, aba: 'queda' };
      else if (mapas.length) situacao = { tipo: 'ok', texto: 'Documentado', aba: null };
      else if (AUTOMATICOS.has(k)) situacao = { tipo: 'neutro', texto: 'Coletado pelo GA4', aba: null };
      else situacao = { tipo: 'candidato', texto: 'Fora do mapa', aba: 'fora' };
      return { nome: e.nome, total: e.total, serie: e.serie, variacao, mapas, recebido: true, situacao };
    });

    // O que os mapas (GA4) documentam e não chegou com esse nome. Conta como chegando quando
    // uma tag GA4 acionada por esse evento do dataLayer envia um evento que chegou.
    const cobertos = new Set(nomesRecebidos);
    for (const t of ctx.tags) {
      if (!t.ga4Evento || t.pausada) continue;
      const chega = t.eventoDinamico || nomesRecebidos.has(chaveEvento(t.nomeEvento));
      if (!chega) continue;
      for (const a of t.acionadoresDetalhe || []) if (a.eventoDataLayer) cobertos.add(chaveEvento(a.eventoDataLayer.valor));
    }
    // O mesmo evento do mapa entra no índice pelo nome cru e pelo normalizado: uma tela já
    // coberta por um deles não volta como "sem disparo" pelo outro.
    const telasCobertas = new Set<string>();
    ctx.indice.forEach((todos, k) => { if (cobertos.has(k)) todos.forEach((o) => telasCobertas.add(`${o.mapa.id}:${o.telaIndice}`)); });
    ctx.indice.forEach((todos, k) => {
      if (cobertos.has(k)) return;
      const lista = todos.filter((o) => (o.mapa.measurement_class === 'GA4' || o.mapa.measurement_class === 'HIBRIDO') && !telasCobertas.has(`${o.mapa.id}:${o.telaIndice}`));
      if (!lista.length) return;
      // Nome como está escrito no código do mapa
      const tela = (lista[0].mapa.screens || []).find((t) => t.screen_index === lista[0].telaIndice);
      const nome = (tela?.snippets || []).map((s) => s.event_raw).find((e) => e && chaveEvento(e) === k);
      out.push({
        nome: String(nome || k), total: 0, serie: new Array(dados.dias).fill(0), variacao: null, mapas: lista, recebido: false,
        situacao: { tipo: 'neutro', texto: 'No mapa, sem disparo', aba: 'sem_disparo' },
      });
    });

    const peso = (l: Linha) => (l.situacao.aba === 'queda' ? 0 : l.situacao.aba === 'fora' ? 1 : l.recebido ? 2 : 3);
    return out.sort((a, b) => peso(a) - peso(b) || b.total - a.total || a.nome.localeCompare(b.nome));
  }, [dados, ctx]);

  const recebidos = linhas.filter((l) => l.recebido).length;
  const fora = linhas.filter((l) => l.situacao.aba === 'fora').length;
  const queda = linhas.filter((l) => l.situacao.aba === 'queda').length;
  const semDisparo = linhas.filter((l) => l.situacao.aba === 'sem_disparo').length;
  const termo = paraBusca(busca.trim());
  const visiveis = linhas
    .filter((l) => (aba === 'todos' ? true : l.situacao.aba === aba))
    .filter((l) => !termo || paraBusca(`${l.nome} ${l.situacao.texto} ${l.mapas.map((o) => o.mapa.titulo).join(' ')}`).includes(termo));
  const MAX = 300;

  return (
    <div className="pb-20">
      <CabecalhoGovernanca
        grupo="Conversões e coleta"
        titulo="Eventos recebidos"
        texto="Tudo o que chegou no GA4 nos últimos 30 dias, cruzado com os mapas: o que chega sem documentação, o que parou ou caiu e o que o mapa documenta e não chega."
        ajuda={<>
          <p>Cada linha é um nome de evento que chegou no GA4 (ou que está num mapa e não chegou). O mapa é ligado pelos mesmos caminhos dos Eventos de conversão: de-para manual, regra de “Criar evento”, Tag Manager e mesmo nome.</p>
          <Legenda tipo="alerta" rotulo="Parou de chegar">Teve disparo no período, mas nenhum nos últimos 3 dias.</Legenda>
          <Legenda tipo="alerta" rotulo="Caiu">Os últimos 7 dias tiveram metade ou menos dos 7 anteriores (com pelo menos 100 disparos para comparar).</Legenda>
          <Legenda tipo="candidato" rotulo="Fora do mapa">Chega no GA4, mas nenhum mapa documenta. Pode ser implementação sem mapa ou nome diferente do mapa (resolva com o de-para manual em Eventos de conversão).</Legenda>
          <Legenda tipo="neutro" rotulo="Coletado pelo GA4">Evento automático do GA4 (page_view, scroll, session_start...). Não precisa de mapa.</Legenda>
          <Legenda tipo="neutro" rotulo="No mapa, sem disparo">O evento está no código de um mapa GA4 e nada com esse nome chegou em 30 dias, nem por uma tag do contêiner escolhido. Pode ser tela nova, fluxo fora do ar ou nome trocado na implementação.</Legenda>
        </>}
      >
        {propriedade && (
          <Fonte cor="#E8710A" nome="GA4" detalhe={`${propriedade.nome} · últimos ${dados?.dias || 30} dias`}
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
                <Indicador icone={Activity} rotulo="Eventos recebidos" valor={fmt(recebidos)} detalhe="nomes diferentes em 30 dias" ativo={aba === 'todos'} onClick={() => setAba('todos')} />
                <Indicador icone={FileQuestion} rotulo="Fora do mapa" valor={fmt(fora)} detalhe="chegam sem documentação" ativo={aba === 'fora'} onClick={() => setAba('fora')} />
                <Indicador icone={TrendingDown} rotulo="Parou ou caiu" valor={fmt(queda)} detalhe="nos últimos dias" alerta={queda > 0} ativo={aba === 'queda'} onClick={() => setAba('queda')} />
                <Indicador icone={Unplug} rotulo="No mapa, sem disparo" valor={fmt(semDisparo)} detalhe="documentados que não chegam" ativo={aba === 'sem_disparo'} onClick={() => setAba('sem_disparo')} />
              </>
            )}
          </div>

          <div className="bg-white border border-[#E6E9EE] rounded-xl mt-[18px]">
            <div className="flex items-center justify-between px-[18px] py-3.5 border-b border-[#EEF0F3] gap-3">
              <div className="flex items-center gap-4 min-w-0">
                <p className="text-[15px] font-bold text-omni-ink shrink-0">Eventos</p>
                <BuscaLista valor={busca} onChange={setBusca} placeholder="Buscar evento ou mapa" />
              </div>
              <Abas<Aba> valor={aba} onChange={setAba} opcoes={[{ id: 'todos', rotulo: 'Todos' }, { id: 'fora', rotulo: 'Fora do mapa' }, { id: 'queda', rotulo: 'Parou ou caiu' }, { id: 'sem_disparo', rotulo: 'Sem disparo' }]} />
            </div>
            <table className="w-full table-fixed text-[13px] border-collapse">
              <colgroup><col className="w-[34%]" /><col className="w-[170px]" /><col className="w-[76px]" /><col /><col className="w-[170px]" /></colgroup>
              <thead>
                <tr className="bg-[#FAFBFC] border-b border-[#EEF0F3] text-[11.5px] font-semibold text-[#8A919C]">
                  <th className="text-left px-[18px] py-2.5">Evento</th>
                  <th className="text-right px-[18px] py-2.5">Disparos · 30 dias</th>
                  <th className="text-right px-[18px] py-2.5" title="Últimos 7 dias contra os 7 anteriores">7 dias</th>
                  <th className="text-left px-[18px] py-2.5">Mapa</th>
                  <th className="text-left px-[18px] py-2.5">Situação</th>
                </tr>
              </thead>
              <tbody>
                {carregando && !dados && [0, 1, 2, 3, 4].map((i) => (
                  <tr key={i} className="border-b border-[#F1F3F6]"><td colSpan={5} className="px-[18px] py-3"><Skeleton className="h-4 w-full" /></td></tr>
                ))}
                {visiveis.slice(0, MAX).map((l) => (
                  <tr key={`${l.recebido ? 'r' : 'm'}:${l.nome}`} className="border-b border-[#F1F3F6] last:border-0">
                    <td className="px-[18px] py-[11px] font-mono text-[12.5px] text-omni-ink break-all">{l.nome}</td>
                    <td className="px-[18px] py-[11px] text-right font-semibold tabular-nums whitespace-nowrap">
                      {l.recebido ? <><Tendencia serie={l.serie} alerta={l.situacao.tipo === 'alerta'} />{fmt(l.total)}</> : <span className="text-[#A0A6B0]">0</span>}
                    </td>
                    <td className={`px-[18px] py-[11px] text-right tabular-nums text-[12.5px] ${l.variacao !== null && l.variacao <= -50 ? 'text-[#B45309] font-semibold' : 'text-omni-ink-secondary'}`}>
                      {l.variacao === null ? <span className="text-[#A0A6B0]">—</span> : `${l.variacao > 0 ? '+' : ''}${fmt(l.variacao)}%`}
                    </td>
                    <td className="px-[18px] py-[11px] min-w-0"><MapasDoEvento lista={l.mapas} onOpenMap={onOpenMap} /></td>
                    <td className="px-[18px] py-[11px]"><Situacao tipo={l.situacao.tipo}>{l.situacao.texto}</Situacao></td>
                  </tr>
                ))}
                {dados && visiveis.length === 0 && (
                  <tr><td colSpan={5} className="px-[18px] py-8 text-center text-sm text-omni-muted">
                    {termo ? `Nada encontrado para “${busca.trim()}”.` : aba === 'fora' ? 'Todo evento recebido está ligado a um mapa.' : aba === 'queda' ? 'Nenhum evento parou ou caiu.' : aba === 'sem_disparo' ? 'Todo evento dos mapas chegou no GA4.' : 'Nenhum evento recebido.'}
                  </td></tr>
                )}
              </tbody>
            </table>
            {visiveis.length > MAX && <p className="px-[18px] py-3 text-xs text-omni-muted border-t border-[#EEF0F3]">Mostrando {fmt(MAX)} de {fmt(visiveis.length)}. Use a busca para achar o resto.</p>}
          </div>
          <p className="text-xs text-omni-muted mt-3">
            Mapas em Universal Analytics ficam de fora do “sem disparo”. {conteinerGtm ? 'As tags são as do contêiner escolhido em Tags e acionadores.' : 'Escolha um contêiner em Tags e acionadores para o OMNI considerar as tags no cruzamento.'}
          </p>
        </>
      )}
    </div>
  );
};
