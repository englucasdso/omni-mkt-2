import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ExternalLink, GitCommitHorizontal, Minus, PenLine, Plus, Star, Trash2 } from 'lucide-react';
import type { Artifact } from '../../types';
import {
  chaveConteiner, fetchGa4Historico, fetchGtmHistorico, fetchTagsDosConteineres, GovernancaErro,
  type Ga4Historico, type Ga4Propriedade, type GtmConteiner, type GtmHistorico, type GtmTag, type Mudanca,
} from '../../services/governanca';
import { chaveEvento, indiceDeEventos, mapasPeloAcionador, type OndeNoMapa } from '../../domain/governanca/cruzamento';
import { Abas, AvisoFonte, BuscaLista, CabecalhoGovernanca, dataCurta, dicaPorEtapa, fmt, Fonte, Indicador, Legenda, MapasDoEvento, paraBusca } from './GovernancaUi';
import { noServidor, podeComo } from '../../auth/AuthGate';
import { Skeleton } from '../Skeleton';

type Origem = 'todas' | 'gtm' | 'ga4';

/** Admin do OMNI: força leitura nova no Google e faz o de-para manual. */
const ehAdmin = () => podeComo('admin');

const TIPO: Record<Mudanca['tipo'], string> = {
  conversao: 'Evento de conversão', dimensao: 'Dimensão personalizada', metrica: 'Métrica personalizada', regra: 'Regra de criar evento',
  tag: 'Tag', acionador: 'Acionador', variavel: 'Variável',
};
const ACAO: Record<Mudanca['acao'], { rotulo: string; icone: React.ComponentType<{ className?: string }>; cor: string }> = {
  criado: { rotulo: 'Criado', icone: Plus, cor: 'text-[#15803D] bg-[#ECFDF3]' },
  alterado: { rotulo: 'Alterado', icone: PenLine, cor: 'text-[#1D4ED8] bg-[#EFF4FF]' },
  removido: { rotulo: 'Removido', icone: Minus, cor: 'text-[#B45309] bg-[#FFF7ED]' },
};

interface Entrada {
  chave: string;
  origem: 'gtm' | 'ga4';
  em: string;
  titulo: string;
  subtitulo: string;
  link?: string;
  publicada?: boolean;
  mudancas: Mudanca[];
}

const dataHora = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const diaDe = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' });
const TRINTA_DIAS = 30 * 86_400_000;

/**
 * Histórico de mudanças: o que mudou no Tag Manager (versão a versão) e na configuração
 * do GA4 (conversões, dimensões, métricas e regras), com os mapas que a mudança toca.
 */
