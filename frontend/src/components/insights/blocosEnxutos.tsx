/**
 * PR 83: Painel enxuto. O que importa fica à vista; o detalhe fica recolhido numa linha de resumo
 * que abre no clique (só a setinha, sem botão "Recolher"). Cada seção aberta mostra no máximo
 * 5 ou 6 linhas e leva à tela completa. O OMNI lembra o que a pessoa deixou aberto.
 */
import React, { useState } from 'react';
import { ArrowUpRight, ChevronRight, Star } from 'lucide-react';
import type { PainelMapas } from '../../domain/insights/painel';
import type { LevantamentoCtas } from '../../domain/parametros/valores';
import { homologacaoDe, ga4De, mediaDiaria, parte, STATUS_RELATORIO, type GrupoRelatorio, type TotaisRelatorio } from '../../domain/insights/relatorio';
import { STATUS_CONFIGS } from '../../utils/statusUtils';
import { Anel, LinhaPequena } from './graficos';
import type { Acao, Indicador, ResumoDocs } from './blocos';
import type { LinhaDaPropriedade, PainelGovernanca } from './usePainelGovernanca';

const fmt = (n: number) => n.toLocaleString('pt-BR');
const plural = (n: number, um: string, varios: string) => `${fmt(n)} ${n === 1 ? um : varios}`;
const CARTAO = 'bg-white border border-[#E6E9EE] rounded-2xl min-w-0';
const LINK = 'inline-flex items-center gap-1 text-[12.5px] font-semibold text-omni-rubi hover:text-omni-bordo cursor-pointer';

/* ---------------- Aberto ou fechado (lembrado no navegador) ---------------- */

const CHAVE_ABERTOS = 'omni.painel.abertos';
function lerAbertos(): Record<string, boolean> {
  try { return JSON.parse(localStorage.getItem(CHAVE_ABERTOS) || '{}') || {}; } catch { return {}; }
}
export function useAberto(id: string, padrao: boolean): [boolean, () => void] {
  const [aberto, setAberto] = useState(() => lerAbertos()[id] ?? padrao);
  const alternar = () => setAberto((v) => {
    const novo = !v;
    try { localStorage.setItem(CHAVE_ABERTOS, JSON.stringify({ ...lerAbertos(), [id]: novo })); } catch { /* sem armazenamento */ }
    return novo;
  });
  return [aberto, alternar];
}

const Seta: React.FC<{ aberto: boolean }> = ({ aberto }) => (
  <ChevronRight className={`w-4 h-4 text-[#9AA1AD] shrink-0 transition-transform duration-150 ${aberto ? 'rotate-90' : ''}`} aria-hidden="true" />
);

/** Seção de "Detalhes": título e uma linha de resumo; abre no clique. */
export const Recolhivel: React.FC<{ id: string; titulo: string; resumo: React.ReactNode; padrao?: boolean; children: React.ReactNode }> = ({ id, titulo, resumo, padrao = false, children }) => {
  const [aberto, alternar] = useAberto(id, padrao);
  return (
    <section className={`${CARTAO} overflow-hidden`}>
      <button type="button" onClick={alternar} aria-expanded={aberto} className="w-full flex items-center gap-3 px-5 py-4 text-left cursor-pointer hover:bg-[#FAFBFC]">
        <Seta aberto={aberto} />
        <span className="flex-1 min-w-0">
          <span className="block text-[15px] font-semibold text-omni-ink">{titulo}</span>
          {!aberto && <span className="block text-[12.5px] text-omni-muted mt-0.5 truncate">{resumo}</span>}
        </span>
      </button>
      {aberto && <div className="border-t border-[#F0F2F5] px-5 py-4">{children}</div>}
    </section>
  );
};

const Vazio: React.FC<{ children: React.ReactNode }> = ({ children }) => <p className="text-[13px] text-omni-muted py-3">{children}</p>;
const Titulo: React.FC<{ children: React.ReactNode }> = ({ children }) => <p className="text-[13px] font-semibold text-omni-ink mb-1.5">{children}</p>;
const Th: React.FC<{ children?: React.ReactNode; direita?: boolean; className?: string }> = ({ children, direita, className = '' }) => (
  <th className={`${direita ? 'text-right' : 'text-left'} font-medium text-[12px] text-omni-muted px-3 py-1.5 ${className}`}>{children}</th>
);

