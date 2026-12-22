import React, { useEffect, useMemo, useState } from 'react';
import { Aviso } from '../ui/Avisos';
import { conferenciaCompleta } from '../../domain/governanca/conferenciaEmSegundoPlano';
import { Check, CircleDashed, CircleHelp, FileQuestion, TriangleAlert, X } from 'lucide-react';
import type { Artifact } from '../../types';
import { fetchGa4Combinacoes, type Ga4Combinacoes } from '../../services/governanca';
import { type ResultadoDaConferencia, type ParametroConferido, type SituacaoDaTela, type TelaConferida, type TipoDaTela } from '../../domain/governanca/assinatura';
import { Segmento } from '../ui/Botao';
import { Abas, BuscaLista, fmt, Indicador, paraBusca, Situacao, type TipoSituacao } from './GovernancaUi';
import { Skeleton } from '../Skeleton';

type Filtro = 'todas' | SituacaoDaTela | 'fora';
type Tipo = 'todos' | TipoDaTela;

export const SITUACAO: Record<SituacaoDaTela, { texto: string; tipo: TipoSituacao }> = {
  no_ar: { texto: 'No ar', tipo: 'ok' },
  parcial: { texto: 'Parcial', tipo: 'alerta' },
  sem_disparo: { texto: 'Sem disparo', tipo: 'alerta' },
  nao_confere: { texto: 'Não dá para conferir', tipo: 'neutro' },
};
export const TIPO: Record<TipoDaTela, string> = { interacao: 'Interação', visualizacao: 'Visualização' };

/**
 * Cada tela dos mapas conferida no GA4 pelo snippet: o tipo do evento (interação ou visualização)
 * e os parâmetros que identificam a tela. Os dados vêm da sincronização (combinações do GA4).
 */