export const ChangeHistoryView: React.FC<{
  artifacts: Artifact[];
  propriedade: Ga4Propriedade | null;
  conteineres: GtmConteiner[];
  erroGa4?: GovernancaErro | null;
  erroGtm?: GovernancaErro | null;
  onOpenMap: (mapa: Artifact, telaIndice?: number) => void;
}> = ({ artifacts, propriedade, conteineres, erroGa4, erroGtm, onOpenMap }) => {
  const [ga4, setGa4] = useState<Ga4Historico | null>(null);
  const [gtms, setGtms] = useState<GtmHistorico[] | null>(null);
  const [tags, setTags] = useState<GtmTag[]>([]);
  const [erro4, setErro4] = useState<GovernancaErro | null>(null);
  const [erroG, setErroG] = useState<GovernancaErro | null>(null);
  const [lendo4, setLendo4] = useState(false);
  const [lendoG, setLendoG] = useState(false);
  const [origem, setOrigem] = useState<Origem>('todas');
  const [busca, setBusca] = useState('');

  const comoErro = (e: any) => (e instanceof GovernancaErro ? e : new GovernancaErro(String(e?.message || e), null));
  const lerGa4 = useCallback((atualizar?: boolean) => {
    if (!propriedade) return;
    setLendo4(true); setErro4(null);
    fetchGa4Historico(propriedade.id, atualizar).then(setGa4).catch((e) => { setGa4(null); setErro4(comoErro(e)); }).finally(() => setLendo4(false));
  }, [propriedade]);
  const lerGtm = useCallback((atualizar?: boolean) => {
    if (!conteineres.length) return;
    setLendoG(true); setErroG(null);
    // Um histórico por contêiner escolhido; o que falhar fica de fora (o primeiro erro aparece)
    Promise.all(conteineres.map((c) => fetchGtmHistorico(c.contaId, c.id, atualizar).catch((e) => { setErroG(comoErro(e)); return null; })))
      .then((l) => setGtms(l.filter(Boolean) as GtmHistorico[])).finally(() => setLendoG(false));
    fetchTagsDosConteineres(conteineres).then(setTags);
  }, [conteineres.map(chaveConteiner).join(',')]);
  useEffect(() => { setGa4(null); lerGa4(); }, [lerGa4]);
  useEffect(() => { setGtms(null); lerGtm(); }, [lerGtm]);

  // Mapas tocados por uma mudança: tag (pelo acionador ou nome do evento) e conversão (pelo nome)
  const indice = useMemo(() => indiceDeEventos(artifacts), [artifacts]);
  const tagPorNome = useMemo(() => new Map(tags.map((t) => [t.nome, t])), [tags]);
  const mapasDa = useCallback((m: Mudanca): OndeNoMapa[] => {
    if (m.tipo === 'conversao') return indice.get(chaveEvento(m.nome)) || [];
    if (m.tipo !== 'tag') return [];
    const t = tagPorNome.get(m.nome);
    if (!t || !t.ga4Evento) return [];
    const vistos = new Set<string>();
    return [...mapasPeloAcionador(t, indice), ...(t.eventoDinamico ? [] : indice.get(chaveEvento(t.nomeEvento)) || [])]
      .filter((o) => (vistos.has(o.mapa.id) ? false : (vistos.add(o.mapa.id), true)));
  }, [indice, tagPorNome]);

  const entradas: Entrada[] = useMemo(() => {
    const out: Entrada[] = [];
    const varios = (gtms || []).length > 1;
    for (const g of gtms || []) for (const v of g.versoes) {
      if (!v.criadaEm) continue;
      out.push({
        chave: `gtm:${g.conteiner.publicId}:${v.id}`, origem: 'gtm', em: v.criadaEm, link: v.link, publicada: v.publicada,
        titulo: `${varios ? `${g.conteiner.nome} · ` : ''}Versão ${v.id}${v.nome ? ` · ${v.nome}` : ''}`,
        subtitulo: v.descricao || (v.mudancas === null ? 'Versão mais antiga lida: sem comparação com a anterior.' : ''),
        mudancas: v.mudancas || [],
      });
    }
    if (ga4) {
      // Mudanças percebidas pelo OMNI, agrupadas pela leitura em que apareceram
      const porLeitura = new Map<string, Mudanca[]>();
      for (const m of ga4.mudancas) {
        if (!m.em) continue;
        porLeitura.set(m.em, [...(porLeitura.get(m.em) || []), m]);
      }
      porLeitura.forEach((lista, em) => out.push({
        chave: `ga4:${em}`, origem: 'ga4', em, titulo: 'Configuração do GA4 mudou',
        subtitulo: 'Percebido pelo OMNI nesta leitura (a mudança aconteceu desde a leitura anterior).', mudancas: lista,
      }));
      // Data real de criação das conversões, informada pelo próprio GA4
      for (const c of ga4.conversoes) {
        if (Date.now() - new Date(c.criadoEm).getTime() > 180 * 86_400_000) continue;
        out.push({
          chave: `ga4c:${c.nome}`, origem: 'ga4', em: c.criadoEm, titulo: 'Evento de conversão marcado',
          subtitulo: 'Data informada pelo GA4.', mudancas: [{ acao: 'criado', tipo: 'conversao', nome: c.nome }],
        });
      }
    }
    return out.sort((a, b) => b.em.localeCompare(a.em));
  }, [gtms, ga4]);

  const termo = paraBusca(busca.trim());
  const visiveis = entradas
    .filter((e) => origem === 'todas' || e.origem === origem)
    .map((e) => (termo ? { ...e, mudancas: e.mudancas.filter((m) => paraBusca(`${m.nome} ${TIPO[m.tipo]} ${m.antes || ''} ${m.depois || ''}`).includes(termo)) } : e))
    .filter((e) => !termo || e.mudancas.length > 0 || paraBusca(e.titulo).includes(termo));
  const porDia = useMemo(() => {
    const m = new Map<string, Entrada[]>();
    for (const e of visiveis) {
      const d = e.em.slice(0, 10);
      m.set(d, [...(m.get(d) || []), e]);
    }
    return [...m.entries()];
  }, [visiveis]);

  const recente = (e: Entrada) => Date.now() - new Date(e.em).getTime() <= TRINTA_DIAS;
  const versoes30 = entradas.filter((e) => e.origem === 'gtm' && recente(e)).length;
  const mudancasGa4 = entradas.filter((e) => e.origem === 'ga4' && recente(e)).reduce((n, e) => n + e.mudancas.length, 0);
  const removidos = entradas.filter(recente).reduce((n, e) => n + e.mudancas.filter((m) => m.acao === 'removido').length, 0);
  const tagsComMapa = entradas.filter((e) => e.origem === 'gtm' && recente(e))
    .reduce((n, e) => n + e.mudancas.filter((m) => m.tipo === 'tag' && mapasDa(m).length > 0).length, 0);
  const carregando = (lendo4 && !ga4) || (lendoG && !gtms);
  const temFonte = Boolean(propriedade || conteineres.length);

  return (
    <div className="pb-20">
      <CabecalhoGovernanca
        grupo="Implementação e mudanças"
        titulo="Histórico de mudanças"
        texto="O que mudou no Tag Manager e na configuração do GA4, do mais recente para o mais antigo, com os mapas que cada mudança toca."
        ajuda={<>
          <p><b>Tag Manager:</b> cada versão do contêiner comparada com a anterior (tags, acionadores e variáveis criados, alterados ou removidos). A API do Tag Manager informa quando a versão foi criada, mas não quem a criou nem quem publicou; o link abre a versão no Tag Manager, onde isso aparece.</p>
          <p><b>GA4:</b> o histórico de alterações do GA4 só sai pela API com permissão de edição, e o OMNI só lê. Por isso o OMNI guarda uma foto da configuração (conversões, dimensões, métricas e regras de criar evento) e mostra o que mudou entre uma leitura e outra. A data é a da leitura em que a mudança apareceu.{ga4?.desde ? ` Fotos guardadas desde ${dataCurta(ga4.desde)}.` : ''}</p>
          <Legenda tipo="ok" rotulo="Criado">Item novo nessa versão ou leitura.</Legenda>
          <Legenda tipo="neutro" rotulo="Alterado">O item mudou (nome, configuração ou, no GA4, o valor).</Legenda>
          <Legenda tipo="alerta" rotulo="Removido">O item deixou de existir. Se um mapa usa, ele precisa ser revisto.</Legenda>
        </>}
      >
        {conteineres.length > 0 && (
          <Fonte cor="#246FDB" nome="Tag Manager" detalhe={conteineres.length === 1 ? conteineres[0].publicId : `${conteineres.length} contêineres`}
            guardadoEm={gtms?.[0]?.guardadoEm} podeAtualizar={ehAdmin()} atualizando={lendoG} onAtualizar={() => { lerGtm(); lerGa4(); }} />
        )}
        {propriedade && (
          <Fonte cor="#E8710A" nome="GA4" detalhe={propriedade.nome}
            guardadoEm={ga4?.lidoEm} podeAtualizar={ehAdmin() && conteineres.length === 0} atualizando={lendo4} onAtualizar={() => lerGa4()} />
        )}
      </CabecalhoGovernanca>

      {!temFonte && <AvisoFonte titulo="Escolha uma propriedade do GA4 ou um contêiner do Tag Manager" mensagem="Use os seletores no canto superior direito. Dá para ver os dois juntos." />}
      {!conteineres.length && erroGtm && <AvisoFonte titulo="Não foi possível ler o Tag Manager agora" mensagem={erroGtm.message} dica={dicaPorEtapa(erroGtm.etapa, noServidor())} />}
      {!propriedade && erroGa4 && <AvisoFonte titulo="Não foi possível ler o GA4 agora" mensagem={erroGa4.message} dica={dicaPorEtapa(erroGa4.etapa, noServidor())} />}
      {erroG && <AvisoFonte titulo="Não foi possível ler o histórico do Tag Manager" mensagem={erroG.message} dica={dicaPorEtapa(erroG.etapa, noServidor())} />}
      {erro4 && <AvisoFonte titulo="Não foi possível ler a configuração do GA4" mensagem={erro4.message} dica={dicaPorEtapa(erro4.etapa, noServidor())} />}
      {(gtms || []).filter((g) => g.aviso).map((g) => <p key={g.conteiner.publicId} className="mt-3 text-xs text-[#B45309]">{gtms!.length > 1 ? `${g.conteiner.nome}: ` : ''}{g.aviso}</p>)}

      {temFonte && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 mt-[22px]">
            {carregando ? [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[108px] rounded-xl" />) : (
              <>
                <Indicador icone={GitCommitHorizontal} rotulo="Versões do Tag Manager" valor={conteineres.length ? fmt(versoes30) : '—'} detalhe="criadas nos últimos 30 dias" onClick={conteineres.length ? () => setOrigem('gtm') : undefined} ativo={origem === 'gtm'} />
                <Indicador icone={Star} rotulo="Mudanças no GA4" valor={propriedade ? fmt(mudancasGa4) : '—'} detalhe="nos últimos 30 dias" onClick={propriedade ? () => setOrigem('ga4') : undefined} ativo={origem === 'ga4'} />
                <Indicador icone={PenLine} rotulo="Tags com mapa alteradas" valor={conteineres.length ? fmt(tagsComMapa) : '—'} detalhe="conferir se o mapa acompanhou" alerta={tagsComMapa > 0} />
                <Indicador icone={Trash2} rotulo="Itens removidos" valor={fmt(removidos)} detalhe="nos últimos 30 dias" alerta={removidos > 0} />
              </>
            )}
          </div>

          <div className="bg-white border border-[#E6E9EE] rounded-xl mt-[18px]">
            <div className="flex items-center justify-between px-[18px] py-3.5 border-b border-[#EEF0F3] gap-3">
              <div className="flex items-center gap-4 min-w-0">
                <p className="text-[15px] font-bold text-omni-ink shrink-0">Linha do tempo</p>
                <BuscaLista valor={busca} onChange={setBusca} placeholder="Buscar tag, evento ou dimensão" />
              </div>
              <Abas<Origem> valor={origem} onChange={setOrigem} opcoes={[{ id: 'todas', rotulo: 'Todas' }, { id: 'gtm', rotulo: 'Tag Manager' }, { id: 'ga4', rotulo: 'GA4' }]} />
            </div>

            {carregando && <div className="p-[18px] space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-16 w-full rounded-lg" />)}</div>}
            {!carregando && porDia.length === 0 && (
              <p className="px-[18px] py-8 text-center text-sm text-omni-muted">
                {termo ? `Nada encontrado para “${busca.trim()}”.`
                  : origem === 'ga4' || (!conteineres.length && propriedade) ? 'Nenhuma mudança no GA4 desde a primeira leitura. As próximas mudanças aparecem aqui.' : 'Nenhuma mudança encontrada.'}
              </p>
            )}
            {!carregando && porDia.map(([dia, lista]) => (
              <div key={dia} className="border-b border-[#EEF0F3] last:border-0">
                <p className="px-[18px] pt-3.5 pb-1 text-[12px] font-semibold text-omni-muted first-letter:uppercase">{diaDe(lista[0].em)}</p>
                {lista.map((e) => <CartaoEntrada key={e.chave} entrada={e} mapasDa={mapasDa} onOpenMap={onOpenMap} />)}
              </div>
            ))}
          </div>
          <p className="text-xs text-omni-muted mt-3">
            Tag Manager: as últimas versões do contêiner escolhido em Tags e acionadores. GA4: mudanças percebidas entre as leituras do OMNI{ga4?.desde ? ` desde ${dataCurta(ga4.desde)}` : ''}, mais a data em que cada evento de conversão foi marcado.
          </p>
        </>
      )}
    </div>
  );
};