/* ---------------- Resumo do mês (no topo, só a setinha) ---------------- */

const ComNegrito: React.FC<{ texto: string }> = ({ texto }) => (
  <>{texto.split(/(\*\*[^*]+\*\*)/g).map((p, i) => (p.startsWith('**') ? <b key={i} className="font-bold">{p.slice(2, -2)}</b> : <React.Fragment key={i}>{p}</React.Fragment>))}</>
);

export const ResumoRecolhivel: React.FC<{ texto: string; curto: React.ReactNode; mes: string; produto?: string }> = ({ texto, curto, mes, produto }) => {
  const [aberto, alternar] = useAberto('resumo', true);
  return (
    <section className={`${CARTAO} border-l-[3px] border-l-[#CC092F]`}>
      <button type="button" onClick={alternar} aria-expanded={aberto} className="w-full text-left px-6 py-4 cursor-pointer">
        <span className="flex items-center gap-2">
          <span className="flex-1 text-[12.5px] text-omni-muted">Resumo de {mes}{produto ? ` · ${produto}` : ''}</span>
          <Seta aberto={aberto} />
        </span>
        {aberto
          ? <span className="block text-[17px] leading-[1.55] text-omni-ink mt-1.5 max-w-[1050px]"><ComNegrito texto={texto} /></span>
          : <span className="block text-[14px] text-omni-ink mt-1">{curto}</span>}
      </button>
    </section>
  );
};

/* ---------------- Visão geral: os 4 anéis numa faixa ---------------- */

export const FaixaIndicadores: React.FC<{ itens: Indicador[] }> = ({ itens }) => (
  <div className={`${CARTAO} grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4`}>
    {itens.map((k, i) => (
      <button key={k.chave} type="button" onClick={k.semFonte?.onClick || k.onClick} disabled={!k.onClick && !k.semFonte}
        className={`flex items-center gap-3 px-5 py-3.5 text-left enabled:cursor-pointer group min-w-0 ${i ? 'xl:border-l border-t xl:border-t-0 border-[#F0F2F5]' : ''}`}>
        <Anel valor={k.semFonte ? null : k.valor} tamanho={46} espessura={5} rotulo={k.titulo} fonte={11.5} />
        <span className="min-w-0">
          <span className="block text-[13.5px] font-semibold text-omni-ink group-enabled:group-hover:text-omni-bordo">{k.titulo}</span>
          <span className="block text-[12px] text-omni-muted leading-snug line-clamp-2">{k.semFonte ? k.semFonte.texto : k.detalhe}</span>
        </span>
      </button>
    ))}
  </div>
);

/* ---------------- Onde agir: 3 à vista, o resto no clique ---------------- */

export const OndeAgirEnxuto: React.FC<{ acoes: Acao[] }> = ({ acoes }) => {
  const [todas, setTodas] = useState(false);
  const lista = todas ? acoes : acoes.slice(0, 3);
  return (
    <section className={`${CARTAO} px-5 py-4 h-full`}>
      <p className="text-[15px] font-semibold text-omni-ink">Onde agir primeiro</p>
      {acoes.length === 0 ? <Vazio>Nada pedindo ação agora.</Vazio> : (
        <ol className="mt-1">
          {lista.map((a, i) => (
            <li key={a.chave} className={i ? 'border-t border-[#F0F2F5]' : ''}>
              <button type="button" onClick={a.ir} className="w-full flex items-center gap-3 py-2.5 text-left cursor-pointer group">
                <span className="w-4 text-[12px] text-[#9AA1AD] tabular-nums">{i + 1}</span>
                <span className="flex-1 min-w-0">
                  <span className="block text-[13.5px] font-semibold text-omni-ink group-hover:text-omni-bordo">{fmt(a.valor)} {a.texto}</span>
                  <span className="block text-[12px] text-omni-muted truncate">{a.detalhe}</span>
                </span>
                <ChevronRight className="w-4 h-4 text-[#9AA1AD] shrink-0" />
              </button>
            </li>
          ))}
        </ol>
      )}
      {acoes.length > 3 && (
        <button type="button" onClick={() => setTodas((v) => !v)} className={`${LINK} mt-1`}>{todas ? 'Mostrar só as 3 primeiras' : `Ver as ${acoes.length} ações`}</button>
      )}
    </section>
  );
};

