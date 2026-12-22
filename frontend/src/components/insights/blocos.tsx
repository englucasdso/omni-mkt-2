import React, { useState } from 'react';
import {
  ArrowUpRight, BarChart3, BookOpen, ChevronRight, FileText, FileWarning, GitCompareArrows, Radio, RefreshCcw, SpellCheck, Tag, TrendingDown, Wrench,
} from 'lucide-react';
import type { ControlledDoc } from '../../domain/documentos/status';
import type { FotoInsights, PainelMapas, ProdutoPainel } from '../../domain/insights/painel';
import { fimDeCadaMes, nomeDoMes, pct } from '../../domain/insights/painel';
import type { LevantamentoCtas } from '../../domain/parametros/valores';
import { OFFICIAL_STATUSES, STATUS_CONFIGS, type OfficialStatus } from '../../utils/statusUtils';
import { Botao } from '../ui/Botao';
import { Anel, COR_MARCA, COR_PROGRESSO, COR_QUEDA, curto, GraficoLinhas, LinhaPequena, Rosca, Variacao, type SerieLinha } from './graficos';
import type { PainelGovernanca } from './usePainelGovernanca';

const fmt = (n: number) => n.toLocaleString('pt-BR');
const plural = (n: number, um: string, varios: string) => `${fmt(n)} ${n === 1 ? um : varios}`;

/* ---------------- Peças comuns ---------------- */

export const Cartao: React.FC<{ titulo?: string; dica?: string; acao?: React.ReactNode; className?: string; children: React.ReactNode }> = ({ titulo, dica, acao, className = '', children }) => (
  <section className={`bg-white border border-[#E6E9EE] rounded-2xl p-5 sm:p-6 min-w-0 ${className}`}>
    {(titulo || acao) && (
      <div className="flex items-start justify-between gap-3 mb-4">
        <div className="min-w-0">
          {titulo && <h3 className="text-base font-heading font-bold text-omni-ink">{titulo}</h3>}
          {dica && <p className="text-[12.5px] text-omni-muted mt-0.5">{dica}</p>}
        </div>
        {acao}
      </div>
    )}
    {children}
  </section>
);

/** Quando uma fonte não está disponível: o que falta e para onde ir. */
const SemFonte: React.FC<{ texto: string; botao?: string; onClick?: () => void }> = ({ texto, botao, onClick }) => (
  <div className="rounded-xl border border-dashed border-[#D5D9E0] bg-[#FAFBFC] px-4 py-6 text-center">
    <p className="text-[13px] text-omni-ink-secondary max-w-sm mx-auto">{texto}</p>
    {botao && onClick && <div className="mt-3 flex justify-center"><Botao onClick={onClick}>{botao}</Botao></div>}
  </div>
);

/** Texto do resumo com **negrito**. */
const ComNegrito: React.FC<{ texto: string }> = ({ texto }) => (
  <>{texto.split(/(\*\*[^*]+\*\*)/g).map((p, i) => (p.startsWith('**') ? <b key={i} className="font-bold">{p.slice(2, -2)}</b> : <React.Fragment key={i}>{p}</React.Fragment>))}</>
);

/* ---------------- Resumo ---------------- */

export const BlocoResumo: React.FC<{ texto: string; mes: string; produto?: string }> = ({ texto, mes, produto }) => (
  <section className="bg-white border border-[#E6E9EE] border-l-4 rounded-2xl px-6 py-5 sm:px-7 sm:py-6" style={{ borderLeftColor: COR_MARCA }}>
    <p className="text-[12.5px] font-semibold text-omni-muted">Resumo de {mes}{produto ? ` · ${produto}` : ''}</p>
    <p className="text-[18px] sm:text-[19px] leading-[1.55] text-omni-ink mt-2 max-w-[1050px] tracking-[-0.005em]"><ComNegrito texto={texto} /></p>
  </section>
);

/* ---------------- Indicadores ---------------- */

export interface Indicador {
  chave: string;
  titulo: string;
  valor: number | null;
  detalhe: string;
  variacao: number | null;
  serie: number[];
  /** Sem a fonte: texto e para onde ir */
  semFonte?: { texto: string; botao: string; onClick: () => void };
  onClick?: () => void;
}