const CartaoEntrada: React.FC<{ entrada: Entrada; mapasDa: (m: Mudanca) => OndeNoMapa[]; onOpenMap: (mapa: Artifact, telaIndice?: number) => void }> = ({ entrada: e, mapasDa, onOpenMap }) => {
  const [todas, setTodas] = useState(false);
  const LIMITE = 8;
  const lista = todas ? e.mudancas : e.mudancas.slice(0, LIMITE);
  return (
    <div className="px-[18px] py-3 flex gap-3">
      <span className="mt-1 w-2.5 h-2.5 rounded-full shrink-0" style={{ background: e.origem === 'gtm' ? '#246FDB' : '#E8710A' }} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[11px] font-semibold text-omni-muted">{e.origem === 'gtm' ? 'Tag Manager' : 'GA4'} · {dataHora(e.em)}</span>
          {e.publicada && <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded bg-[#EFF4FF] text-[#1D4ED8]">Publicada agora</span>}
        </div>
        <p className="text-[13.5px] font-semibold text-omni-ink mt-0.5">
          {e.titulo}
          {e.link && <a href={e.link} target="_blank" rel="noreferrer" className="ml-2 inline-flex items-center gap-1 text-[12px] font-semibold text-omni-bordo hover:underline">Abrir <ExternalLink className="w-3 h-3" /></a>}
        </p>
        {e.subtitulo && <p className="text-[12px] text-omni-muted mt-0.5 break-words">{e.subtitulo}</p>}
        {e.mudancas.length === 0 && e.origem === 'gtm' && e.subtitulo === '' && <p className="text-[12px] text-omni-muted mt-1">Sem mudança em tags, acionadores ou variáveis.</p>}
        {lista.length > 0 && (
          <ul className="mt-2 space-y-1">
            {lista.map((m, i) => {
              const a = ACAO[m.acao];
              const Icone = a.icone;
              const mapas = mapasDa(m);
              return (
                <li key={i} className="flex items-center gap-2 text-[12.5px] min-w-0">
                  <span className={`inline-flex items-center gap-1 shrink-0 text-[11px] font-semibold px-1.5 py-0.5 rounded ${a.cor}`}><Icone className="w-3 h-3" />{a.rotulo}</span>
                  <span className="text-omni-muted shrink-0">{TIPO[m.tipo]}</span>
                  <span className="font-mono text-omni-ink truncate" title={m.nome}>{m.nome}</span>
                  {(m.antes || m.depois) && (
                    <span className="text-omni-muted truncate" title={`${m.antes || ''} → ${m.depois || ''}`}>
                      {m.acao === 'alterado' ? `${m.antes || '—'} → ${m.depois || '—'}` : m.depois || m.antes}
                    </span>
                  )}
                  {mapas.length > 0 && <span className="shrink-0 ml-auto"><MapasDoEvento lista={mapas} onOpenMap={onOpenMap} /></span>}
                </li>
              );
            })}
          </ul>
        )}
        {e.mudancas.length > LIMITE && (
          <button type="button" onClick={() => setTodas(!todas)} className="mt-1.5 text-[12px] font-semibold text-omni-bordo hover:underline cursor-pointer">
            {todas ? 'Mostrar menos' : `Mostrar mais ${fmt(e.mudancas.length - LIMITE)}`}
          </button>
        )}
      </div>
    </div>
  );
};
