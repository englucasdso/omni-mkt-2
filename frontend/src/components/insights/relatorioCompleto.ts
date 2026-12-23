/**
 * Relatório de gestão (PR 87, revisão com o Rafael em 23/12): para quem não é da área, poucas páginas e claras.
 * 1. Por produto: dois números no topo (homologação e mapas em GA4) e o mapa de calor, com a legenda antes da tabela.
 * 2. Por subproduto: o mesmo mapa de calor, subprodutos agrupados no produto.
 * 3. Conversões: todas em cartão, agrupadas por situação (pararam ou caíram, sem mapa, documentadas) e, dentro, por propriedade.
 * 4. Mapa × o que chega: o que está documentado aparece de verdade no GA4, em linguagem simples.
 * Sem resumo em faixa vermelha, sem CTAs, sem nomes de pessoas.
 * Cores: status de tela só onde o assunto é status; GA4 nos tons do GA4; Tag Manager no azul do GTM.
 * Tudo em HTML com SVG embutido: a mesma página vira prévia, PDF do servidor e impressão.
 */
import { anel, cabecalho, cabecalhoCurto, documento, esc, fmt, type AcaoRelatorio, type Cabecalho } from './relatorio';
import {
  STATUS_RELATORIO, eventosComStatus, ga4De, mediaDiaria, parte, validadosDe,
  type GrupoRelatorio, type PaginaRelatorio, type TotaisRelatorio,
} from '../../domain/insights/relatorio';
import type { LevantamentoCtas } from '../../domain/parametros/valores';
import type { OfficialStatus } from '../../utils/statusUtils';

const COR_STATUS: Record<OfficialStatus, string> = { VALIDADO: '#10b981', 'CORREÇÃO': '#ef4444', NOVO: '#eab308', EXCLUIR: '#94a3b8', DESCONTINUAR: '#3b82f6' };
const ROTULO_STATUS: Record<OfficialStatus, string> = { VALIDADO: 'Validado', 'CORREÇÃO': 'Correção', NOVO: 'Novo', EXCLUIR: 'Excluir', DESCONTINUAR: 'Descontinuar' };
const GA4 = { noAr: '#E8710A', fora: '#9A3412', claro: '#FDEBD3' };
const GTM = '#1A73E8';
const VERDE = '#6CC79A';

export interface ConversaoRelatorio { nome: string; propriedade: string; serie: number[]; variacao: number | null; documentada: boolean; alerta: string | null }
export interface MapaAtencao { titulo: string; status: Record<OfficialStatus, number>; responsavel: string; alerta: string | null }

export interface DadosRelatorioCompleto {
  cab: Cabecalho;
  /** Nome do produto quando é um só; vazio = todos ou alguns */
  produto: string;
  paginas: PaginaRelatorio[];
  resumo: string | null;
  totais: TotaisRelatorio;
  /** O banco inteiro, para comparar quando é um produto só */
  banco: TotaisRelatorio;
  mapasHomologados: number;
  tags: { documentadas: number | null; custom: number; semMapa: { nome: string; conteiner: string; pausada: boolean }[]; pausadas: number; conteineres: number } | null;
  eventosDocumentados: number | null;
  propriedades: number;
  conversoes: ConversaoRelatorio[];
  ctas: LevantamentoCtas | null;
  porTela: { telasNoAr: number; telas: number } | null;
  /** Eventos personalizados chegando sem mapa, com a média por dia (últimos 7 dias) */
  foraDoMapa: { nome: string; mediaDia: number; propriedade: string }[];
  acoes: AcaoRelatorio[];
  saude: {
    avaliados: number; emDia: number; desperdicio: number; correcaoEsquecida: number; parados: number;
    quem: { nome: string; mapas: number; correcaoEsquecida: number }[];
    atencao: MapaAtencao[];
  };
  docsVencidos: { titulo: string; dias: number }[];
}