export const BlocoIndicadores: React.FC<{ itens: Indicador[] }> = ({ itens }) => (
  <div className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(250px,1fr))]">
    {itens.map((k) => (
      <section key={k.chave} className="bg-white border border-[#E6E9EE] rounded-2xl p-5 flex flex-col min-w-0">
        <button type="button" onClick={k.onClick} disabled={!k.onClick} className="flex items-center gap-3.5 text-left enabled:cursor-pointer group">
          <Anel valor={k.valor} rotulo={k.titulo} />
          <span className="text-[14px] font-semibold text-omni-ink group-enabled:group-hover:text-omni-bordo">{k.titulo}</span>
        </button>
        {k.semFonte ? (
          <div className="mt-3 flex-1 flex flex-col justify-between gap-3">
            <p className="text-[12.5px] text-omni-ink-secondary leading-snug">{k.semFonte.texto}</p>
            <div><Botao onClick={k.semFonte.onClick}>{k.semFonte.botao}</Botao></div>
          </div>
        ) : (
          <>
            <p className="text-[12.5px] text-omni-ink-secondary mt-3 leading-snug flex-1">{k.detalhe}</p>
            <div className="flex items-end justify-between gap-2 mt-3 pt-3 border-t border-[#F0F2F5] min-h-[46px]">
              <Variacao valor={k.variacao} />
              <LinhaPequena valores={k.serie} />
            </div>
          </>
        )}
      </section>
    ))}
  </div>
);

/* ---------------- Onde agir primeiro ---------------- */

export type FonteAcao = 'Confluence' | 'GA4' | 'Tag Manager' | 'Documentos';
export interface Acao {
  chave: string;
  icone: 'correcao' | 'legado' | 'tag' | 'evento' | 'queda' | 'documento' | 'divergente' | 'digitacao' | 'semtelas';
  valor: number;
  texto: string;
  detalhe: string;
  fonte: FonteAcao;
  ir: () => void;
}

const ICONES_ACAO = {
  correcao: Wrench, legado: RefreshCcw, tag: Tag, evento: Radio, queda: TrendingDown, documento: FileText,
  divergente: GitCompareArrows, digitacao: SpellCheck, semtelas: FileWarning,
};
const ICONES_FONTE: Record<FonteAcao, React.ComponentType<{ className?: string }>> = { Confluence: BookOpen, GA4: BarChart3, 'Tag Manager': Tag, Documentos: FileText };

export const FonteChip: React.FC<{ fonte: FonteAcao }> = ({ fonte }) => {
  const Icone = ICONES_FONTE[fonte];
  return (
    <span className="inline-flex items-center gap-1.5 text-[11.5px] text-omni-ink-secondary bg-[#F1F3F6] rounded-full px-2.5 py-1 whitespace-nowrap">
      <Icone className="w-3 h-3" />{fonte}
    </span>
  );
};

export const BlocoOndeAgir: React.FC<{ acoes: Acao[] }> = ({ acoes }) => (
  <Cartao titulo="Onde agir primeiro" dica="Do que mais pesa para o que menos pesa, juntando todas as fontes." className="h-full">
    {acoes.length === 0 ? (
      <p className="text-sm text-omni-muted py-6 text-center">Nada pedindo ação agora.</p>
    ) : (
      <ol>
        {acoes.map((a, i) => {
          const Icone = ICONES_ACAO[a.icone];
          const urgente = i < 3;
          return (
            <li key={a.chave} className="border-t border-[#F0F2F5]">
              <button type="button" onClick={a.ir} className="w-full flex items-center gap-3 py-3 text-left cursor-pointer group">
                <span className="w-4 text-[12px] font-semibold text-[#9AA1AD] tabular-nums">{i + 1}</span>
                <span className={`w-8 h-8 rounded-[9px] flex items-center justify-center shrink-0 ${urgente ? 'bg-[#FFF4E5] text-[#B45309]' : 'bg-[#F1F3F6] text-omni-ink-secondary'}`}>
                  <Icone className="w-[17px] h-[17px]" />
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-[14px] text-omni-ink group-hover:text-omni-bordo"><b className="text-[15px]">{fmt(a.valor)}</b> {a.texto}</span>
                  <span className="block text-[12px] text-omni-muted truncate">{a.detalhe}</span>
                </span>
                <span className="hidden sm:inline-flex"><FonteChip fonte={a.fonte} /></span>
                <ChevronRight className="w-4 h-4 text-[#9AA1AD] shrink-0" />
              </button>
            </li>
          );
        })}
      </ol>
    )}
  </Cartao>
);

