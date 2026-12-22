/**
 * Relatório de mensuração em várias páginas (PR 80), no desenho aprovado nos mocks de 21/12.
 * Todos ou alguns produtos: visão do banco, comparando produtos (até 6 páginas).
 * Um produto só: visão do produto, por subproduto e comparada com o banco (até 5 páginas).
 * Cores: status de tela só onde o assunto é status; GA4 nos tons do GA4; Tag Manager no azul do GTM.
 * Tudo em HTML com SVG embutido: a mesma página vira prévia, PDF do servidor e impressão.
 */
import { anel, cabecalho, documento, esc, fmt, negrito, type AcaoRelatorio, type Cabecalho } from './relatorio';
import {
  STATUS_RELATORIO, ga4De, homologacaoDe, mediaDiaria, parte,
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
const barra = (p: number, cor = VERDE) => `<span class="bar"><i style="width:${p}%;background:${cor}"></i></span><span class="pc">${p}%</span>`;
const valores = (g: GrupoRelatorio) => STATUS_RELATORIO.map((s) => g.status[s]);
function barraStatus(nums: number[], alt = 7): string {
  const t = nums.reduce((a, b) => a + b, 0) || 1;
  return `<div class="stb" style="height:${alt}px">${nums.map((n, i) => (n ? `<i style="width:${((100 * n) / t).toFixed(1)}%;background:${COR_STATUS[STATUS_RELATORIO[i]]}"></i>` : '')).join('')}</div>`;
}
const statusComNumeros = (nums: number[]) => `${barraStatus(nums)}<div class="stq">${nums.map((n, i) => `<span style="color:${COR_STATUS[STATUS_RELATORIO[i]]}">${fmt(n)}</span>`).join('')}</div>`;
const legendaStatus = () => `<div class="lst">${STATUS_RELATORIO.map((s) => `<span><i style="background:${COR_STATUS[s]}"></i>${ROTULO_STATUS[s]}</span>`).join('')}</div>`;
const variacaoTxt = (v: number | null) => (v === null ? '<span class="neu">sem base para comparar</span>' : `<span class="${v < 0 ? 'neg' : v > 0 ? 'pos' : 'neu'}">${v < 0 ? '▼' : v > 0 ? '▲' : '='} ${Math.abs(v)}% na semana</span>`);

function linhaTendencia(serie: number[], cor: string, w = 96, h = 26): string {
  const s = serie.slice(-14);
  if (s.length < 2) return '';
  const mx = Math.max(...s), mn = Math.min(...s), amp = mx - mn || 1;
  const pts = s.map((v, i) => `${((i * w) / (s.length - 1)).toFixed(1)},${(h - 2 - ((v - mn) / amp) * (h - 4)).toFixed(1)}`).join(' ');
  return `<svg width="${w}" height="${h}"><polyline points="${pts}" fill="none" stroke="${cor}" stroke-width="1.6"/></svg>`;
}

/* ---------------- páginas ---------------- */

function paginaPrincipal(d: DadosRelatorioCompleto): string[] {
  const t = d.totais, b = d.banco, um = Boolean(d.produto);
  const doBanco = (n: number, de: number) => (um ? `${parte(n, de)}% do banco` : '');
  const nums = [
    um ? ['Mapas', fmt(t.mapas), doBanco(t.mapas, b.mapas)] : ['Produtos', fmt(t.grupos.length), plural(t.subprodutos, 'subproduto', 'subprodutos')],
    um ? ['Subprodutos', fmt(t.grupos.length), `de ${fmt(b.subprodutos)} no banco`] : ['Mapas', fmt(t.mapas), `${plural(d.mapasHomologados, 'mapa', 'mapas')} 100% homologado${d.mapasHomologados === 1 ? '' : 's'}`],
    ['Telas', fmt(t.telas), um ? doBanco(t.telas, b.telas) : `${fmt(t.status.VALIDADO)} validadas`],
    ['Eventos', fmt(t.eventos), um ? doBanco(t.eventos, b.eventos) : 'documentados nos mapas'],
    ['CTAs', fmt(t.ctas), um ? doBanco(t.ctas, b.ctas) : 'valores de element_name'],
    ['Conversões', fmt(d.conversoes.length), d.conversoes.length ? `key events em ${plural(new Set(d.conversoes.map((c) => c.propriedade)).size, 'propriedade', 'propriedades')}` : 'sem leitura do GA4'],
  ];
  const comBanco = (v: number | null, vb: number | null) => (um && vb !== null ? ` · banco ${vb}%` : '');
  const ind = [
    { t: 'Homologação', v: t.telas ? homologacaoDe(t) : null, d: `${fmt(t.status.VALIDADO)} de ${fmt(t.telas)} telas${comBanco(homologacaoDe(t), homologacaoDe(b))}` },
    { t: 'Mapas em GA4', v: t.mapasClassificados ? ga4De(t) : null, d: `${plural(t.mapasLegado, 'mapa ainda', 'mapas ainda')} em Universal Analytics (GA3)${comBanco(ga4De(t), ga4De(b))}` },
    { t: 'Tags documentadas', v: um ? null : d.tags?.documentadas ?? null, d: um ? 'por contêiner, no relatório do banco' : d.tags ? `${fmt(d.tags.custom - d.tags.semMapa.length)} de ${fmt(d.tags.custom)} tags Custom Event` : 'sem leitura do Tag Manager' },
    { t: 'Eventos documentados', v: um ? null : d.eventosDocumentados, d: um ? 'por propriedade, no relatório do banco' : d.propriedades ? `em ${plural(d.propriedades, 'propriedade', 'propriedades')} GA4` : 'sem leitura do GA4' },
  ];
  const k4 = `<div class="k4">${ind.map((k) => `<div class="k">${anel(k.v)}<div><p>${k.t}</p><b>${k.v === null ? '—' : `${k.v}%`}</b><span class="neu">${esc(k.d)}</span></div></div>`).join('')}</div>`;
  const linha = (g: GrupoRelatorio, sub: boolean) => `<tr class="${sub ? 'sub' : 'prod'}"><td>${sub ? `<span class="ind">${esc(g.nome)}</span>` : `<b>${esc(g.nome)}</b>`}</td>
<td class="r"><b>${fmt(g.mapas)}</b><em>${parte(g.mapas, t.mapas)}%</em></td>
<td class="r"><b>${fmt(g.eventos)}</b><em>${parte(g.eventos, t.eventos)}%</em></td>
<td class="r"><b>${fmt(g.ctas)}</b><em>${parte(g.ctas, t.ctas)}%</em></td>
<td><div class="dup">${barra(homologacaoDe(g))}</div><em class="sb">${fmt(g.status.VALIDADO)} de ${fmt(g.telas)} telas</em></td>
<td><div class="dup">${barra(ga4De(g), '#1A1D24')}</div><em class="sb">${fmt(g.mapasGa4)} de ${fmt(g.mapasClassificados)} mapas</em></td>
<td class="stc">${statusComNumeros(valores(g))}</td></tr>`;
  // Produto e, logo abaixo, os seus subprodutos (todos ou alguns produtos); um produto só já vem por subproduto
  const linhas: string[] = [];
  for (const g of t.grupos) {
    linhas.push(linha(g, false));
    if (!um && g.subgrupos && !(g.subgrupos.length === 1 && g.subgrupos[0].mapas === g.mapas && /^Sem subproduto$/.test(g.subgrupos[0].nome))) {
      for (const sg of g.subgrupos) linhas.push(linha(sg, true));
    }
  }
  const quem = um ? 'subproduto' : 'produto';
  const cabTabela = `<table class="tp"><thead><tr><th>${um ? 'Subproduto' : 'Produto e subproduto'}</th><th class="r">Mapas</th><th class="r">Eventos</th><th class="r">CTAs</th><th>Homologação</th><th>Em GA4</th><th>Status das telas</th></tr></thead><tbody>`;
  const topo = `${cabecalho(d.cab)}${d.resumo ? `<p class="resumo">${negrito(d.resumo)}</p>` : ''}
<div class="nums6">${nums.map(([a, v, s]) => `<div><p>${a}</p><b>${v}</b><span>${esc(s)}</span></div>`).join('')}</div>${k4}
<h2>Por ${quem} <span class="h2n">número e % do total ${um ? 'do produto' : 'do recorte'}${um ? '' : ' · subprodutos logo abaixo de cada produto'}</span></h2>`;
  const partes = fatiar(linhas, 16, 24);
  return partes.map((p, i) => `${i === 0 ? topo : `${cabecalho(d.cab)}<h2>Por ${quem} <span class="h2n">continuação</span></h2>`}${cabTabela}${p.join('')}</tbody></table>${i === partes.length - 1 ? legendaStatus() : ''}`);
}

/** Divide uma lista em páginas: a primeira cabe menos (tem o topo), as outras cabem mais */
function fatiar<T>(itens: T[], primeira: number, demais: number): T[][] {
  if (itens.length <= primeira) return [itens];
  const out = [itens.slice(0, primeira)];
  for (let i = primeira; i < itens.length; i += demais) out.push(itens.slice(i, i + demais));
  return out;
}

function paginaConversoes(d: DadosRelatorioCompleto): string[] {
  const c = d.conversoes;
  if (!c.length) return [`${cabecalho(d.cab)}<h2>Conversões</h2><p class="nota">Nenhuma conversão personalizada (key event) do GA4 ${d.produto ? 'ligada aos mapas deste produto' : 'na base'}. Sincronize o GA4 e o GTM em Fontes.</p>`];
  const caidas = c.filter((x) => x.alerta).length, sem = c.filter((x) => !x.documentada).length;
  const props = [...new Set(c.map((x) => x.propriedade))];
  // PR 83: o relatório mostra o que pede atenção (caíram, pararam) e as 6 maiores estáveis; o resto fica no Painel
  const estaveis = c.filter((x) => !x.alerta).sort((a, b) => mediaDiaria(b.serie) - mediaDiaria(a.serie));
  const mostradas = new Set([...c.filter((x) => x.alerta), ...estaveis.slice(0, 6)]);
  const foraDaLista = c.length - mostradas.size;
  const card = (x: ConversaoRelatorio) => `<div class="cc${x.alerta ? ' cal' : ''}"><p class="mono">★ ${esc(x.nome)}</p>
<div class="ccm"><div><b>${fmt(mediaDiaria(x.serie))}</b><span>por dia</span></div>${linhaTendencia(x.serie, x.alerta ? '#B91C1C' : '#1A1D24')}</div>
<div class="ccf">${variacaoTxt(x.variacao)}<span>${x.alerta ? `<span class="alt">${esc(x.alerta)}</span>` : x.documentada ? 'Documentada' : '<span class="alt2">Sem mapa</span>'}</span></div></div>`;
  // Blocos de até 3 cards (uma linha) com o nome da propriedade antes da primeira linha dela
  const blocos: string[] = [];
  for (const p of props) {
    const lista = c.filter((x) => x.propriedade === p && mostradas.has(x)).sort((a, b) => Number(Boolean(b.alerta)) - Number(Boolean(a.alerta)) || mediaDiaria(b.serie) - mediaDiaria(a.serie));
    if (!lista.length) continue;
    for (let i = 0; i < lista.length; i += 3) {
      blocos.push(`${i === 0 ? `<p class="pn">${esc(p)} <span>${plural(lista.length, 'conversão', 'conversões')}</span></p>` : ''}<div class="cg">${lista.slice(i, i + 3).map(card).join('')}</div>`);
    }
  }
  const topo = `${cabecalho(d.cab)}<h2>Conversões <span class="h2n">key events (★) personalizados do GA4 · média por dia nos últimos 7 dias, comparada com os 7 anteriores</span></h2>
<div class="nums4"><div><p>Conversões</p><b>${fmt(c.length)}</b><span>em ${plural(props.length, 'propriedade', 'propriedades')}</span></div><div class="${caidas ? 'ruim' : ''}"><p>Caíram ou pararam</p><b>${fmt(caidas)}</b><span>caíram pela metade ou zeraram</span></div><div><p>Sem mapa</p><b>${fmt(sem)}</b><span>disparam sem documentação</span></div><div><p>Documentadas</p><b>${fmt(c.length - sem)} de ${fmt(c.length)}</b><span>com mapa no Confluence</span></div></div>`;
  const partes = fatiar(blocos, 8, 11);
  const nota = foraDaLista ? `<p class="nota">Mais ${plural(foraDaLista, 'conversão estável', 'conversões estáveis')} no Painel (Detalhes › Eventos de conversão).</p>` : '';
  return partes.map((p, i) => `${i === 0 ? topo : `${cabecalho(d.cab)}<h2>Conversões <span class="h2n">continuação</span></h2>`}<div class="cvs">${p.join('')}</div>${i === partes.length - 1 ? nota : ''}`);
}

function paginaCtas(d: DadosRelatorioCompleto): string {
  const l = d.ctas;
  if (!l) return `${cabecalho(d.cab)}<h2>CTAs</h2><p class="nota">Nenhum mapa ${d.produto ? 'deste produto ' : ''}usa element_name nos códigos de disparo.</p>`;
  const fora = l.linhas.filter((x) => x.situacao === 'fora').length;
  // O mesmo CTA escrito de vários jeitos: agrupa as grafias pelo valor sugerido
  const grupos = new Map<string, { grafias: Set<string>; telas: number }>();
  for (const p of l.paraPadronizar) {
    const g = grupos.get(p.sugestao) || { grafias: new Set([p.sugestao]), telas: l.linhas.find((x) => x.valor === p.sugestao)?.telas || 0 };
    g.grafias.add(p.valor); g.telas += p.telas;
    grupos.set(p.sugestao, g);
  }
  const multi = [...grupos.entries()].sort((a, b) => b[1].grafias.size - a[1].grafias.size || b[1].telas - a[1].telas);
  const ondeAparece = (valor: string) => [...new Set(l.ocorrencias.filter((o) => o.valor === valor).map((o) => (d.produto ? o.sub : o.produto)))].slice(0, 3).join(', ');
  const porGrupo = d.totais.grupos.filter((g) => g.ctas).sort((a, b) => b.ctas - a.ctas).slice(0, 14);
  const mx = Math.max(1, ...porGrupo.map((g) => g.ctas));
  return `${cabecalho(d.cab)}<h2>CTAs <span class="h2n">valores de ${esc(l.chave)} documentados nos mapas</span></h2>
<div class="nums4"><div><p>CTAs nas telas</p><b>${fmt(l.ocorrencias.length)}</b><span>ocorrências</span></div><div><p>Valores diferentes</p><b>${fmt(l.distintos)}</b><span>CTAs únicos</span></div><div class="${grupos.size ? 'ruim' : ''}"><p>Escritos de mais de um jeito</p><b>${fmt(grupos.size)}</b><span>${parte(grupos.size, l.distintos)}% dos valores</span></div><div><p>Fora do padrão</p><b>${fmt(fora)}</b><span>maiúscula, espaço ou acento</span></div></div>
<div class="two"><div><h2>CTAs por ${d.produto ? 'subproduto' : 'produto'}</h2><div class="hb">${porGrupo.map((g) => `<div><span>${esc(g.nome)}</span><i><em style="width:${((100 * g.ctas) / mx).toFixed(0)}%"></em></i><b>${fmt(g.ctas)}</b></div>`).join('')}</div></div>
<div><h2>Mais usados</h2><table><thead><tr><th>CTA</th><th class="r">Telas</th><th class="r">Mapas</th><th>Grafias</th></tr></thead><tbody>${l.linhas.slice(0, 10).map((x) => { const n = grupos.get(x.valor)?.grafias.size || 1; return `<tr><td class="mono">${esc(x.valor)}</td><td class="r">${fmt(x.telas)}</td><td class="r">${fmt(x.mapas.length)}</td><td>${n === 1 ? '<span class="ok">1 só</span>' : `<span class="alt">${n} jeitos</span>`}</td></tr>`; }).join('')}</tbody></table></div></div>
<h2>O mesmo CTA escrito de jeitos diferentes <span class="h2n">os que mais aparecem</span></h2>${multi.length ? `<table><thead><tr><th>CTA</th><th>Grafias encontradas</th><th class="r">Telas</th><th>${d.produto ? 'Subprodutos' : 'Produtos'}</th></tr></thead><tbody>${multi.slice(0, 8).map(([v, g]) => `<tr><td class="mono"><b>${esc(v)}</b></td><td>${[...g.grafias].map((x) => `<span class="chip mono">${esc(x)}</span>`).join('')}</td><td class="r">${fmt(g.telas)}</td><td>${esc(ondeAparece(v))}</td></tr>`).join('')}</tbody></table>` : '<p class="nota">Nenhum CTA parece escrito de dois jeitos.</p>'}`;
}

function paginaGa4(d: DadosRelatorioCompleto): string {
  const pt = d.porTela;
  const topo = pt && pt.telas
    ? (() => {
      const nao = pt.telas - pt.telasNoAr;
      return `<div class="big"><div><b>${parte(pt.telasNoAr, pt.telas)}%</b><p>das telas conferidas estão no ar<br><span>${fmt(pt.telasNoAr)} de ${fmt(pt.telas)}</span></p></div><div style="flex:1">
<div class="stb" style="height:14px"><i style="width:${parte(pt.telasNoAr, pt.telas)}%;background:${GA4.noAr}"></i><i style="width:${parte(nao, pt.telas)}%;background:${GA4.claro}"></i></div>
<div class="stn"><span><i style="background:${GA4.noAr}"></i>No ar <b>${fmt(pt.telasNoAr)}</b> · ${parte(pt.telasNoAr, pt.telas)}%</span><span><i style="background:${GA4.claro}"></i>Não chegou nos últimos dias <b>${fmt(nao)}</b> · ${parte(nao, pt.telas)}%</span></div></div></div>`;
    })()
    : '<p class="nota">A conferência por tela aparece depois da sincronização do GA4 (Fontes).</p>';
  const fora = d.foraDoMapa.slice(0, 8);
  const tags = d.tags;
  return `${cabecalho(d.cab)}<h2>GA4: o que o mapa promete × o que chega <span class="h2n">telas dos mapas conferidas nas propriedades GA4</span></h2>${topo}
<div class="two"><div><h2>Eventos personalizados sem mapa <span class="h2n">${fmt(d.foraDoMapa.length)} no total · média por dia</span></h2>${fora.length ? `<table><thead><tr><th>Evento personalizado</th><th class="r">Média/dia</th><th>Propriedade</th></tr></thead><tbody>${fora.map((e) => `<tr><td class="mono">${esc(e.nome)}</td><td class="r">${fmt(e.mediaDia)}</td><td>${esc(e.propriedade)}</td></tr>`).join('')}</tbody></table>` : `<p class="nota">${d.produto ? 'Eventos sem mapa não têm produto: veja no relatório do banco.' : 'Nenhum evento chegando sem mapa.'}</p>`}</div>
<div><h2>Tag Manager ${tags ? `<span class="h2n">${plural(tags.custom, 'tag Custom Event', 'tags Custom Event')} em ${plural(tags.conteineres, 'contêiner', 'contêineres')}</span>` : ''}</h2>${tags ? `<div class="mini3"><div><b style="color:${GTM}">${tags.documentadas === null ? '—' : `${tags.documentadas}%`}</b><p>documentadas</p></div><div class="azul"><b>${fmt(tags.semMapa.length)}</b><p>sem mapa</p></div><div><b>${fmt(tags.pausadas)}</b><p>pausadas</p></div></div>
<table><thead><tr><th>Tag</th><th>Contêiner</th><th>Situação</th></tr></thead><tbody>${tags.semMapa.slice(0, 7).map((t) => `<tr><td class="mono" style="white-space:normal">${esc(t.nome)}</td><td>${esc(t.conteiner)}</td><td style="color:${GTM};font-size:9.5px">${t.pausada ? 'pausada' : 'sem mapa'}</td></tr>`).join('')}</tbody></table>` : `<p class="nota">${d.produto ? 'As tags ficam no relatório do banco: o Tag Manager não separa por produto.' : 'Sem leitura do Tag Manager.'}</p>`}</div></div>`;
}

function paginaAgir(d: DadosRelatorioCompleto): string {
  const s = d.saude, um = Boolean(d.produto);
  const acoes = d.acoes.slice(0, 5);
  const atencao = s.atencao.slice(0, 8);
  return `${cabecalho(d.cab)}<h2>Onde agir ${um ? `em ${esc(d.produto)}` : 'primeiro'}</h2>${acoes.length ? `<div class="agir">${acoes.map((a) => `<div><b>${fmt(a.valor)}</b><div><p>${esc(a.texto)}</p><span>${esc(a.detalhe)}</span></div><em>${esc(a.fonte)}</em></div>`).join('')}</div>` : '<p class="nota">Nada pedindo ação agora.</p>'}
<h2>Saúde dos mapas <span class="h2n">fila de revisão por urgência</span></h2>
<div class="nums4"><div><p>Em dia</p><b>${parte(s.emDia, s.avaliados)}%</b><span>${fmt(s.emDia)} de ${fmt(s.avaliados)} mapas</span></div><div class="${s.correcaoEsquecida ? 'ruim' : ''}"><p>Correção esquecida</p><b>${fmt(s.correcaoEsquecida)}</b><span>mapas com correção parada</span></div><div><p>Parados</p><b>${fmt(s.parados)}</b><span>telas em Novo sem andar</span></div><div><p>Desperdício</p><b>${fmt(s.desperdicio)}</b><span>telas nunca validadas</span></div></div>
${um && atencao.length ? `<h2>Mapas que mais pedem atenção <span class="h2n">ordenados por telas em correção</span></h2><table class="tp"><thead><tr><th>Mapa</th><th class="r">Telas</th><th>Status das telas</th><th>Responsável</th><th>Alerta</th></tr></thead><tbody>${atencao.map((m) => { const n = STATUS_RELATORIO.map((x) => m.status[x]); return `<tr><td><b style="font-size:10.5px">${esc(m.titulo)}</b></td><td class="r">${fmt(n.reduce((a, b) => a + b, 0))}</td><td class="stc">${statusComNumeros(n)}</td><td>${esc(m.responsavel)}</td><td>${m.alerta ? `<span class="alt">${esc(m.alerta)}</span>` : '<span class="neu">—</span>'}</td></tr>`; }).join('')}</tbody></table>` : ''}
${s.quem.length ? `<h2>Quem precisa agir</h2><table class="tp"><thead><tr><th>Responsável</th><th class="r">Mapas na fila</th><th class="r">Correção esquecida</th></tr></thead><tbody>${s.quem.slice(0, 8).map((q) => `<tr><td><b>${esc(q.nome)}</b></td><td class="r">${fmt(q.mapas)}</td><td class="r">${q.correcaoEsquecida ? `<span class="alt">${fmt(q.correcaoEsquecida)}</span>` : '0'}</td></tr>`).join('')}</tbody></table>` : ''}
${!um && d.docsVencidos.length ? `<h2>Documentos do time <span class="h2n">${plural(d.docsVencidos.length, 'com revisão vencida', 'com revisão vencida')}</span></h2><table><thead><tr><th>Documento</th><th>Revisão</th></tr></thead><tbody>${d.docsVencidos.slice(0, 5).map((x) => `<tr><td>${esc(x.titulo)}</td><td><span class="alt">vencida há ${plural(x.dias, 'dia', 'dias')}</span></td></tr>`).join('')}</tbody></table>` : ''}`;
}

function paginaCalor(d: DadosRelatorioCompleto): string {
  const g = d.totais.grupos;
  const top = (lista: GrupoRelatorio[], f: (x: GrupoRelatorio) => string) => lista.slice(0, 3).map((x) => `<li><span>${esc(x.nome)}</span><b>${f(x)}</b></li>`).join('');
  const comTelas = g.filter((x) => x.telas);
  const dd = `<div class="dd"><div><h3>Mais homologados</h3><ol>${top([...comTelas].sort((a, b) => homologacaoDe(b) - homologacaoDe(a)), (x) => `${homologacaoDe(x)}%`)}</ol></div>
<div><h3>Mais telas em correção</h3><ol class="ruim2">${top([...g].sort((a, b) => b.status['CORREÇÃO'] - a.status['CORREÇÃO']), (x) => fmt(x.status['CORREÇÃO']))}</ol></div>
<div><h3>Mais CTAs</h3><ol>${top([...g].sort((a, b) => b.ctas - a.ctas), (x) => fmt(x.ctas))}</ol></div></div>`;
  const cel = (p: number, cor: string) => `<td class="c"><span class="hcel"><em style="background:${cor};opacity:${(0.15 + (0.75 * p) / 100).toFixed(2)}"></em><b>${p}%</b></span></td>`;
  const linhas = g.map((x) => {
    const ga = ga4De(x);
    return `<tr><td><b>${esc(x.nome)}</b></td><td class="c">${fmt(x.mapas)}</td><td class="c">${fmt(x.eventos)}</td><td class="c">${fmt(x.ctas)}</td><td class="c"><span class="hg">${homologacaoDe(x)}%</span></td>
<td class="c"><span class="hm" style="background:rgba(26,29,36,${(0.25 + (0.75 * ga) / 100).toFixed(2)})">${ga}%</span></td>${STATUS_RELATORIO.map((s) => cel(parte(x.status[s], x.telas), COR_STATUS[s])).join('')}</tr>`;
  }).join('');
  return `${cabecalho(d.cab)}<h2>Destaques</h2>${dd}<h2>Por produto <span class="h2n">cor mais forte = número maior</span></h2>
<table class="hc"><thead><tr><th>Produto</th><th class="c">Mapas</th><th class="c">Eventos</th><th class="c">CTAs</th><th class="c">Homologação</th><th class="c">Em GA4</th>${STATUS_RELATORIO.map((s) => `<th class="c">${s === 'DESCONTINUAR' ? 'Descont.' : ROTULO_STATUS[s]}</th>`).join('')}</tr></thead><tbody>${linhas}</tbody></table>
<p class="nota">Status: percentual das telas de cada produto. Validado + Correção + Novo + Excluir + Descontinuar = 100%.</p>`;
}

export function relatorioCompleto(d: DadosRelatorioCompleto): string {
  const um = Boolean(d.produto);
  // Ordem aprovada (21/12): principal, mapa de calor, conversões, CTAs, GA4 e GTM, onde agir
  const ordem: PaginaRelatorio[] = ['principal', 'calor', 'conversoes', 'ctas', 'ga4', 'agir'];
  const folhas = ordem.filter((p) => p === 'principal' || d.paginas.includes(p)).filter((p) => !(um && p === 'calor')).flatMap((p) => {
    switch (p) {
      case 'principal': return paginaPrincipal(d);
      case 'calor': return [paginaCalor(d)];
      case 'conversoes': return paginaConversoes(d);
      case 'ctas': return [paginaCtas(d)];
      case 'ga4': return [paginaGa4(d)];
      default: return [paginaAgir(d)];
    }
  });
  return documento(folhas, d.cab, CSS);
}