const CSS = `
.top2 .anel{display:flex;gap:14px;align-items:flex-start}.top2 .anel svg{flex:none;margin-top:14px}.top2 .sep{margin-top:6px;padding-top:6px;border-top:1px solid #E6E9EE}
.top2{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:12px 0 4px}.top2>div{background:#F7F8FA;border-radius:12px;padding:12px 14px}.top2 p{font-size:10px;color:#6B7280;font-weight:600}.top2 b{font-size:26px;display:block;line-height:1.15;margin-top:2px}.top2 span{font-size:10px;color:#4B5260;display:block;margin-top:3px;line-height:1.4}.top2 em{font-style:normal;font-weight:700;color:#1D1D1F}
.ler{border:1px solid #E6E9EE;border-radius:10px;padding:9px 12px;margin:8px 0 8px;font-size:9.5px;color:#4B5260;line-height:1.5}.ler b{color:#1D1D1F}.ler .lst{justify-content:flex-start;margin-top:5px;flex-wrap:wrap}
.hc tr.pg td{background:#F3F4F6;padding-top:6px;padding-bottom:6px}
.grp{font-size:12px;font-weight:700;margin:14px 0 2px;display:flex;align-items:baseline;gap:8px}.grp span{font-size:9.5px;font-weight:400;color:#6B7280}
.cg.cg4{grid-template-columns:repeat(4,minmax(0,1fr))}.cg4 .ccf{white-space:nowrap}.cg4 .cc{padding:7px 8px}.cg4 .ccm svg{width:70px}
.blc{border:1px solid #E6E9EE;border-radius:12px;padding:12px 14px;margin-top:10px}.blc>b{font-size:24px;display:block;line-height:1.15}.blc h3{font-size:12.5px;margin-top:2px}.blc p{font-size:10px;color:#4B5260;line-height:1.5;margin-top:4px}.blc p.oq{color:#1D1D1F}.blc table{margin-top:8px;font-size:9.5px}
.h2n{font-weight:400;color:#8A919E;font-size:9.5px;margin-left:6px}
.k .neu{white-space:normal!important;line-height:1.3;display:block}
.nums6{display:grid;grid-template-columns:repeat(6,1fr);gap:7px;margin-top:12px}.nums6 div{background:#F7F8FA;border-radius:9px;padding:8px 10px}.nums6 p{font-size:9px;color:#6B7280}.nums6 b{font-size:17px;display:block;margin:1px 0}.nums6 span{font-size:8.5px;color:#8A919E;line-height:1.25;display:block}
.nums4{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:6px}.nums4 div{background:#F7F8FA;border-radius:9px;padding:8px 11px}.nums4 p{font-size:9.5px;color:#6B7280}.nums4 b{font-size:18px;display:block}.nums4 span{font-size:8.5px;color:#8A919E}
.ruim{background:#FEF2F2!important}.ruim b{color:#B91C1C}.azul{background:#EEF4FE!important}.azul b{color:${GTM}}
.tp td{padding:5px 6px;vertical-align:middle}.tp tr.sub td{padding:3px 6px;background:#FAFBFC}.tp tr.sub td.r b{font-size:10px;font-weight:600}.ind{padding-left:12px;font-size:10px;color:#4B5260;display:block;position:relative}.ind:before{content:'';position:absolute;left:3px;top:6px;width:5px;height:1px;background:#C4CAD3}.tp td.r b{display:block;font-size:11px}.tp td.r em{font-style:normal;font-size:8.5px;color:#8A919E}
.sb{display:block;font-style:normal;font-size:8.5px;color:#8A919E;margin-top:2px}.dup{white-space:nowrap}
.bar{display:inline-block;width:54px;height:6px;border-radius:3px;background:#EEF0F3;vertical-align:middle;overflow:hidden}.bar i{display:block;height:100%;border-radius:3px}
.pc{font-size:10px;font-weight:700;margin-left:6px;vertical-align:middle}
.stb{display:flex;border-radius:4px;overflow:hidden;gap:1px;background:#fff}.stb i{display:block;height:100%}
.stc{width:150px}.stq{display:flex;justify-content:space-between;font-size:8.5px;font-weight:700;margin-top:2px}
.lst{display:flex;gap:12px;font-size:9px;color:#4B5260;margin-top:6px;justify-content:flex-end}.lst i{display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:4px;vertical-align:-1px}
.agir{display:flex;flex-direction:column;gap:5px}.agir>div{display:flex;align-items:center;gap:10px;border:1px solid #EEF0F3;border-radius:8px;padding:7px 10px}.agir>div>b{font-size:16px;min-width:54px;color:#CC092F}.agir p{font-size:11px;font-weight:600}.agir span{font-size:9.5px;color:#6B7280}.agir em{margin-left:auto;font-style:normal;font-size:9px;background:#F1F3F6;border-radius:999px;padding:2px 8px;color:#4B5260}
.pn{font-size:11px;font-weight:700;margin:12px 0 5px}.pn span{font-weight:400;color:#8A919E;font-size:9.5px;margin-left:6px}
.alt{color:#B91C1C;font-weight:600;font-size:9.5px}.alt2{color:#B45309;font-size:9.5px}.ok{color:#15803D;font-size:9.5px}
.cg{display:grid;grid-template-columns:repeat(3,1fr);gap:7px;margin-bottom:7px}.cvs .pn{margin-top:10px}.cc{border:1px solid #E6E9EE;border-radius:9px;padding:8px 10px}.cc.cal{border-color:#FECACA;background:#FFFBFB}.cc p.mono{font-size:9px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ccm{display:flex;justify-content:space-between;align-items:center;margin:4px 0}.ccm b{font-size:16px;display:block}.ccm span{font-size:8.5px;color:#8A919E}.ccf{display:flex;justify-content:space-between;font-size:9px}
.two{display:grid;grid-template-columns:1fr 1fr;gap:14px}.two table{font-size:9.5px}
.hb div{display:grid;grid-template-columns:110px 1fr 30px;align-items:center;gap:6px;font-size:10px;padding:2.5px 0}.hb span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.hb i{height:9px;background:#F1F3F6;border-radius:4px;display:block}.hb em{display:block;height:100%;background:#E8667C;border-radius:4px}.hb b{text-align:right}
.big{display:flex;gap:18px;align-items:center;border:1px solid #E6E9EE;border-radius:10px;padding:12px 14px}.big>div>b{font-size:30px;color:${GA4.noAr}}.big p{font-size:10px;color:#4B5260}.big p span{color:#8A919E}
.stn{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:9px;color:#4B5260;margin-top:6px}.stn i{display:inline-block;width:7px;height:7px;border-radius:2px;margin-right:3px}.stn b{font-size:10px}
.mini3{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-bottom:6px}.mini3 div{background:#F7F8FA;border-radius:8px;padding:6px 9px}.mini3 b{font-size:15px;display:block}.mini3 p{font-size:9px;color:#6B7280}
.dd{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.dd>div{background:#F7F8FA;border-radius:9px;padding:9px 11px}.dd h3{font-size:10px;color:#6B7280;font-weight:600;margin-bottom:5px}.dd ol{list-style:none;font-size:11px}.dd li{display:flex;justify-content:space-between;padding:2px 0}.dd .ruim2 b{color:#B91C1C}
.hc td{padding:4px 4px}.hm{display:inline-block;min-width:40px;border-radius:5px;padding:3px 0;font-weight:700;font-size:10px;color:#fff}.hg{color:#15803D;font-weight:700;font-size:10.5px}
.hcel{position:relative;display:inline-block;min-width:36px;border-radius:5px;padding:3px 0;font-size:9.5px}.hcel em{position:absolute;inset:0;border-radius:5px}.hcel b{position:relative}
`;