/* ---------------- Status das telas ---------------- */

export const BlocoStatus: React.FC<{ mapas: PainelMapas; abrir: (rotulo: string, ids: string[]) => void }> = ({ mapas, abrir }) => {
  const sit = [
    { rotulo: 'homologados', ids: mapas.homologados, titulo: 'Mapas homologados' },
    { rotulo: 'parciais', ids: mapas.parciais, titulo: 'Mapas parcialmente homologados' },
    { rotulo: 'sem nenhuma tela validada', ids: mapas.naoHomologados, titulo: 'Mapas sem nenhuma tela validada' },
  ];
  return (
    <Cartao titulo="Status das telas" dica="As cores das etiquetas dos mapas. Clique para ver os mapas." className="h-full">
      <Rosca centro={fmt(mapas.totalTelas)} subcentro="telas"
        fatias={OFFICIAL_STATUSES.map((s: OfficialStatus) => ({
          chave: s, rotulo: STATUS_CONFIGS[s].label, valor: mapas.status[s], cor: STATUS_CONFIGS[s].hex,
          onClick: () => abrir(`Mapas com telas em ${STATUS_CONFIGS[s].label}`, mapas.mapasPorStatus[s]),
        }))} />
      <div className="mt-5 pt-4 border-t border-[#F0F2F5]">
        <p className="text-[13px] font-semibold text-omni-ink mb-2.5">Mapas por situação</p>
        <div className="grid grid-cols-3 gap-2.5">
          {sit.map((s) => (
            <button key={s.rotulo} type="button" onClick={() => abrir(s.titulo, s.ids)} disabled={!s.ids.length}
              className="text-left rounded-xl bg-[#F7F8FA] px-3 py-3 enabled:hover:bg-[#F1F3F6] enabled:cursor-pointer">
              <b className="block text-[22px] text-omni-ink tabular-nums">{fmt(s.ids.length)}</b>
              <span className="text-[12px] text-omni-muted leading-tight block">{s.rotulo}</span>
            </button>
          ))}
        </div>
      </div>
    </Cartao>
  );
};

/* ---------------- Placar por produto ---------------- */

const AnelRotulado: React.FC<{ valor: number | null; rotulo: string; dica?: string }> = ({ valor, rotulo, dica }) => (
  <div className="text-center min-w-0" title={dica}>
    <Anel valor={valor} tamanho={56} espessura={6} rotulo={rotulo} fonte={12.5} />
    <p className="text-[11.5px] text-omni-muted mt-1.5 leading-tight">{rotulo}</p>
  </div>
);

