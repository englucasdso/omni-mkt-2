import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CircleAlert, Info, Star, TriangleAlert } from 'lucide-react';
import type { Artifact } from '../../types';
import { fetchGa4Eventos, GovernancaErro, type Ga4Eventos, type Ga4Evento, type Ga4Propriedade } from '../../services/governanca';
import { chaveEvento, indiceDeEventos, pareceConversao, type OndeNoMapa } from '../../domain/governanca/cruzamento';
import { getStatusStyle } from '../../utils/statusUtils';
import { Abas, AvisoFonte, BuscaLista, CabecalhoGovernanca, dicaPorEtapa, fmt, Fonte, Indicador, Legenda, MapasDoEvento, paraBusca, Situacao, Tendencia, type TipoSituacao } from './GovernancaUi';
import { Skeleton } from '../Skeleton';

type Aba = 'todos' | 'alerta' | 'candidatos';

interface Linha {
  evento: Ga4Evento;
  onde: OndeNoMapa | null;
  mapas: OndeNoMapa[];
  situacao: { tipo: TipoSituacao; texto: string };
  alerta: boolean;
  candidato: boolean;
}

const ehServidor = typeof window !== 'undefined' && ['localhost', '127.0.0.1'].includes(window.location.hostname);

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
}> = ({ artifacts, propriedade, onOpenMap, erroFonte }) => {
  const [dados, setDados] = useState<Ga4Eventos | null>(null);
  const [erro, setErro] = useState<GovernancaErro | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [aba, setAba] = useState<Aba>('todos');
  const [busca, setBusca] = useState('');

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

  const indice = useMemo(() => indiceDeEventos(artifacts), [artifacts]);

  const linhas: Linha[] = useMemo(() => {
    if (!dados) return [];
    const out: Linha[] = [];
    for (const evento of dados.eventos) {
      const mapas = indice.get(chaveEvento(evento.nome)) || [];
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
  }, [dados, indice]);

  const conversoes = linhas.filter((l) => !l.candidato);
  const semDisparo = conversoes.filter((l) => l.evento.total === 0).length;
  const semMapa = conversoes.filter((l) => !l.onde).length;
  const candidatos = linhas.filter((l) => l.candidato).length;
  const termo = paraBusca(busca.trim());
  const visiveis = linhas
    .filter((l) => (aba === 'alerta' ? l.alerta : aba === 'candidatos' ? l.candidato : true))
    .filter((l) => !termo || paraBusca([l.evento.nome, l.situacao.texto, ...l.mapas.map((m) => m.mapa.titulo)].join(' ')).includes(termo));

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
          <p>O mapa é encontrado pelo nome do evento. Quando o mesmo nome está em vários mapas, aparece o mais provável (GA4 e atualizado mais recentemente) e um “+N” com os outros, para escolher o certo.</p>
          <p>“Status no mapa” é o status da tela onde o evento aparece no mapa (validado, em correção, novo).</p>
        </>}
      >
        {propriedade && (
          <Fonte cor="#E8710A" nome="GA4" detalhe={`${propriedade.nome} · últimos ${dados?.dias || 30} dias`}
            guardadoEm={dados?.guardadoEm} podeAtualizar={ehServidor} atualizando={carregando} onAtualizar={() => ler(true)} />
        )}
      </CabecalhoGovernanca>

      {!propriedade && erroFonte && (
        <AvisoFonte titulo="Não foi possível ler o GA4 agora" mensagem={erroFonte.message} dica={dicaPorEtapa(erroFonte.etapa, ehServidor)} />
      )}
      {!propriedade && !erroFonte && (
        <AvisoFonte titulo="Escolha uma propriedade do GA4" mensagem="Use o seletor no canto superior direito para escolher qual propriedade analisar." />
      )}

      {propriedade && erro && (
        <AvisoFonte titulo="Não foi possível ler o GA4 agora" mensagem={erro.message} dica={dicaPorEtapa(erro.etapa, ehServidor)} />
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
            <table className="w-full text-[13px] border-collapse">
              <thead>
                <tr className="bg-[#FAFBFC] border-b border-[#EEF0F3] text-[11.5px] font-semibold text-[#8A919C]">
                  <th className="text-left px-[18px] py-2.5">Evento</th>
                  <th className="text-right px-[18px] py-2.5">Disparos · {dados?.dias || 30} dias</th>
                  <th className="text-left px-[18px] py-2.5">Mapa</th>
                  <th className="text-left px-[18px] py-2.5">Status no mapa</th>
                  <th className="text-left px-[18px] py-2.5">Situação</th>
                </tr>
              </thead>
              <tbody>
                {carregando && !dados && [0, 1, 2, 3, 4].map((i) => (
                  <tr key={i} className="border-b border-[#F1F3F6]"><td colSpan={5} className="px-[18px] py-3"><Skeleton className="h-4 w-full" /></td></tr>
                ))}
                {visiveis.map((l) => (
                  <tr key={l.evento.nome} className="border-b border-[#F1F3F6] last:border-0">
                    <td className="px-[18px] py-[11px]">
                      <span className="font-mono text-[12.5px] text-omni-ink inline-flex items-center">
                        {l.evento.conversao
                          ? <Star className="w-[15px] h-[15px] text-[#E0A100] mr-1.5 shrink-0" aria-label="Evento de conversão" />
                          : <span className="inline-block w-[21px]" />}
                        {l.evento.nome}
                      </span>
                    </td>
                    <td className="px-[18px] py-[11px] text-right font-semibold tabular-nums whitespace-nowrap">
                      <Tendencia serie={l.evento.serie} alerta={l.situacao.tipo === 'alerta'} />{fmt(l.evento.total)}
                    </td>
                    <td className="px-[18px] py-[11px]">
                      <MapasDoEvento lista={l.mapas} onOpenMap={onOpenMap} />
                    </td>
                    <td className="px-[18px] py-[11px] text-[11.5px] font-semibold text-omni-ink-secondary">
                      {l.onde?.status ? getStatusStyle(l.onde.status).label.toUpperCase() : <span className="text-[#A0A6B0]">—</span>}
                    </td>
                    <td className="px-[18px] py-[11px]"><Situacao tipo={l.situacao.tipo}>{l.situacao.texto}</Situacao></td>
                  </tr>
                ))}
                {dados && visiveis.length === 0 && (
                  <tr><td colSpan={5} className="px-[18px] py-8 text-center text-sm text-omni-muted">
                    {termo ? `Nada encontrado para “${busca.trim()}”.` : aba === 'alerta' ? 'Nenhum alerta: toda conversão tem disparo e mapa.' : aba === 'candidatos' ? 'Nenhum evento com cara de conversão fora da lista.' : 'Nenhum evento de conversão marcado nesta propriedade.'}
                  </td></tr>
                )}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-omni-muted mt-3">
            O mapa é encontrado pelo nome do evento no código de disparo. Candidatos são eventos com volume e nome de resultado (sucesso, conclusão, contratação...) que ainda não estão marcados como conversão.
          </p>
        </>
      )}
    </div>
  );
};