const plural = (n: number, um: string, varios: string) => `${fmt(n)} ${n === 1 ? um : varios}`;
// PR 85: status contado em eventos (disparos), não em telas
const variacaoTxt = (v: number | null) => (v === null ? '<span class="neu">sem base para comparar</span>' : `<span class="${v < 0 ? 'neg' : v > 0 ? 'pos' : 'neu'}">${v < 0 ? '▼' : v > 0 ? '▲' : '='} ${Math.abs(v)}% na semana</span>`);

function linhaTendencia(serie: number[], cor: string, w = 96, h = 26): string {
  const s = serie.slice(-14);
  if (s.length < 2) return '';
  const mx = Math.max(...s), mn = Math.min(...s), amp = mx - mn || 1;
  const pts = s.map((v, i) => `${((i * w) / (s.length - 1)).toFixed(1)},${(h - 2 - ((v - mn) / amp) * (h - 4)).toFixed(1)}`).join(' ');
  return `<svg width="${w}" height="${h}"><polyline points="${pts}" fill="none" stroke="${cor}" stroke-width="1.6"/></svg>`;
}

/* ---------------- páginas ---------------- */

/** Legenda antes da tabela (Rafael: no fim ninguém lia) */
const comoLer = (quem: string) => `<div class="ler"><b>Como ler:</b> cada linha é um ${quem}. <b>Eventos</b> são as medições documentadas nos mapas (cada clique ou tela que o GA4 deve contar).
<b>100% homologados</b> são os mapas com tudo testado e aprovado. <b>Em GA4</b> é a parte dos mapas já na versão atual do Google Analytics.
Nas colunas de status, a cor mais forte é a maior parte; as cinco somam 100% dos eventos do ${quem}.
<div class="lst">${([['VALIDADO', 'testado e certo'], ['CORREÇÃO', 'testado com erro'], ['NOVO', 'ainda não testado'], ['EXCLUIR', 'saindo'], ['DESCONTINUAR', 'saindo']] as [OfficialStatus, string][]).map(([st, t]) => `<span><i style="background:${COR_STATUS[st]}"></i><b>${ROTULO_STATUS[st]}</b> ${t}</span>`).join('')}</div></div>`;

