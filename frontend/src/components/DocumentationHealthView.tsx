import React, { useMemo, useState } from 'react';
import { CabecalhoDestino, useNoDestino } from './navegacao/CabecalhoDestino';
import { Archive, CheckCircle2, HelpCircle, PauseCircle, Wrench, X } from 'lucide-react';
import { Artifact } from '../types';
import {
  analyzeDocumentationHealth,
  formatAge,
  HealthGroup,
  HealthKind,
  HEALTH_KIND_LABEL,
} from '../domain/health/documentationHealth';
import { STATUS_CONFIGS } from '../domain/status';
import { tituloDe, useOrdenacao } from './TabelaOrdenavel';
import { Segmento, classeBotao } from './ui/Botao';

interface Props {
  artifacts: Artifact[];
  /** Limites e produto vêm do botão Filtros, no topo */
  staleDays: number;
  wasteDays: number;
  product: string;
  /** Abre o detalhe do mapa, com a situação dele (mostrada no resumo do detalhe) */
  onOpenMap: (map: Artifact, target?: { screenId?: string; snippetIndex?: number }, situations?: { label: string; hex: string }[]) => void;
  /** Abre os mapas em Cards (mesmo clique dos Insights) */
  onDrillDown: (label: string, ids: string[], target: 'cards' | 'inventario') => void;
}

const fmt = (n: number) => n.toLocaleString('pt-BR');
const pct = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 100) : 0);
const NEUTRAL_BAR = '#64748b';

/** Cor de cada situação: desperdício e correção usam as cores dos status de origem */
/**
 * Situações da Saúde com ícone e cor neutra (PR 73): as cores dos status das telas (amarelo, vermelho, verde)
 * ficam só para os status, para ninguém confundir "Desperdício" com "Novo" ou "Correção esquecida" com "Correção".
 */
const KIND_ICONE: Record<HealthKind | 'EM_DIA', React.ComponentType<{ className?: string }>> = {
  EM_DIA: CheckCircle2, DESPERDICIO: Archive, CORRECAO_ESQUECIDA: Wrench, PARADO: PauseCircle,
};
const SITUACAO_NEUTRA = '#6B7280';
const IconeSituacao: React.FC<{ kind: HealthKind | 'EM_DIA'; className?: string }> = ({ kind, className = 'w-4 h-4' }) => {
  const I = KIND_ICONE[kind];
  return <I className={`${className} shrink-0 text-omni-ink-secondary`} />;
};
const KIND_HEX: Record<HealthKind, string> = {
  DESPERDICIO: STATUS_CONFIGS.NOVO.hex,
  CORRECAO_ESQUECIDA: STATUS_CONFIGS['CORREÇÃO'].hex,
  PARADO: NEUTRAL_BAR,
};