export const ConferenciaPorTela: React.FC<{
  artifacts: Artifact[];
  propriedade: string;
  onOpenMap: (mapa: Artifact, telaIndice?: number) => void;
  buscaGlobal?: string;
}> = ({ artifacts, propriedade, onOpenMap, buscaGlobal = '' }) => {
  const [comb, setComb] = useState<Ga4Combinacoes | null>(null);
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(true);
  const [filtro, setFiltro] = useState<Filtro>('todas');
  const [tipo, setTipo] = useState<Tipo>('todos');
  const [busca, setBusca] = useState('');

  useEffect(() => {
    let vivo = true;
    setCarregando(true);
    setErro('');
    fetchGa4Combinacoes(propriedade)
      .then((c) => { if (vivo) setComb(c); })
      .catch((e) => { if (vivo) { setComb(null); setErro(String(e?.message || e)); } })
      .finally(() => { if (vivo) setCarregando(false); });
    return () => { vivo = false; };
  }, [propriedade]);

  // A conferência roda em segundo plano (PR 69): a tela mostra o esqueleto até ela ficar pronta
  const combs = useMemo(() => (comb ? [comb] : null), [comb]);
  const [calculo, setCalculo] = useState<{ de: unknown; r: ResultadoDaConferencia } | null>(null);
  useEffect(() => {
    if (!combs) return;
    let vivo = true;
    conferenciaCompleta(artifacts, combs).then((r) => { if (vivo) setCalculo({ de: combs, r }); }).catch(() => {});
    return () => { vivo = false; };
  }, [artifacts, combs]);
  const r: ResultadoDaConferencia = calculo && calculo.de === combs ? calculo.r : { telas: [], foraDoMapa: [], temLeitura: false, semDimensao: [] };
  const calculando = Boolean(combs) && !(calculo && calculo.de === combs);

  const doTipo = r.telas.filter((t) => tipo === 'todos' || t.tipo === tipo);
  const conta = (s: SituacaoDaTela) => doTipo.filter((t) => t.situacao === s).length;
  const termos = [paraBusca(buscaGlobal.trim()), paraBusca(busca.trim())].filter(Boolean);
  const passa = (txt: string) => termos.every((t) => paraBusca(txt).includes(t));
  const visiveis = filtro === 'fora' ? [] : doTipo
    .filter((t) => filtro === 'todas' || t.situacao === filtro)
    .filter((t) => passa(`${t.mapa.titulo} ${t.valores.location || t.valores.action || ''} ${Object.values(t.valores).join(' ')} ${SITUACAO[t.situacao].texto}`));
  const fora = r.foraDoMapa
    .filter((l) => tipo === 'todos' || (tipo === 'interacao') === /event/i.test(l.evento))
    .filter((l) => passa(`${l.evento} ${Object.values(l.valores).join(' ')}`));
  const MAX = 300;

  if (carregando || calculando) return <div className="mt-[22px] grid grid-cols-2 lg:grid-cols-5 gap-3.5">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-[108px] rounded-xl" />)}</div>;
  if (erro || !comb) {
    return (
      <Aviso tipo="atencao" className="mt-[22px]" titulo="Ainda não há as combinações das telas desta propriedade.">
        Elas chegam na próxima sincronização do GA4 e GTM: no botão Fontes, no topo, ou na automática do fim do dia.
        {erro && <span className="block mt-1 text-[12px] opacity-80">{erro}</span>}
      </Aviso>
    );
  }

  return (
    <>
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5 mt-[22px]">
        <Indicador icone={Check} rotulo="No ar" valor={fmt(conta('no_ar'))} detalhe="todos os parâmetros chegando" ativo={filtro === 'no_ar'} onClick={() => setFiltro('no_ar')} />
        <Indicador icone={TriangleAlert} rotulo="Parcial" valor={fmt(conta('parcial'))} detalhe="chega, mas algum valor não bate" alerta={conta('parcial') > 0} ativo={filtro === 'parcial'} onClick={() => setFiltro('parcial')} />
        <Indicador icone={X} rotulo="Sem disparo" valor={fmt(conta('sem_disparo'))} detalhe={`nada desta tela em ${comb.dias} dias`} ativo={filtro === 'sem_disparo'} onClick={() => setFiltro('sem_disparo')} />
        <Indicador icone={CircleHelp} rotulo="Não dá para conferir" valor={fmt(conta('nao_confere'))} detalhe="parâmetro sem dimensão no GA4" ativo={filtro === 'nao_confere'} onClick={() => setFiltro('nao_confere')} />
        <Indicador icone={FileQuestion} rotulo="Fora do mapa" valor={fmt(fora.length)} detalhe="chegam e nenhuma tela tem" alerta={fora.length > 0} ativo={filtro === 'fora'} onClick={() => setFiltro('fora')} />
      </div>
      {r.semDimensao.length > 0 && (
        <p className="mt-3 text-[12.5px] text-omni-ink-secondary">
          Sem dimensão personalizada nesta propriedade: {r.semDimensao.map((p) => <code key={p} className="mx-0.5 rounded bg-omni-mist px-1.5 py-0.5 text-[11.5px]">{p}</code>)}. Esses parâmetros não dá para conferir até serem cadastrados no GA4.
        </p>
      )}

      <div className="bg-white border border-[#E6E9EE] rounded-xl mt-[18px] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between px-[18px] py-3.5 border-b border-[#EEF0F3] gap-3">
          <div className="flex flex-wrap items-center gap-3 min-w-0">
            <p className="text-[15px] font-bold text-omni-ink shrink-0">Telas</p>
            <Segmento<Tipo> valor={tipo} onChange={setTipo} rotulo="Tipo do evento" opcoes={[
              { id: 'todos', rotulo: `Todas · ${fmt(r.telas.length)}` },
              { id: 'interacao', rotulo: `Interação · ${fmt(r.telas.filter((t) => t.tipo === 'interacao').length)}` },
              { id: 'visualizacao', rotulo: `Visualização · ${fmt(r.telas.filter((t) => t.tipo === 'visualizacao').length)}` },
            ]} />
            <BuscaLista valor={busca} onChange={setBusca} placeholder="Buscar mapa, tela ou valor" />
          </div>
          <Abas<Filtro> valor={filtro} onChange={setFiltro} opcoes={[
            { id: 'todas', rotulo: 'Todas' }, { id: 'no_ar', rotulo: 'No ar' }, { id: 'parcial', rotulo: 'Parcial' },
            { id: 'sem_disparo', rotulo: 'Sem disparo' }, { id: 'nao_confere', rotulo: 'Não dá para conferir' }, { id: 'fora', rotulo: 'Fora do mapa' },
          ]} />
        </div>

        {filtro === 'fora' ? (
          <table className="w-full text-[13px] border-collapse">
            <thead><tr className="bg-[#FAFBFC] border-b border-[#EEF0F3] text-[11.5px] font-semibold text-[#8A919C]">
              <th className="text-left px-[18px] py-2.5 w-[18%]">Evento</th><th className="text-left px-3 py-2.5">Valores que chegam</th><th className="text-right px-[18px] py-2.5 w-[140px]">Disparos · {comb.dias}d</th>
            </tr></thead>
            <tbody>
              {fora.slice(0, MAX).map((l, i) => (
                <tr key={i} className="border-b border-[#F1F3F6] last:border-0">
                  <td className="px-[18px] py-[11px] font-mono text-[12.5px] text-omni-ink">{l.evento}</td>
                  <td className="px-3 py-[11px]"><div className="flex flex-wrap gap-1.5">{Object.entries(l.valores).map(([k, v]) => <span key={k} className="font-mono text-[11.5px] rounded-md border border-[#E6E8EC] px-1.5 py-0.5">{k}: {v}</span>)}</div></td>
                  <td className="px-[18px] py-[11px] text-right tabular-nums font-semibold">{fmt(l.total)}</td>
                </tr>
              ))}
              {fora.length === 0 && <tr><td colSpan={3} className="px-[18px] py-8 text-center text-sm text-omni-muted">Toda combinação de tela que chega tem uma tela nos mapas.</td></tr>}
            </tbody>
          </table>
        ) : (
          <table className="w-full table-fixed text-[13px] border-collapse">
            <colgroup><col className="w-[24%]" /><col className="w-[15%]" /><col /><col className="w-[120px]" /><col className="w-[160px]" /></colgroup>
            <thead><tr className="bg-[#FAFBFC] border-b border-[#EEF0F3] text-[11.5px] font-semibold text-[#8A919C]">
              <th className="text-left px-[18px] py-2.5">Mapa e tela</th><th className="text-left px-3 py-2.5">Tipo</th><th className="text-left px-3 py-2.5">Parâmetros conferidos no GA4</th>
              <th className="text-right px-3 py-2.5">Disparos · {comb.dias}d</th><th className="text-left px-3 py-2.5">Situação</th>
            </tr></thead>
            <tbody>
              {visiveis.slice(0, MAX).map((t) => <LinhaTela key={t.chave} t={t} onOpen={() => onOpenMap(t.mapa, t.telaIndice)} />)}
              {visiveis.length === 0 && <tr><td colSpan={5} className="px-[18px] py-8 text-center text-sm text-omni-muted">{termos.length ? 'Nada encontrado para essa busca.' : 'Nenhuma tela nesta situação.'}</td></tr>}
            </tbody>
          </table>
        )}
        {(filtro === 'fora' ? fora.length : visiveis.length) > MAX && (
          <p className="px-[18px] py-3 text-xs text-omni-muted border-t border-[#EEF0F3]">Mostrando {fmt(MAX)} de {fmt(filtro === 'fora' ? fora.length : visiveis.length)}. Use a busca para achar o resto.</p>
        )}
        <p className="px-[18px] py-3 text-[12px] text-omni-muted border-t border-[#EEF0F3]">
          Interação = Event_Data e variações · Visualização = Screen_Data e variações · Conferidos juntos (3 ou mais): interação = element_name, action, location; visualização = screen name e path; nos dois, product, flow e index (o index confirma por último; usuário e {'{{placeholder}}'} ficam de fora) · Clique na linha para abrir a tela no mapa
        </p>
      </div>
    </>
  );
};