export const BlocoPlacar: React.FC<{
  produtos: ProdutoPainel[];
  variacaoDe: (produto: string) => number | null;
  comGa4: boolean;
  abrir: (rotulo: string, ids: string[]) => void;
}> = ({ produtos, variacaoDe, comGa4, abrir }) => {
  const [todos, setTodos] = useState(false);
  const lista = todos ? produtos : produtos.slice(0, 6);
  if (!produtos.length) return <Cartao><p className="text-sm text-omni-muted">Nenhum mapa para mostrar.</p></Cartao>;
  return (
    <div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {lista.map((p) => (
          <section key={p.nome} className="bg-white border border-[#E6E9EE] rounded-2xl p-5 min-w-0">
            <div className="flex items-baseline justify-between gap-3">
              <button type="button" onClick={() => abrir(`Mapas de ${p.nome}`, p.ids)} className="text-[18px] font-heading font-bold text-omni-ink hover:text-omni-bordo cursor-pointer truncate">{p.nome}</button>
              <span className="text-[12.5px] text-omni-muted shrink-0">{plural(p.mapas, 'mapa', 'mapas')} · {plural(p.telas, 'tela', 'telas')}</span>
            </div>
            <div className="grid grid-cols-4 gap-2 mt-4">
              <AnelRotulado valor={p.telas ? p.homologacao : null} rotulo="Homologação" dica="Telas validadas sobre o total de telas" />
              <AnelRotulado valor={p.mapas ? p.mapasHomologados : null} rotulo="Mapas 100%" dica="Mapas com todas as telas validadas" />
              <AnelRotulado valor={p.migracaoGa4} rotulo="Em GA4" dica="Mapas só em GA4 sobre os mapas com mensuração reconhecida" />
              <AnelRotulado valor={p.eventosNoAr} rotulo="Eventos no ar" dica={comGa4 ? 'Telas GA4 cujo evento está chegando no GA4' : 'Precisa da leitura do GA4 (Governança)'} />
            </div>
            <div className="flex items-center justify-between gap-3 mt-4 pt-3 border-t border-[#F0F2F5] text-[12.5px]">
              {p.correcao > 0 ? (
                <button type="button" onClick={() => abrir(`Mapas de ${p.nome} com telas em correção`, p.correcaoIds)} className="text-omni-ink hover:text-omni-bordo cursor-pointer">
                  <b className="text-[#B45309]">{fmt(p.correcao)}</b> {p.correcao === 1 ? 'tela' : 'telas'} em correção
                </button>
              ) : <span className="text-omni-muted">Nenhuma tela em correção</span>}
              <span className="flex items-center gap-1.5 text-omni-ink-secondary">homologação <Variacao valor={variacaoDe(p.nome)} sufixo=" no mês" semHistorico="sem histórico ainda" /></span>
            </div>
          </section>
        ))}
      </div>
      {produtos.length > 6 && (
        <div className="flex justify-center mt-4">
          <Botao onClick={() => setTodos((v) => !v)}>{todos ? 'Mostrar menos' : `Ver os ${produtos.length} produtos`}</Botao>
        </div>
      )}
    </div>
  );
};

/* ---------------- Tendência ---------------- */

const dataCurta = (iso: string) => {
  const [, m, d] = iso.split('-').map(Number);
  return `${d} ${nomeDoMes(`2000-${String(m).padStart(2, '0')}-01`)}`;
};

export const BlocoEvolucao: React.FC<{ historico: FotoInsights[]; semCartao?: boolean }> = ({ historico, semCartao }) => {
  const meses = fimDeCadaMes(historico, 6);
  const porMes = meses.length >= 2;
  const pontos = porMes ? meses : historico.slice(-30);
  const temTags = pontos.some((f) => typeof f.tagsDocumentadas === 'number');
  const series: SerieLinha[] = [
    { nome: 'Homologação', valores: pontos.map((f) => f.homologacao), cor: COR_PROGRESSO },
    { nome: 'Mapas em GA4', valores: pontos.map((f) => f.migracaoGa4), cor: '#1A1D24' },
    ...(temTags ? [{ nome: 'Tags documentadas', valores: pontos.map((f) => f.tagsDocumentadas), cor: '#A8AEB8' }] : []),
  ];
  const dica = porMes ? 'Fim de cada mês. Mostra se a governança está andando.' : 'Dia a dia, até completar dois meses de histórico.';
  const conteudo = pontos.length < 2
    ? <SemFonte texto="A evolução começou a ser registrada. O OMNI guarda uma foto dos números por dia, e o gráfico aparece a partir do segundo dia." />
    : <GraficoLinhas series={series} rotulosX={pontos.map((f) => (porMes ? nomeDoMes(f.data) : dataCurta(f.data)))} maximo={100} formatoY={(v) => `${Math.round(v)}%`} pontos={pontos.length <= 12} rotuloFinal />;
  // PR 83: dentro de "Detalhes" (Painel enxuto), sem o cartão em volta
  if (semCartao) return <><p className="text-[12.5px] text-omni-muted mb-2">{dica}</p><div className="max-w-[640px]">{conteudo}</div></>;
  return (
    <Cartao titulo="Evolução" dica={dica} className="h-full">
      {pontos.length < 2 ? (
        <SemFonte texto="A evolução começou a ser registrada. O OMNI guarda uma foto dos números por dia, e o gráfico aparece a partir do segundo dia." />
      ) : (
        <GraficoLinhas series={series} rotulosX={pontos.map((f) => (porMes ? nomeDoMes(f.data) : dataCurta(f.data)))} maximo={100} formatoY={(v) => `${Math.round(v)}%`} pontos={pontos.length <= 12} rotuloFinal />
      )}
    </Cartao>
  );
};