export const DocumentationHealthView: React.FC<Props> = ({ artifacts, staleDays, wasteDays, product, onOpenMap, onDrillDown }) => {
  const [showHelp, setShowHelp] = useState(false);
  const noDestino = useNoDestino('saude');
  const [groupBy, setGroupBy] = useState<'produto' | 'responsavel'>('responsavel');
  const [kindFilter, setKindFilter] = useState<HealthKind | 'TODOS'>('TODOS');
  const [showAll, setShowAll] = useState(false);

  const scoped = useMemo(
    () => (product ? (artifacts || []).filter((a) => String(a.produto || '').trim() === product) : artifacts),
    [artifacts, product]
  );
  const report = useMemo(
    () => analyzeDocumentationHealth(scoped, { staleDays, wasteDays: Math.max(wasteDays, staleDays) }),
    [scoped, staleDays, wasteDays]
  );


  const [dono, setDono] = useState<string | null>(null);
  // Fila: o mais grave primeiro (desperdício, correção esquecida, parado) e, dentro, o mais antigo
  const GRAVIDADE: Record<HealthKind, number> = { DESPERDICIO: 0, CORRECAO_ESQUECIDA: 1, PARADO: 2 };
  const daSituacao = useMemo(() => (kindFilter === 'TODOS' ? report.items : report.items.filter((i) => i.kind === kindFilter))
    .slice().sort((a, b) => GRAVIDADE[a.kind] - GRAVIDADE[b.kind] || b.days - a.days), [report, kindFilter]); // eslint-disable-line react-hooks/exhaustive-deps
  const chaveDono = (i: { produto: string; responsavel: string }) => (groupBy === 'produto' ? i.produto : i.responsavel);
  const listAll = dono ? daSituacao.filter((i) => chaveDono(i) === dono) : daSituacao;
  const ranking = useMemo(() => {
    const m = new Map<string, { nome: string; mapas: number; telas: number }>();
    for (const i of daSituacao) {
      const k = chaveDono(i) || 'Sem responsável';
      const g = m.get(k) || { nome: k, mapas: 0, telas: 0 };
      g.mapas += 1; g.telas += (i.novo || 0) + (i.correcao || 0);
      m.set(k, g);
    }
    return [...m.values()].sort((a, b) => b.mapas - a.mapas || b.telas - a.telas);
  }, [daSituacao, groupBy]); // eslint-disable-line react-hooks/exhaustive-deps
  const emDia = Math.max(0, report.evaluated - report.items.length);
  const partes = [
    { id: 'EM_DIA', titulo: 'Em dia', n: emDia, cor: STATUS_CONFIGS.VALIDADO.hex, detalhe: 'nada a fazer' },
    { id: 'DESPERDICIO', titulo: 'Desperdício', n: report.byKind.DESPERDICIO.ids.length, cor: KIND_HEX.DESPERDICIO, detalhe: `${fmt(report.wasteScreens)} telas nunca validadas` },
    { id: 'CORRECAO_ESQUECIDA', titulo: 'Correção esquecida', n: report.byKind.CORRECAO_ESQUECIDA.ids.length, cor: KIND_HEX.CORRECAO_ESQUECIDA, detalhe: `${fmt(report.byKind.CORRECAO_ESQUECIDA.screens)} telas paradas em correção` },
    { id: 'PARADO', titulo: 'Parado', n: report.byKind.PARADO.ids.length, cor: KIND_HEX.PARADO, detalhe: `${fmt(report.byKind.PARADO.screens)} telas em Novo sem andar` },
  ];
  // Ordenar clicando no título da coluna (vale para a lista inteira, antes do "ver todos")
  const ordem = useOrdenacao(listAll, {
    mapa: (i) => i.title, produto: (i) => i.produto, responsavel: (i) => i.responsavel, dias: (i) => i.days,
    telas: (i) => i.totalScreens, pendentes: (i) => (i.novo || 0) + (i.correcao || 0), situacao: (i) => HEALTH_KIND_LABEL[i.kind],
  });
  const titulo = tituloDe(ordem);
  const list = showAll ? ordem.ordenada : ordem.ordenada.slice(0, 25);


  return (
    <div className="space-y-6 pb-16">
      {/* Cabeçalho com "Como funciona" */}
      <div className={noDestino ? "" : "max-w-3xl pt-6"}>
        {noDestino ? (
          <CabecalhoDestino extra={(
          <button
            type="button"
            onClick={() => setShowHelp((v) => !v)}
            aria-expanded={showHelp}
            aria-label="Como funciona"
            title="Como funciona"
            className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
              showHelp ? 'bg-omni-bordo/10 text-omni-bordo' : 'text-omni-muted hover:text-omni-bordo hover:bg-omni-mist'
            }`}
          >
            <HelpCircle className="w-[18px] h-[18px]" />
          </button>
          )} subtitulo={product ? `Mapas de ${product} que pararam no meio do caminho: sem atualização há muito tempo e com telas que ainda não foram validadas.` : undefined} />
        ) : (<>
        <nav aria-label="Caminho" className="text-xs text-omni-muted font-ui mb-1.5">Governança › Documentação</nav>
        <div className="flex items-center gap-2">
          <h2 className="text-[26px] font-heading font-bold tracking-[-0.02em] text-omni-ink leading-tight">
            Saúde dos mapas{product ? `: ${product}` : ''}
          </h2>
          <button
            type="button"
            onClick={() => setShowHelp((v) => !v)}
            aria-expanded={showHelp}
            aria-label="Como funciona"
            title="Como funciona"
            className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
              showHelp ? 'bg-omni-bordo/10 text-omni-bordo' : 'text-omni-muted hover:text-omni-bordo hover:bg-omni-mist'
            }`}
          >
            <HelpCircle className="w-[18px] h-[18px]" />
          </button>
        </div>
        <p className="text-sm text-omni-ink-secondary mt-1 leading-relaxed">
          Mapas que pararam no meio do caminho: sem atualização há muito tempo e com telas que ainda não foram validadas.
        </p>

        </>)}
        {showHelp && (
          <div className="relative mt-3 rounded-xl border border-omni-line bg-white p-4 pr-10 text-sm text-omni-ink-secondary leading-relaxed space-y-2">
            <button
              type="button"
              onClick={() => setShowHelp(false)}
              aria-label="Fechar explicação"
              className="absolute top-3 right-3 p-1 rounded-md text-omni-muted hover:text-omni-ink cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            <p className="font-semibold text-omni-ink">Como funciona</p>
            <p>
              Para cada mapa, o OMNI olha o status das telas e a data da última atualização no Confluence. Cada mapa entra numa só
              situação, a mais grave:
            </p>
            <ul className="space-y-1.5">
              <li className="flex gap-2">
                <IconeSituacao kind="DESPERDICIO" className="mt-0.5 w-4 h-4" />
                <span>
                  <strong className="text-omni-ink">Desperdício:</strong> nenhuma tela validada, as pendentes só em Novo, e sem atualização há mais de{' '}
                  {wasteDays >= 365 ? `${wasteDays / 365 === 1 ? '1 ano' : `${wasteDays / 365} anos`}` : `${wasteDays} dias`}. O mapa foi
                  pedido e criado, mas a homologação nunca aconteceu.
                </span>
              </li>
              <li className="flex gap-2">
                <IconeSituacao kind="CORRECAO_ESQUECIDA" className="mt-0.5 w-4 h-4" />
                <span>
                  <strong className="text-omni-ink">Correção esquecida:</strong> tem telas em Correção e está sem atualização há mais de{' '}
                  {staleDays} dias. Um problema foi apontado e ninguém voltou para resolver.
                </span>
              </li>
              <li className="flex gap-2">
                <IconeSituacao kind="PARADO" className="mt-0.5 w-4 h-4" />
                <span>
                  <strong className="text-omni-ink">Parado:</strong> tem telas em Novo e está sem atualização há mais de {staleDays} dias,
                  mas não chegou a desperdício: ou a homologação começou e ficou pela metade, ou o mapa ainda não passou do limite de
                  desperdício.
                </span>
              </li>
            </ul>
            <p>
              Mapas atualizados recentemente ou 100% validados não aparecem. Os limites de tempo e o produto mudam no botão{' '}
              <strong className="text-omni-ink">Filtros</strong>, no canto de cima.
            </p>
          </div>
        )}
      </div>

      {/* Situação de todos os mapas avaliados, numa barra só: cada parte filtra a fila abaixo */}
      <section className="panel p-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[13px] font-medium text-omni-ink-secondary">Mapas em dia</p>
            <p className="mt-0.5 flex items-baseline gap-2">
              <span className="kpi-number text-[40px] leading-none font-bold text-omni-ink tabular-nums">{pct(emDia, report.evaluated)}%</span>
              <span className="text-[13px] text-omni-ink-secondary">{fmt(emDia)} de {fmt(report.evaluated)} mapas com telas</span>
            </p>
          </div>
          <p className="text-[12.5px] text-omni-muted max-w-[420px] sm:text-right">
            Em dia: atualizado nos últimos {staleDays} dias ou com todas as telas validadas. Clique numa situação para ver os mapas.
          </p>
        </div>
        <div className="mt-4 grid grid-cols-2 lg:grid-cols-4 gap-2">
          {partes.map((p) => {
            const ativa = p.id !== 'EM_DIA' && kindFilter === p.id;
            return (
              <button key={p.id} type="button" disabled={p.id === 'EM_DIA' || p.n === 0}
                onClick={() => { setKindFilter(ativa ? 'TODOS' : (p.id as HealthKind)); setShowAll(false); }}
                aria-pressed={ativa}
                className={`text-left rounded-xl px-3.5 py-3 transition-colors ${ativa ? 'bg-[#FFF1F3] ring-1 ring-inset ring-[#A30B2B]/40' : 'bg-[rgba(118,118,128,0.06)] hover:bg-[rgba(118,118,128,0.12)]'} ${p.id === 'EM_DIA' || p.n === 0 ? 'cursor-default hover:bg-[rgba(118,118,128,0.06)]' : 'cursor-pointer'}`}>
                <span className="flex items-center gap-1.5 text-[12.5px] font-semibold text-omni-ink">
                  <IconeSituacao kind={p.id as HealthKind | 'EM_DIA'} />{p.titulo}
                </span>
                <span className="mt-1 block text-[22px] font-bold text-omni-ink tabular-nums leading-tight">{fmt(p.n)}</span>
                <span className="block text-[11.5px] text-omni-muted leading-snug">{p.detalhe}</span>
              </button>
            );
          })}
        </div>
        {report.withoutDate > 0 && (
          <p className="mt-3 text-[11.5px] text-omni-muted">{fmt(report.withoutDate)} mapas sem data de atualização ficaram de fora.</p>
        )}
      </section>

      {/* Fila de revisão + quem precisa agir */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <section className="panel p-6 xl:col-span-8 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-heading font-bold text-omni-ink">Fila de revisão</h3>
              <p className="text-[12.5px] text-omni-muted mt-0.5">O mais grave e mais antigo primeiro. Clique no mapa para ver as telas.</p>
            </div>
            {(kindFilter !== 'TODOS' || dono) && (
              <div className="flex flex-wrap items-center gap-1.5">
                {kindFilter !== 'TODOS' && (
                  <span className="inline-flex items-center gap-1 h-7 pl-2.5 pr-1 rounded-full bg-[#FFF1F3] text-[12px] font-medium text-[#8E0B26] ring-1 ring-inset ring-[#A30B2B]/25">
                    {HEALTH_KIND_LABEL[kindFilter]}
                    <button type="button" onClick={() => setKindFilter('TODOS')} aria-label="Tirar filtro de situação" className="w-5 h-5 rounded-full flex items-center justify-center hover:bg-[#A30B2B]/10 cursor-pointer"><X className="w-3 h-3" /></button>
                  </span>
                )}
                {dono && (
                  <span className="inline-flex items-center gap-1 h-7 pl-2.5 pr-1 rounded-full bg-[#FFF1F3] text-[12px] font-medium text-[#8E0B26] ring-1 ring-inset ring-[#A30B2B]/25 max-w-[240px]">
                    <span className="truncate">{groupBy === 'produto' ? 'Produto' : 'Responsável'}: {dono}</span>
                    <button type="button" onClick={() => setDono(null)} aria-label="Tirar filtro" className="w-5 h-5 rounded-full flex items-center justify-center hover:bg-[#A30B2B]/10 cursor-pointer"><X className="w-3 h-3" /></button>
                  </span>
                )}
              </div>
            )}
          </div>

          {list.length === 0 ? (
            <p className="text-sm text-omni-muted py-10 text-center">Nenhum mapa para revisar com esses filtros.</p>
          ) : (
            <div className="mt-4 overflow-x-auto -mx-2">
              <table className="w-full text-[12.5px]">
                <thead>
                  <tr className="text-left text-omni-muted border-b border-omni-line">
                    {titulo('situacao', 'Situação', { className: 'font-medium py-2 px-2' })}
                    {titulo('mapa', 'Mapa', { className: 'font-medium py-2 px-2' })}
                    {titulo('responsavel', 'Responsável', { className: 'font-medium py-2 px-2' })}
                    {titulo('dias', 'Sem atualizar', { className: 'font-medium py-2 px-2 whitespace-nowrap' })}
                    {titulo('pendentes', 'Telas pendentes', { className: 'font-medium py-2 px-2 whitespace-nowrap text-right', direita: true })}
                  </tr>
                </thead>
                <tbody>
                  {list.map((it) => (
                    <tr key={it.id}
                      onClick={() => onOpenMap(it.artifact, undefined, [{ label: HEALTH_KIND_LABEL[it.kind], hex: SITUACAO_NEUTRA }])}
                      className="border-b border-omni-line-subtle hover:bg-[#FAFAFB] cursor-pointer group">
                      <td className="py-2.5 px-2 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-omni-ink-secondary">
                          <IconeSituacao kind={it.kind} className="w-3.5 h-3.5" />
                          {HEALTH_KIND_LABEL[it.kind]}
                        </span>
                      </td>
                      <td className="py-2.5 px-2 max-w-[320px]">
                        <span className="block truncate font-medium text-omni-ink group-hover:text-[#A30B2B]" title={it.title}>{it.title}</span>
                        <span className="block truncate text-[11.5px] text-omni-muted">{it.produto}{it.subproduto && it.subproduto !== '—' ? ` · ${it.subproduto}` : ''}</span>
                      </td>
                      <td className="py-2.5 px-2 text-omni-ink-secondary max-w-[160px]"><span className="block truncate" title={it.responsavel}>{it.responsavel}</span></td>
                      <td className={`py-2.5 px-2 whitespace-nowrap tabular-nums ${it.days >= 365 ? 'font-semibold text-[#B45309]' : 'text-omni-ink-secondary'}`}>{formatAge(it.days)}</td>
                      <td className="py-2.5 px-2 text-right whitespace-nowrap tabular-nums text-omni-ink-secondary">
                        {fmt((it.novo || 0) + (it.correcao || 0))} de {fmt(it.totalScreens)}
                        <span className="block text-[11px] text-omni-muted">{[it.correcao ? `${fmt(it.correcao)} correção` : '', it.novo ? `${fmt(it.novo)} novo` : ''].filter(Boolean).join(' · ')}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {listAll.length > 25 && (
            <button type="button" onClick={() => setShowAll((v) => !v)} className={`${classeBotao('discreto')} mt-3`}>
              {showAll ? 'Mostrar só os 25 primeiros' : `Mostrar todos (${fmt(listAll.length)})`}
            </button>
          )}
        </section>

        <section className="panel p-6 xl:col-span-4 min-w-0 self-start">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-base font-heading font-bold text-omni-ink">Quem precisa agir</h3>
            <Segmento<'produto' | 'responsavel'> rotulo="Agrupar por" valor={groupBy} onChange={(v) => { setGroupBy(v); setDono(null); }}
              opcoes={[{ id: 'responsavel', rotulo: 'Pessoa' }, { id: 'produto', rotulo: 'Produto' }]} />
          </div>
          <p className="text-[12.5px] text-omni-muted mt-1">Mapas na fila {kindFilter === 'TODOS' ? '' : `(${HEALTH_KIND_LABEL[kindFilter].toLowerCase()}) `}por {groupBy === 'produto' ? 'produto' : 'responsável'}. Clique para filtrar a fila.</p>
          <ul className="mt-3 space-y-0.5">
            {ranking.slice(0, 12).map((g, i) => {
              const ativo = dono === g.nome;
              return (
                <li key={g.nome}>
                  <button type="button" onClick={() => { setDono(ativo ? null : g.nome); setShowAll(false); }} aria-pressed={ativo}
                    className={`w-full flex items-center gap-3 px-2.5 py-2 rounded-lg text-left cursor-pointer ${ativo ? 'bg-[#FFF1F3]' : 'hover:bg-[rgba(118,118,128,0.08)]'}`}>
                    <span className="w-5 text-[11.5px] text-omni-muted tabular-nums">{i + 1}</span>
                    <span className={`flex-1 min-w-0 truncate text-[13px] ${ativo ? 'font-semibold text-[#8E0B26]' : 'text-omni-ink'}`}>{g.nome}</span>
                    <span className="text-[13px] font-semibold text-omni-ink tabular-nums">{fmt(g.mapas)}</span>
                    <span className="w-[74px] text-right text-[11.5px] text-omni-muted tabular-nums">{fmt(g.telas)} telas</span>
                  </button>
                </li>
              );
            })}
            {ranking.length === 0 && <li className="py-6 text-center text-[13px] text-omni-muted">Ninguém com mapa na fila.</li>}
          </ul>
        </section>
      </div>
    </div>
  );
};