export const Chip: React.FC<{ p: ParametroConferido }> = ({ p }) => {
  const estilo = p.estado === 'ok' ? 'bg-[#EDF8F1] border-[#CDEBD9] text-[#1F6B44]'
    : p.estado === 'sem_dimensao' ? 'bg-[#F7F8FA] border-dashed border-[#D5D9E0] text-omni-muted'
    : 'bg-[#FDEEF1] border-[#F6D3D9] text-omni-bordo';
  const texto = p.estado === 'ok' ? `${p.parametro}: ${p.esperado}`
    : p.estado === 'sem_dimensao' ? `${p.parametro} · sem dimensão`
    : p.estado === 'diferente' ? `${p.parametro}: ${p.esperado} · chega "${p.recebido}"`
    : `${p.parametro}: ${p.esperado}`;
  const Icone = p.estado === 'ok' ? Check : p.estado === 'sem_dimensao' ? CircleDashed : X;
  return (
    <span title={texto} className={`inline-flex items-center gap-1 max-w-full font-mono text-[11.5px] rounded-md border px-1.5 py-0.5 ${estilo}`}>
      <Icone className="w-3 h-3 shrink-0" aria-label={p.estado === 'ok' ? 'confere' : p.estado === 'sem_dimensao' ? 'sem dimensão' : 'não confere'} />
      <span className="truncate">{texto}</span>
    </span>
  );
};