const CORES_CONVERSAO = ['#1A1D24', '#9AA1AD', '#5B6472'];

export const BlocoConversoes: React.FC<{ gov: PainelGovernanca; irGovernanca: () => void }> = ({ gov, irGovernanca }) => {
  if (gov.ga4.estado !== 'pronto') return (
    <Cartao titulo="Eventos de conversão no GA4" dica="Disparos por dia, últimos 30 dias." className="h-full">
      <SemFonte texto={gov.ga4.estado === 'carregando' ? 'Lendo o GA4…' : gov.ga4.estado === 'sem_escolha' ? 'Nenhuma propriedade do GA4 na base. Clique em Sincronizar GA4 e GTM.' : `Não foi possível ler o GA4 agora. ${gov.ga4.mensagem || ''}`}
        botao={gov.ga4.estado === 'carregando' ? undefined : 'Abrir a Governança'} onClick={irGovernanca} />
    </Cartao>
  );
  const top = gov.conversoes.slice(0, 3);
  const dias = gov.ga4.dias;
  const fim = gov.ga4.guardadoEm ? new Date(gov.ga4.guardadoEm) : new Date();
  const rotulos = Array.from({ length: dias }, (_, i) => {
    const d = new Date(fim.getTime() - (dias - i) * 86_400_000);
    return `${d.getUTCDate()} ${nomeDoMes(d.toISOString())}`;
  });
  const caiu = top.some((l) => l.situacao.aba === 'queda');
  let cinza = 0;
  return (
    <Cartao titulo="Eventos de conversão no GA4" dica={`Disparos por dia, últimos ${dias} dias. Em vermelho, o que caiu ou parou.`} className="h-full">
      {top.length === 0 ? (
        <SemFonte texto="Nenhum evento está marcado como conversão no GA4." />
      ) : (
        <GraficoLinhas rotulosX={rotulos} formatoY={curto} marcador={caiu ? { indice: dias - 7, rotulo: 'últimos 7 dias' } : null} corMarcador={COR_QUEDA}
          series={top.map((l) => ({ nome: l.nome, valores: l.serie, cor: l.situacao.aba === 'queda' ? COR_QUEDA : CORES_CONVERSAO[cinza++ % CORES_CONVERSAO.length] }))} />
      )}
    </Cartao>
  );
};

/* ---------------- No ar: GA4 e Tag Manager ---------------- */