const celula = (p: number, cor: string) => `<td class="c"><span class="hcel"><em style="background:${cor};opacity:${(0.15 + (0.75 * p) / 100).toFixed(2)}"></em><b>${p}%</b></span></td>`;
function linhaCalor(x: GrupoRelatorio, opc: { sub?: boolean; separador?: boolean } = {}): string {
  const ga = ga4De(x);
  const nome = opc.sub ? `<span class="ind">${esc(x.nome)}</span>` : `<b>${esc(x.nome)}</b>`;
  return `<tr${opc.separador ? ' class="pg"' : ''}><td>${nome}</td><td class="c">${fmt(x.mapas)}</td><td class="c">${fmt(x.eventos)}</td>
<td class="c"><b style="font-size:10.5px">${parte(x.mapasHomologados, x.mapas)}%</b><em class="sb">${fmt(x.mapasHomologados)} de ${fmt(x.mapas)}</em></td>
<td class="c"><span class="hm" style="background:rgba(26,29,36,${(0.25 + (0.75 * ga) / 100).toFixed(2)})">${x.mapasClassificados ? `${ga}%` : '—'}</span></td>${STATUS_RELATORIO.map((st) => celula(parte(x.eventosStatus[st], eventosComStatus(x)), COR_STATUS[st])).join('')}</tr>`;
}
const cabCalor = (quem: string) => `<table class="hc"><thead><tr><th>${quem}</th><th class="c">Mapas</th><th class="c">Eventos</th><th class="c">100% homologados</th><th class="c">Em GA4</th>${STATUS_RELATORIO.map((st) => `<th class="c">${st === 'DESCONTINUAR' ? 'Descont.' : ROTULO_STATUS[st]}</th>`).join('')}</tr></thead><tbody>`;

/** 1. Por produto (ou por subproduto, quando é um produto só) */
function paginaPrincipal(d: DadosRelatorioCompleto): string[] {
  const t = d.totais, b = d.banco, um = Boolean(d.produto);
  const noBanco = (v: number) => (um ? ` · no banco, ${v}%` : '');
  const val = t.eventos ? validadosDe(t) : null, ga = t.mapasClassificados ? ga4De(t) : null;
  const topo = `${cabecalho(d.cab)}<div class="top2">
<div class="anel">${anel(val, 64, 8)}<div><p>Homologação</p><b>${val === null ? '—' : `${val}%`}</b><span>dos eventos já foram testados e aprovados${noBanco(validadosDe(b))}</span><span class="sep"><em>${fmt(t.mapasHomologados)} de ${fmt(t.mapas)} mapas</em> estão 100% homologados</span></div></div>
<div class="anel">${anel(ga, 64, 8, '#1A1D24')}<div><p>Mapas no GA4</p><b>${ga === null ? '—' : `${ga}%`}</b><span>dos mapas já usam o GA4, a versão atual do Google Analytics${noBanco(ga4De(b))}</span><span class="sep"><em>${plural(t.mapasLegado, 'mapa ainda usa', 'mapas ainda usam')}</em> a versão antiga, que o Google desligou</span></div></div></div>
<h2>Por ${um ? 'subproduto' : 'produto'}</h2>${comoLer(um ? 'subproduto' : 'produto')}`;
  // O que não couber vai para a folha seguinte no navegador (paginar.ts), com o cabeçalho da tabela repetido
  return [`${topo}${cabCalor(um ? 'Subproduto' : 'Produto')}${t.grupos.map((g) => linhaCalor(g)).join('')}</tbody></table>`];
}