/* ---------------- Status das telas: uma barra ---------------- */

export const StatusEmBarra: React.FC<{ mapas: PainelMapas; abrir: (rotulo: string, ids: string[]) => void }> = ({ mapas, abrir }) => {
  const total = Math.max(1, mapas.totalTelas);
  return (
    <section className={`${CARTAO} px-5 py-4 h-full`}>
      <p className="text-[15px] font-semibold text-omni-ink">Status das telas</p>
      <div className="flex gap-[2px] rounded-md overflow-hidden mt-3.5 mb-2.5 h-2.5 bg-[#F1F3F6]">
        {STATUS_RELATORIO.map((s) => mapas.status[s] > 0 && (
          <span key={s} style={{ width: `${(mapas.status[s] * 100) / total}%`, background: STATUS_CONFIGS[s].hex }} title={`${STATUS_CONFIGS[s].label}: ${fmt(mapas.status[s])}`} />
        ))}
      </div>
      <ul>
        {STATUS_RELATORIO.map((s) => (
          <li key={s}>
            <button type="button" onClick={() => abrir(`Mapas com telas em ${STATUS_CONFIGS[s].label}`, mapas.mapasPorStatus[s])} disabled={!mapas.status[s]}
              className="w-full flex items-center gap-2 py-[3px] text-[12.5px] enabled:cursor-pointer enabled:hover:text-omni-bordo">
              <i className="w-2 h-2 rounded-[2px] shrink-0" style={{ background: STATUS_CONFIGS[s].hex }} />
              <span className="flex-1 text-left text-omni-ink">{STATUS_CONFIGS[s].label}</span>
              <b className="tabular-nums text-omni-ink">{fmt(mapas.status[s])}</b>
              <span className="w-10 text-right text-omni-muted tabular-nums">{parte(mapas.status[s], mapas.totalTelas)}%</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
};

/* ---------------- Por produto (e subproduto) ---------------- */

const LinhaGrupo: React.FC<{ g: GrupoRelatorio; sub?: boolean; aberto?: boolean; onClick?: () => void }> = ({ g, sub, aberto, onClick }) => {
  const correcao = g.status['CORREÇÃO'];
  return (
    <tr className={`${sub ? 'bg-[#FAFAFB] text-[13px]' : 'border-t border-[#F0F2F5] text-[13.5px]'} ${onClick ? 'cursor-pointer hover:bg-[#F7F8FA]' : ''}`} onClick={onClick}>
      <td className={`py-2.5 ${sub ? 'pl-11 pr-3' : 'px-3 font-semibold'} text-omni-ink`}>
        {sub ? g.nome : <span className="inline-flex items-center gap-2">{g.subgrupos && g.subgrupos.length > 0 ? <Seta aberto={Boolean(aberto)} /> : <span className="w-4" />}{g.nome}</span>}
      </td>
      <td className="px-3 text-right tabular-nums">{fmt(g.mapas)}</td>
      <td className="px-3 text-right tabular-nums">{fmt(g.telas)}</td>
      <td className="px-3 text-right tabular-nums font-semibold text-[#15803D]">{homologacaoDe(g)}%</td>
      <td className="px-3 text-right tabular-nums">{g.mapasClassificados ? `${ga4De(g)}%` : '—'}</td>
      <td className={`px-3 text-right tabular-nums ${correcao ? 'text-[#B91C1C]' : 'text-omni-muted'}`}>{fmt(correcao)}</td>
    </tr>
  );
};

export const TabelaProdutos: React.FC<{ totais: TotaisRelatorio; idsDoProduto: (nome: string) => string[]; abrir: (rotulo: string, ids: string[]) => void }> = ({ totais, idsDoProduto, abrir }) => {
  const [abertos, setAbertos] = useState<Set<string>>(() => new Set());
  const [todos, setTodos] = useState(false);
  const grupos = [...totais.grupos].sort((a, b) => b.mapas - a.mapas);
  const lista = todos ? grupos : grupos.slice(0, 5);
  if (!grupos.length) return <section className={`${CARTAO} px-5 py-4`}><Vazio>Nenhum mapa para mostrar.</Vazio></section>;
  const alternar = (nome: string) => setAbertos((s) => { const n = new Set(s); if (n.has(nome)) n.delete(nome); else n.add(nome); return n; });
  return (
    <section className={`${CARTAO} px-2 pt-1.5 pb-3 overflow-x-auto`}>
      <table className="w-full border-collapse text-omni-ink">
        <thead><tr><Th>Produto</Th><Th direita>Mapas</Th><Th direita>Telas</Th><Th direita>Homologação</Th><Th direita>Em GA4</Th><Th direita>Em correção</Th></tr></thead>
        <tbody>
          {lista.map((g) => (
            <React.Fragment key={g.nome}>
              <LinhaGrupo g={g} aberto={abertos.has(g.nome)} onClick={() => (g.subgrupos?.length ? alternar(g.nome) : abrir(`Mapas de ${g.nome}`, idsDoProduto(g.nome)))} />
              {abertos.has(g.nome) && (g.subgrupos || []).map((s) => <LinhaGrupo key={s.nome} g={s} sub />)}
              {abertos.has(g.nome) && (
                <tr className="bg-[#FAFAFB]"><td colSpan={6} className="pl-11 pb-2"><button type="button" onClick={() => abrir(`Mapas de ${g.nome}`, idsDoProduto(g.nome))} className={LINK}>Ver os mapas de {g.nome}<ArrowUpRight className="w-3.5 h-3.5" /></button></td></tr>
              )}
            </React.Fragment>
          ))}
        </tbody>
      </table>
      {grupos.length > 5 && (
        <button type="button" onClick={() => setTodos((v) => !v)} className={`${LINK} px-3 mt-2`}>{todos ? 'Mostrar só os 5 maiores' : `Ver os ${grupos.length} produtos`}</button>
      )}
    </section>
  );
};

/* ---------------- Detalhes ---------------- */

const CORES_CALOR: Record<string, string> = { VALIDADO: '34,176,125', 'CORREÇÃO': '229,72,77', NOVO: '224,161,0', EXCLUIR: '154,161,173', DESCONTINUAR: '59,130,246' };

export const MapaDeCalor: React.FC<{ totais: TotaisRelatorio }> = ({ totais }) => {
  const [todos, setTodos] = useState(false);
  const grupos = [...totais.grupos].sort((a, b) => b.telas - a.telas);
  const lista = todos ? grupos : grupos.slice(0, 6);
  return (
    <>
      <p className="text-[12.5px] text-omni-muted mb-2">Quanto mais forte a cor, maior a parte das telas do produto naquele status.</p>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-[13px] text-omni-ink">
          <thead><tr><Th>Produto</Th><Th direita>Telas</Th>{STATUS_RELATORIO.map((s) => <Th key={s} className="text-center">{STATUS_CONFIGS[s].label}</Th>)}</tr></thead>
          <tbody>
            {lista.map((g) => (
              <tr key={g.nome} className="border-t border-[#F0F2F5]">
                <td className="px-3 py-2 font-semibold">{g.nome}</td>
                <td className="px-3 text-right tabular-nums">{fmt(g.telas)}</td>
                {STATUS_RELATORIO.map((s) => {
                  const p = parte(g.status[s], g.telas);
                  return <td key={s} className="p-1"><span className="block rounded-md py-1.5 text-center text-[12.5px] tabular-nums" style={{ background: `rgba(${CORES_CALOR[s]},${(0.08 + (p / 100) * 0.8).toFixed(2)})` }}>{p}%</span></td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {grupos.length > 6 && <button type="button" onClick={() => setTodos((v) => !v)} className={`${LINK} px-3 mt-2`}>{todos ? 'Mostrar só os 6 maiores' : `Ver os ${grupos.length} produtos`}</button>}
    </>
  );
};

const Variacao7: React.FC<{ l: LinhaDaPropriedade }> = ({ l }) => {
  if (l.situacao.aba === 'queda') return <span className="text-[12.5px] font-semibold text-[#B45309]">{l.situacao.texto}</span>;
  if (l.variacao === null || l.variacao === undefined) return <span className="text-[12.5px] text-omni-muted">sem base para comparar</span>;
  return <span className={`text-[12.5px] ${l.variacao < 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'}`}>{l.variacao < 0 ? '▼' : '▲'} {Math.abs(l.variacao)}% na semana</span>;
};

export const ConversoesEnxutas: React.FC<{ linhas: LinhaDaPropriedade[]; semGa4?: string; irConversoes: () => void }> = ({ linhas, semGa4, irConversoes }) => {
  const caidas = linhas.filter((l) => l.situacao.aba === 'queda');
  const [filtro, setFiltro] = useState<'caidas' | 'todas'>(caidas.length ? 'caidas' : 'todas');
  if (semGa4) return <Vazio>{semGa4}</Vazio>;
  if (!linhas.length) return <Vazio>Nenhum evento personalizado está marcado como key event no GA4.</Vazio>;
  const lista = (filtro === 'caidas' ? caidas : linhas).slice().sort((a, b) => mediaDiaria(b.serie) - mediaDiaria(a.serie));
  const chip = (id: 'caidas' | 'todas', texto: string, n: number) => (
    <button type="button" onClick={() => setFiltro(id)} className={`text-[12px] rounded-full px-3 py-1 cursor-pointer ${filtro === id ? (id === 'caidas' ? 'bg-[#FFF4E5] text-[#B45309] font-semibold' : 'bg-[#E9ECF1] text-omni-ink font-semibold') : 'bg-[#F3F4F6] text-[#4A505C]'}`}>{texto} · {n}</button>
  );
  return (
    <>
      <div className="flex gap-2 mb-2">{chip('caidas', 'Caíram ou pararam', caidas.length)}{chip('todas', 'Todas', linhas.length)}</div>
      {lista.length === 0 ? <Vazio>Nenhuma conversão caiu ou parou nos últimos 7 dias.</Vazio> : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-omni-ink">
            <thead><tr><Th>Key event</Th><Th>Propriedade</Th><Th direita>Por dia</Th><Th>14 dias</Th><Th /></tr></thead>
            <tbody>
              {lista.slice(0, 6).map((l) => (
                <tr key={`${l.propriedadeId}:${l.nome}`} className="border-t border-[#F0F2F5]">
                  <td className="px-3 py-2 font-mono text-[12.5px] max-w-[320px] truncate"><Star className="inline w-3 h-3 mr-1.5 -mt-0.5 text-[#E0A100] fill-[#E0A100]" />{l.nome}</td>
                  <td className="px-3 text-[12.5px] text-omni-muted max-w-[200px] truncate">{l.propriedadeNome}</td>
                  <td className="px-3 text-right font-bold tabular-nums">{fmt(mediaDiaria(l.serie))}</td>
                  <td className="px-3"><LinhaPequena valores={l.serie.slice(-14)} largura={90} altura={22} /></td>
                  <td className="px-3 whitespace-nowrap"><Variacao7 l={l} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-[12px] text-omni-muted mt-2 px-3">
        {lista.length > 6 && <button type="button" onClick={irConversoes} className={`${LINK} mr-1.5`}>Ver as {fmt(lista.length)}</button>}
        Só eventos personalizados marcados como key event; média por dia dos últimos 7 dias.
      </p>
    </>
  );
};

export const Ga4ETagManager: React.FC<{ gov: PainelGovernanca; foraDoMapa: LinhaDaPropriedade[]; irRecebidos: () => void; irTags: () => void }> = ({ gov, foraDoMapa, irRecebidos, irTags }) => (
  <div className="grid gap-6 lg:grid-cols-2">
    <div className="min-w-0">
      <Titulo>Eventos personalizados que chegam sem mapa</Titulo>
      {gov.ga4.estado !== 'pronto' ? <Vazio>Sem leitura do GA4 agora.</Vazio> : foraDoMapa.length === 0 ? <Vazio>Todo evento personalizado que chega no GA4 tem mapa.</Vazio> : (
        <table className="w-full border-collapse text-omni-ink">
          <thead><tr><Th>Evento</Th><Th>Propriedade</Th><Th direita>Por dia</Th></tr></thead>
          <tbody>
            {foraDoMapa.slice(0, 5).map((l) => (
              <tr key={`${l.propriedadeId}:${l.nome}`} className="border-t border-[#F0F2F5]">
                <td className="px-3 py-2 font-mono text-[12.5px] max-w-[220px] truncate">{l.nome}</td>
                <td className="px-3 text-[12.5px] text-omni-muted max-w-[160px] truncate">{l.propriedadeNome}</td>
                <td className="px-3 text-right font-bold tabular-nums">{fmt(mediaDiaria(l.serie))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {foraDoMapa.length > 0 && <button type="button" onClick={irRecebidos} className={`${LINK} px-3 mt-2`}>Ver os {fmt(foraDoMapa.length)} em Eventos recebidos</button>}
    </div>
    <div className="min-w-0">
      <Titulo><span className="text-[#1A73E8]">Tag Manager</span></Titulo>
      {gov.gtm.estado !== 'pronto' ? <Vazio>Sem leitura do Tag Manager agora.</Vazio> : (
        <table className="w-full border-collapse text-omni-ink">
          <thead><tr><Th>Contêiner</Th><Th direita>Tags Custom Event</Th><Th direita>Com mapa</Th><Th direita>Sem mapa</Th></tr></thead>
          <tbody>
            {[...gov.gtm.conteineres].sort((a, b) => b.custom - a.custom).slice(0, 5).map((c) => {
              const com = c.governada === null ? 0 : Math.round((c.custom * c.governada) / 100);
              return (
                <tr key={`${c.conteiner.contaId}:${c.conteiner.id}`} className="border-t border-[#F0F2F5] text-[13px]">
                  <td className="px-3 py-2 font-semibold max-w-[200px] truncate">{c.conteiner.nome}</td>
                  <td className="px-3 text-right tabular-nums">{fmt(c.custom)}</td>
                  <td className="px-3 text-right tabular-nums">{c.governada === null ? '—' : <>{fmt(com)} <span className="text-omni-muted">({c.governada}%)</span></>}</td>
                  <td className={`px-3 text-right tabular-nums ${c.custom - com ? 'text-[#B45309]' : 'text-omni-muted'}`}>{fmt(c.custom - com)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {gov.gtm.estado === 'pronto' && <button type="button" onClick={irTags} className={`${LINK} px-3 mt-2`}>Ver os {plural(gov.gtm.conteineres.length, 'contêiner', 'contêineres')}</button>}
    </div>
  </div>
);

export const CtasEnxutos: React.FC<{ ctas: LevantamentoCtas | null; irParametros: () => void }> = ({ ctas, irParametros }) => {
  if (!ctas) return <Vazio>Nenhum mapa usa element_name nos códigos de disparo.</Vazio>;
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="min-w-0">
        <Titulo>Mais usados</Titulo>
        <table className="w-full border-collapse text-omni-ink">
          <thead><tr><Th>CTA</Th><Th direita>Telas</Th><Th direita>Mapas</Th></tr></thead>
          <tbody>
            {ctas.linhas.slice(0, 5).map((l) => (
              <tr key={l.valor} className="border-t border-[#F0F2F5] text-[13px]">
                <td className="px-3 py-2 font-mono text-[12.5px] max-w-[260px] truncate">{l.valor}</td>
                <td className="px-3 text-right tabular-nums">{fmt(l.telas)}</td>
                <td className="px-3 text-right tabular-nums">{fmt(l.mapas.length)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <button type="button" onClick={irParametros} className={`${LINK} px-3 mt-2`}>Abrir em Parâmetros</button>
      </div>
      <div className="min-w-0">
        <Titulo>Escritos de outro jeito · {fmt(ctas.paraPadronizar.length)}</Titulo>
        {ctas.paraPadronizar.length === 0 ? <Vazio>Nenhum CTA parece escrito de dois jeitos.</Vazio> : (
          <table className="w-full border-collapse text-omni-ink">
            <thead><tr><Th>Escrito assim</Th><Th>Padrão mais usado</Th><Th direita>Telas</Th></tr></thead>
            <tbody>
              {ctas.paraPadronizar.slice(0, 5).map((p) => (
                <tr key={p.valor} className="border-t border-[#F0F2F5] text-[12.5px] font-mono">
                  <td className="px-3 py-2 text-[#B45309] max-w-[180px] truncate">{p.valor}</td>
                  <td className="px-3 max-w-[180px] truncate">{p.sugestao}</td>
                  <td className="px-3 text-right tabular-nums font-sans">{fmt(p.telas)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};

export interface QuemAgir { nome: string; mapas: number; correcaoEsquecida: number }

export const DocumentacaoEResponsaveis: React.FC<{ docs: ResumoDocs | null; erro?: string; quem: QuemAgir[]; irDocumentos: () => void; irSaude: () => void }> = ({ docs, erro, quem, irDocumentos, irSaude }) => (
  <div className="grid gap-6 lg:grid-cols-2">
    <div className="min-w-0">
      <Titulo>Quem precisa agir</Titulo>
      {quem.length === 0 ? <Vazio>Nenhum mapa pedindo atenção.</Vazio> : (
        <table className="w-full border-collapse text-omni-ink">
          <thead><tr><Th>Responsável</Th><Th direita>Mapas com atenção</Th><Th direita>Correção esquecida</Th></tr></thead>
          <tbody>
            {quem.slice(0, 5).map((q) => (
              <tr key={q.nome} className="border-t border-[#F0F2F5] text-[13px]">
                <td className="px-3 py-2 font-semibold max-w-[220px] truncate">{q.nome}</td>
                <td className="px-3 text-right tabular-nums">{fmt(q.mapas)}</td>
                <td className={`px-3 text-right tabular-nums ${q.correcaoEsquecida ? 'text-[#B91C1C]' : 'text-omni-muted'}`}>{fmt(q.correcaoEsquecida)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <button type="button" onClick={irSaude} className={`${LINK} px-3 mt-2`}>Abrir Saúde dos mapas</button>
    </div>
    <div className="min-w-0">
      <Titulo>Documentos com revisão vencida{docs ? ` · ${fmt(docs.vencidos.length)}` : ''}</Titulo>
      {erro ? <Vazio>Não foi possível ler os documentos agora.</Vazio> : !docs ? <Vazio>Lendo…</Vazio> : docs.total === 0 ? <Vazio>Nenhum documento cadastrado ainda.</Vazio> : docs.vencidos.length === 0 ? <Vazio>Os {fmt(docs.total)} documentos estão com a revisão em dia.</Vazio> : (
        <table className="w-full border-collapse text-omni-ink">
          <thead><tr><Th>Documento</Th><Th direita>Vencido há</Th></tr></thead>
          <tbody>
            {docs.vencidos.slice(0, 5).map((d) => (
              <tr key={d.id} className="border-t border-[#F0F2F5] text-[13px]">
                <td className="px-3 py-2 max-w-[300px] truncate">{d.titulo}</td>
                <td className="px-3 text-right tabular-nums text-[#B45309]">{plural(d.dias, 'dia', 'dias')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <button type="button" onClick={irDocumentos} className={`${LINK} px-3 mt-2`}>Abrir Controle de documentos</button>
    </div>
  </div>
);