export const BlocoForaDoMapa: React.FC<{ gov: PainelGovernanca; irRecebidos: () => void; irGovernanca: () => void }> = ({ gov, irRecebidos, irGovernanca }) => (
  <Cartao titulo="Chegam no GA4 sem mapa" dica="Os eventos com mais disparos que nenhum mapa documenta." className="h-full"
    acao={gov.ga4.estado === 'pronto' && gov.foraDoMapa.length > 0 ? <Botao onClick={irRecebidos} icone={ArrowUpRight}>Ver todos</Botao> : undefined}>
    {gov.ga4.estado !== 'pronto' ? (
      <SemFonte texto={gov.ga4.estado === 'carregando' ? 'Lendo o GA4…' : gov.ga4.estado === 'sem_escolha' ? 'Nenhuma propriedade do GA4 na base. Clique em Sincronizar GA4 e GTM.' : 'Não foi possível ler o GA4 agora.'}
        botao={gov.ga4.estado === 'carregando' ? undefined : 'Abrir a Governança'} onClick={irGovernanca} />
    ) : gov.foraDoMapa.length === 0 ? (
      <p className="text-sm text-omni-muted py-6 text-center">Todo evento personalizado que chega no GA4 tem mapa.</p>
    ) : (
      <table className="w-full text-[13px]">
        <thead><tr className="text-[11.5px] text-omni-muted"><th className="text-left font-semibold pb-2 px-2">Evento</th><th className="text-right font-semibold pb-2 px-2">Disparos em {gov.ga4.dias} dias</th></tr></thead>
        <tbody>
          {gov.foraDoMapa.slice(0, 6).map((l) => (
            <tr key={`${l.propriedadeId}:${l.nome}`} className="border-t border-[#F0F2F5] hover:bg-omni-mist cursor-pointer" onClick={irRecebidos}>
              <td className="py-2.5 px-2 max-w-[260px]">
                <span className="block font-mono text-[12.5px] text-omni-ink truncate">{l.nome}</span>
                {gov.ga4.propriedades.length > 1 && <span className="block text-[11.5px] text-omni-muted truncate">{l.propriedadeNome}</span>}
              </td>
              <td className="py-2.5 px-2 text-right tabular-nums">{fmt(l.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    )}
  </Cartao>
);

const dataPublicacao = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' }).replace('.', '') : '—');

export const BlocoConteineres: React.FC<{ gov: PainelGovernanca; irTags: () => void; irGovernanca: () => void }> = ({ gov, irTags, irGovernanca }) => (
  <Cartao titulo="Contêineres do Tag Manager" dica="Quanto da implementação no ar tem mapa (tags de Custom Event)." className="h-full"
    acao={gov.gtm.estado === 'pronto' ? <Botao onClick={irTags} icone={ArrowUpRight}>Ver as tags</Botao> : undefined}>
    {gov.gtm.estado !== 'pronto' ? (
      <SemFonte texto={gov.gtm.estado === 'carregando' ? 'Lendo o Tag Manager…' : gov.gtm.estado === 'sem_escolha' ? 'A fonte do time não tem contêiner. O admin escolhe em Governança.' : 'Não foi possível ler o Tag Manager agora.'}
        botao={gov.gtm.estado === 'carregando' ? undefined : 'Abrir a Governança'} onClick={irGovernanca} />
    ) : (
      <table className="w-full text-[13px]">
        <thead><tr className="text-[11.5px] text-omni-muted">
          <th className="text-left font-semibold pb-2 px-2">Contêiner</th><th className="text-right font-semibold pb-2 px-2">Tags ativas</th>
          <th className="text-left font-semibold pb-2 px-2 w-[38%]">Documentadas</th><th className="text-right font-semibold pb-2 px-2">Publicação</th>
        </tr></thead>
        <tbody>
          {gov.gtm.conteineres.slice(0, 8).map((c) => {
            return (
              <tr key={`${c.conteiner.contaId}:${c.conteiner.id}`} className="border-t border-[#F0F2F5] hover:bg-omni-mist cursor-pointer" onClick={irTags}>
                <td className="py-2.5 px-2"><b className="font-semibold text-omni-ink">{c.conteiner.nome}</b><span className="block text-[11.5px] text-omni-muted">{c.conteiner.publicId}</span></td>
                <td className="py-2.5 px-2 text-right tabular-nums">{fmt(c.ativas)}</td>
                <td className="py-2.5 px-2">
                  {c.governada === null ? <span className="text-[12px] text-omni-muted">sem Custom Event</span> : (
                    <span className="flex items-center gap-2">
                      <span className="flex-1 h-1.5 rounded-full bg-[#E6F5EC] overflow-hidden"><span className="block h-full rounded-full" style={{ width: `${c.governada}%`, background: COR_PROGRESSO }} /></span>
                      <b className="text-[12.5px] tabular-nums text-omni-ink">{c.governada}%</b>
                    </span>
                  )}
                </td>
                <td className="py-2.5 px-2 text-right text-omni-ink-secondary">{dataPublicacao(c.publicadaEm)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    )}
    {gov.gtm.estado === 'pronto' && gov.gtm.conteineres.length > 8 && (
      <p className="text-[12px] text-omni-muted mt-2 px-2">Os 8 com mais tags ativas, de {fmt(gov.gtm.conteineres.length)} contêineres. Todos em Tags e acionadores.</p>
    )}
  </Cartao>
);

/* ---------------- Parâmetros e documentação ---------------- */

export const BlocoCtas: React.FC<{ ctas: LevantamentoCtas | null; irParametros: () => void }> = ({ ctas, irParametros }) => {
  const top = ctas ? ctas.linhas.slice(0, 6) : [];
  const max = top[0]?.telas || 1;
  return (
    <Cartao titulo="CTAs mais documentados"
      dica={ctas ? `Valores de ${ctas.chave} nos mapas: ${plural(ctas.distintos, 'CTA distinto', 'CTAs distintos')}${ctas.paraPadronizar.length ? `, ${plural(ctas.paraPadronizar.length, 'parece', 'parecem')} erro de grafia` : ''}.` : 'Valores de element_name nos mapas.'}
      className="h-full" acao={ctas ? <Botao onClick={irParametros} icone={ArrowUpRight}>Ver todos</Botao> : undefined}>
      {!ctas ? <p className="text-sm text-omni-muted py-6 text-center">Nenhum mapa usa element_name nos códigos de disparo.</p> : (
        <ul className="space-y-1">
          {top.map((l) => (
            <li key={l.valor} className="grid grid-cols-[minmax(0,140px)_1fr_48px] gap-3 items-center py-1.5 text-[13px]">
              <span className="font-mono text-[12.5px] text-omni-ink truncate" title={l.valor}>{l.valor}</span>
              <span className="h-1.5 rounded-full bg-[#EEF0F3] overflow-hidden"><span className="block h-full rounded-full bg-[#94A3B8]" style={{ width: `${(l.telas * 100) / max}%` }} /></span>
              <b className="text-right tabular-nums text-omni-ink" title={`${l.telas} telas`}>{fmt(l.telas)}</b>
            </li>
          ))}
        </ul>
      )}
    </Cartao>
  );
};

export interface ResumoDocs { total: number; emDia: number; vencidos: (ControlledDoc & { dias: number })[] }

export const BlocoDocumentacao: React.FC<{ docs: ResumoDocs | null; erro?: string; irDocumentos: () => void }> = ({ docs, erro, irDocumentos }) => (
  <Cartao titulo="Documentação do time" dica="Documentos com dono e ciclo de revisão." className="h-full"
    acao={docs && docs.total > 0 ? <Botao onClick={irDocumentos} icone={ArrowUpRight}>Abrir</Botao> : undefined}>
    {erro ? <SemFonte texto={`Não foi possível ler os documentos agora. ${erro}`} /> : !docs ? <p className="text-sm text-omni-muted">Lendo…</p> : docs.total === 0 ? (
      <SemFonte texto="Nenhum documento cadastrado ainda. Importe as páginas do Confluence em Controle de documentos." botao="Ir para Controle de documentos" onClick={irDocumentos} />
    ) : (
      <div className="flex items-center gap-5 flex-wrap">
        <Anel valor={pct(docs.emDia, docs.total)} tamanho={96} espessura={10} rotulo="Documentos em dia" fonte={18} />
        <div className="min-w-0 flex-1">
          <p className="text-[26px] font-bold text-omni-ink leading-none">{fmt(docs.emDia)} de {fmt(docs.total)}</p>
          <p className="text-[12.5px] text-omni-muted mt-1">documentos com revisão em dia</p>
          <ul className="mt-3 space-y-1">
            {docs.vencidos.slice(0, 3).map((d) => (
              <li key={d.id} className="text-[12.5px] text-omni-ink flex items-center gap-2 min-w-0">
                <span className="w-2 h-2 rounded-full bg-[#E11D48] shrink-0" aria-hidden="true" />
                <span className="truncate">{d.titulo}</span><span className="text-omni-muted shrink-0">· vencido há {plural(d.dias, 'dia', 'dias')}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    )}
  </Cartao>
);