const LinhaTela: React.FC<{ t: TelaConferida; onOpen: () => void }> = ({ t, onOpen }) => {
  const s = SITUACAO[t.situacao];
  return (
    <tr className="border-b border-[#F1F3F6] last:border-0 hover:bg-omni-mist cursor-pointer" onClick={onOpen}>
      <td className="px-[18px] py-[11px] min-w-0">
        <span className="block font-semibold text-omni-bordo truncate">{t.mapa.titulo}</span>
        <span className="block text-[12px] text-omni-muted truncate">Tela {t.telaIndice + 1}{t.valores.location || t.valores.action ? ` · ${t.valores.location || t.valores.action}` : ''}</span>
      </td>
      <td className="px-3 py-[11px] min-w-0">
        <span className={`inline-block text-[12px] rounded-full px-2 py-0.5 ${t.tipo === 'interacao' ? 'bg-[#EEF4FF] text-[#1D4ED8]' : 'bg-[#F3EEFF] text-[#6D28D9]'}`}>{TIPO[t.tipo]}</span>
        <span className="block font-mono text-[11px] text-omni-muted mt-1 truncate">
          {t.eventoRecebido && t.eventoRecebido !== t.eventoNoMapa ? `${t.eventoNoMapa} → chega "${t.eventoRecebido}"` : t.eventoNoMapa}
        </span>
        {t.avisoIndex && <span className="block text-[11px] text-[#B45309] mt-0.5">{t.avisoIndex}</span>}
      </td>
      <td className="px-3 py-[11px] min-w-0">
        <div className="flex flex-wrap gap-1.5">
          {t.parametros.length ? t.parametros.map((p) => <Chip key={p.parametro} p={p} />) : <span className="text-[12px] text-omni-muted">sem parâmetros de identificação no snippet</span>}
        </div>
      </td>
      <td className="px-3 py-[11px] text-right tabular-nums font-semibold">{t.situacao === 'no_ar' || t.situacao === 'parcial' ? fmt(t.total) : <span className="text-[#A0A6B0]">{t.situacao === 'sem_disparo' ? '0' : '—'}</span>}</td>
      <td className="px-3 py-[11px]"><Situacao tipo={s.tipo}>{s.texto}</Situacao></td>
    </tr>
  );
};