/** 2. Por subproduto (todos ou alguns produtos): o produto como faixa e os subprodutos embaixo */
function paginaSubprodutos(d: DadosRelatorioCompleto): string[] {
  const linhas: string[] = [];
  for (const g of d.totais.grupos) {
    const subs = (g.subgrupos || []).filter((sg) => sg.mapas);
    linhas.push(linhaCalor(g, { separador: true }));
    if (subs.length === 1 && /^Sem subproduto$/.test(subs[0].nome)) continue;
    for (const sg of subs) linhas.push(linhaCalor(sg, { sub: true }));
  }
  const topo = `${cabecalhoCurto(d.cab)}<h2>Por subproduto <span class="h2n">cada produto em cinza, com os subprodutos logo abaixo</span></h2>`;
  return [`${topo}${cabCalor('Produto e subproduto')}${linhas.join('')}</tbody></table>`];
}

/** 3. Conversões: por situação e, dentro, por propriedade; todas em cartão */
function paginaConversoes(d: DadosRelatorioCompleto): string[] {
  const c = d.conversoes;
  if (!c.length) return [`${cabecalhoCurto(d.cab)}<h2>Conversões</h2><p class="nota">Ainda não há leitura das conversões do GA4${d.produto ? ' ligadas a este produto' : ''}.</p>`];
  const card = (x: ConversaoRelatorio) => `<div class="cc${x.alerta ? ' cal' : ''}"><p class="mono">★ ${esc(x.nome)}</p>
<div class="ccm"><div><b>${fmt(mediaDiaria(x.serie))}</b><span>por dia</span></div>${linhaTendencia(x.serie, x.alerta ? '#B91C1C' : '#1A1D24')}</div>
<div class="ccf">${x.alerta === 'Parou de chegar' ? '<span class="alt">Parou de chegar</span>' : variacaoTxt(x.variacao)}</div></div>`;
  const grupos: { titulo: string; texto: string; lista: ConversaoRelatorio[] }[] = [
    { titulo: 'Pararam ou caíram', texto: 'zeraram ou caíram pela metade em relação à semana anterior', lista: c.filter((x) => x.alerta) },
    { titulo: 'Sem mapa', texto: 'estão sendo contadas, mas ninguém documentou num mapa como e onde disparam', lista: c.filter((x) => !x.alerta && !x.documentada) },
    { titulo: 'Documentadas', texto: 'funcionando e com mapa no Confluence', lista: c.filter((x) => !x.alerta && x.documentada) },
  ];
  const blocos: string[] = [];
  for (const g of grupos) {
    if (!g.lista.length) continue;
    const props = [...new Set(g.lista.map((x) => x.propriedade))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
    let primeiro = true;
    for (const p of props) {
      const lista = g.lista.filter((x) => x.propriedade === p).sort((a, b) => mediaDiaria(b.serie) - mediaDiaria(a.serie));
      for (let i = 0; i < lista.length; i += 4) {
        const titulo = primeiro ? `<p class="grp">${g.titulo} · ${fmt(g.lista.length)} <span>${g.texto}</span></p>` : '';
        primeiro = false;
        // Cada bloco é uma peça só: título do grupo e da propriedade não ficam sozinhos no fim da folha
        blocos.push(`<div>${titulo}${i === 0 ? `<p class="pn">${esc(p)} <span>${plural(lista.length, 'conversão', 'conversões')}</span></p>` : ''}<div class="cg cg4">${lista.slice(i, i + 4).map(card).join('')}</div></div>`);
      }
    }
  }
  const caidas = grupos[0].lista.length, sem = grupos[1].lista.length, doc = grupos[2].lista.length;
  const topo = `${cabecalhoCurto(d.cab)}<h2>Conversões</h2>
<div class="ler"><b>O que é:</b> conversões são as ações que o banco conta como resultado no GA4 (por exemplo, conta aberta ou contratação). O número de cada cartão é a média por dia nos últimos 7 dias, comparada com os 7 anteriores.</div>
<div class="nums4"><div><p>Conversões</p><b>${fmt(c.length)}</b><span>no GA4</span></div><div class="${caidas ? 'ruim' : ''}"><p>Pararam ou caíram</p><b>${fmt(caidas)}</b><span>pedem atenção</span></div><div><p>Sem mapa</p><b>${fmt(sem)}</b><span>sem documentação</span></div><div><p>Documentadas</p><b>${fmt(doc)}</b><span>funcionando e com mapa</span></div></div>`;
  return [`${topo}<div class="cvs">${blocos.join('')}</div>`];
}

/** 4. O que está no mapa chega de verdade? Em linguagem simples */
function paginaGa4(d: DadosRelatorioCompleto): string {
  const pt = d.porTela, tags = d.tags, um = Boolean(d.produto);
  const bloco1 = pt && pt.telas
    ? `<div class="blc"><b style="color:${GA4.noAr}">${parte(pt.telasNoAr, pt.telas)}%</b><h3>das telas documentadas, no mínimo, foram vistas no GA4</h3>
<div class="stb" style="height:12px;margin-top:8px"><i style="width:${parte(pt.telasNoAr, pt.telas)}%;background:${GA4.noAr}"></i><i style="width:${100 - parte(pt.telasNoAr, pt.telas)}%;background:${GA4.claro}"></i></div>
<p>De ${fmt(pt.telas)} telas, o OMNI confirmou ${fmt(pt.telasNoAr)} chegando no GA4 nos últimos dias. O número real é maior: o OMNI ainda não reconhece todas as telas, então parte das outras ${fmt(pt.telas - pt.telasNoAr)} está no ar sem ter sido identificada.</p></div>`
    : '<div class="blc"><h3>Ainda sem conferência no GA4</h3><p>A comparação aparece depois da leitura do GA4.</p></div>';
  const fora = d.foraDoMapa.slice(0, 5);
  const bloco2 = um ? '' : `<div class="blc"><b>${fmt(d.foraDoMapa.length)}</b><h3>eventos chegam no GA4 sem documentação</h3>
<p>Coisas sendo medidas nos apps e sites que não estão em nenhum mapa: ninguém sabe ao certo o que medem nem se estão certas.</p>
${fora.length ? `<table><thead><tr><th>Os de maior volume</th><th class="r">Por dia</th><th>Onde</th></tr></thead><tbody>${fora.map((e) => `<tr><td class="mono">${esc(e.nome)}</td><td class="r">${fmt(e.mediaDia)}</td><td>${esc(e.propriedade)}</td></tr>`).join('')}</tbody></table>` : ''}</div>`;
  const bloco3 = um || !tags ? '' : `<div class="blc"><b style="color:${GTM}">${tags.documentadas === null ? '—' : `${tags.documentadas}%`}</b><h3>das tags do Tag Manager estão documentadas</h3>
<p>Tags são o que faz a medição disparar nos sites. ${plural(tags.semMapa.length, 'tag', 'tags')} de ${fmt(tags.custom)} não ${tags.semMapa.length === 1 ? 'tem' : 'têm'} mapa: se alguém mexer, não há referência do que deveriam fazer.</p></div>`;
  return `${cabecalhoCurto(d.cab)}<h2>O que está documentado chega de verdade?</h2>
<div class="ler">O OMNI compara o que os mapas do Confluence dizem que deveria ser medido com o que de fato chega no Google Analytics (GA4) e no Tag Manager.</div>${bloco1}${bloco2}${bloco3}`;
}

export function relatorioCompleto(d: DadosRelatorioCompleto): string {
  const um = Boolean(d.produto);
  // Ordem aprovada em 23/12: por produto, por subproduto, conversões, mapa × o que chega
  const ordem: PaginaRelatorio[] = ['principal', 'subprodutos', 'conversoes', 'ga4'];
  const folhas = ordem.filter((p) => p === 'principal' || d.paginas.includes(p)).filter((p) => !(um && p === 'subprodutos')).flatMap((p) => {
    switch (p) {
      case 'principal': return paginaPrincipal(d);
      case 'subprodutos': return paginaSubprodutos(d);
      case 'conversoes': return paginaConversoes(d);
      default: return [paginaGa4(d)];
    }
  });
  return documento(folhas, d.cab, CSS);
}
