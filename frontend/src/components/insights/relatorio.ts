/**
 * Relatórios em PDF da Insights. Cada função devolve um documento HTML completo,
 * em folhas A4, com CSS e gráficos em SVG embutidos (nada vem da rede).
 * O mesmo HTML vira a prévia da janela, o PDF do servidor e a impressão do navegador.
 */
import type { FotoInsights, PainelMapas, ProdutoPainel } from '../../domain/insights/painel';
import { fimDeCadaMes, nomeDoMes } from '../../domain/insights/painel';
import type { LevantamentoCtas, OcorrenciaValor } from '../../domain/parametros/valores';
import { ROTULO_SITUACAO_VALOR } from '../../domain/parametros/valores';

const VERMELHO = '#CC092F';
/** Progresso em verde claro (positivo); o vermelho claro fica só na faixa do resumo. */
const PROGRESSO = '#6CC79A';
const TRILHA = '#E6F5EC';
const MARCA = '#E8667C';

export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const fmt = (n: number) => n.toLocaleString('pt-BR');
/** **negrito** do resumo → <b> (o resto escapado) */
const negrito = (t: string) => esc(t).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');

export interface Cabecalho {
  titulo: string;
  subtitulo: string;
  geradoEm: Date;
  geradoPor: string;
  fontes: string;
}

export interface IndicadorRelatorio { titulo: string; valor: number | null; variacao: number | null }
export interface AcaoRelatorio { valor: number; texto: string; detalhe: string; fonte: string }

const CSS = `
@page { size: A4; margin: 0; }
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: 'Bradesco Sans', 'Rethink Sans', 'Segoe UI', Arial, sans-serif; color: #1A1D24; background: #fff; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.folha { width: 210mm; height: 297mm; padding: 13mm 14mm 18mm; position: relative; overflow: hidden; page-break-after: always; break-after: page; }
.folha:last-child { page-break-after: auto; break-after: auto; }
.cab { display: flex; justify-content: space-between; align-items: flex-start; padding-bottom: 12px; border-bottom: 2px solid ${VERMELHO}; }
.marca { display: flex; align-items: center; gap: 7px; font-weight: 800; font-size: 12px; letter-spacing: .05em; color: ${VERMELHO}; }
.marca i { width: 15px; height: 15px; border-radius: 50%; background: ${VERMELHO}; display: inline-block; }
h1 { font-size: 22px; letter-spacing: -.02em; margin-top: 8px; }
.sub { font-size: 11.5px; color: #6B7280; margin-top: 3px; }
.meta { font-size: 10px; color: #6B7280; text-align: right; line-height: 1.6; }
h2 { font-size: 12px; font-weight: 700; margin: 16px 0 7px; }
.resumo { font-size: 12.5px; line-height: 1.6; margin-top: 14px; padding: 10px 12px; border-left: 3px solid ${MARCA}; background: #FFF8F9; }
.k4 { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-top: 12px; }
.k3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-top: 12px; }
.k { border: 1px solid #E6E9EE; border-radius: 9px; padding: 9px 11px; display: flex; gap: 9px; align-items: center; }
.k p { font-size: 9.5px; color: #6B7280; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.k > div { min-width: 0; }
.k .pos, .k .neg, .k .neu { white-space: nowrap; font-size: 9px; }
.k b { font-size: 18px; display: block; }
.pos { color: #15803D; font-weight: 600; font-size: 9.5px; } .neg { color: #B91C1C; font-weight: 600; font-size: 9.5px; } .neu { color: #6B7280; font-size: 9.5px; }
table { width: 100%; border-collapse: collapse; font-size: 10.5px; }
th { font-size: 9.5px; color: #6B7280; text-align: left; font-weight: 600; padding: 5px 6px; border-bottom: 1px solid #E6E9EE; }
td { padding: 5px 6px; border-bottom: 1px solid #F0F2F5; vertical-align: middle; }
.r { text-align: right; } .c { text-align: center; }
.cor { display: inline-block; min-width: 46px; text-align: center; border-radius: 5px; padding: 2px 0; font-weight: 700; color: #14532D; }
.chip { font-size: 9px; background: #F1F3F6; border-radius: 999px; padding: 2px 7px; white-space: nowrap; margin-right: 3px; display: inline-block; }
.mono { font-family: 'Consolas', 'Courier New', monospace; }
.nota { font-size: 9.5px; color: #6B7280; margin-top: 8px; line-height: 1.5; }
.leg { display: flex; gap: 14px; font-size: 9.5px; color: #4B5260; margin-top: 2px; }
.leg i { display: inline-block; width: 12px; height: 3px; border-radius: 2px; margin-right: 5px; vertical-align: middle; }
.alerta { color: #B45309; }
.rod { position: absolute; left: 14mm; right: 14mm; bottom: 9mm; display: flex; justify-content: space-between; gap: 16px; font-size: 8.5px; color: #9AA1AD; border-top: 1px solid #F0F2F5; padding-top: 6px; }
`;

function documento(folhas: string[], cab: Cabecalho): string {
  const total = folhas.length;
  const corpo = folhas.map((f, i) => `<section class="folha">${f}<div class="rod"><span>Fontes: ${esc(cab.fontes)}</span><span>Página ${i + 1} de ${total}</span></div></section>`).join('');
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(cab.titulo)}</title><style>${CSS}</style></head><body>${corpo}</body></html>`;
}

function cabecalho(cab: Cabecalho): string {
  const quando = cab.geradoEm.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(',', ' às');
  return `<div class="cab"><div><span class="marca"><i></i>OMNI</span><h1>${esc(cab.titulo)}</h1><p class="sub">${esc(cab.subtitulo)}</p></div>
<div class="meta">Gerado em ${esc(quando)}<br>${cab.geradoPor ? `por ${esc(cab.geradoPor)}<br>` : ''}Bradesco · MarTech</div></div>`;
}

function anel(valor: number | null, tam = 40, esp = 5): string {
  const r = (tam - esp) / 2;
  const c = 2 * Math.PI * r;
  const v = valor === null ? 0 : Math.max(0, Math.min(100, valor));
  return `<svg width="${tam}" height="${tam}" viewBox="0 0 ${tam} ${tam}"><circle cx="${tam / 2}" cy="${tam / 2}" r="${r}" fill="none" stroke="${TRILHA}" stroke-width="${esp}"/>${
    v > 0 ? `<circle cx="${tam / 2}" cy="${tam / 2}" r="${r}" fill="none" stroke="${PROGRESSO}" stroke-width="${esp}" stroke-linecap="round" stroke-dasharray="${(c * v) / 100} ${c}" transform="rotate(-90 ${tam / 2} ${tam / 2})"/>` : ''}</svg>`;
}

const variacao = (v: number | null) => (v === null ? '<span class="neu">histórico começa agora</span>' : v === 0 ? '<span class="neu">estável em 30 dias</span>'
  : `<span class="${v > 0 ? 'pos' : 'neg'}">${v > 0 ? '▲' : '▼'} ${Math.abs(v)} p.p. em 30 dias</span>`);

const celulaCor = (p: number | null) => (p === null ? '<span class="neu">—</span>' : `<span class="cor" style="background:rgba(108,199,154,${(0.12 + 0.5 * p / 100).toFixed(2)})">${p}%</span>`);

function graficoEvolucao(historico: FotoInsights[]): string {
  const meses = fimDeCadaMes(historico, 6);
  const porMes = meses.length >= 2;
  const pts = porMes ? meses : historico.slice(-30);
  if (pts.length < 2) return '<p class="nota">A evolução começou a ser registrada: o gráfico aparece a partir do segundo dia de histórico.</p>';
  const W = 680, H = 150, esq = 34, dir = 40, topo = 8, base = 20;
  const x = (i: number) => esq + (i * (W - esq - dir)) / (pts.length - 1);
  const y = (v: number) => topo + (H - topo - base) * (1 - v / 100);
  const temTags = pts.some((f) => typeof f.tagsDocumentadas === 'number');
  const series = [
    { vals: pts.map((f) => f.homologacao as number | null), cor: PROGRESSO },
    { vals: pts.map((f) => f.migracaoGa4 as number | null), cor: '#1A1D24' },
    ...(temTags ? [{ vals: pts.map((f) => f.tagsDocumentadas), cor: '#A8AEB8' }] : []),
  ];
  // Rótulos na ponta: afasta os que ficariam um em cima do outro
  const finais = series.map((s, i) => ({ i, v: [...s.vals].reverse().find((v) => typeof v === 'number') as number | undefined }))
    .filter((f) => f.v !== undefined).map((f) => ({ ...f, y: y(f.v as number) })).sort((a, b) => a.y - b.y);
  for (let k = 1; k < finais.length; k++) if (finais[k].y - finais[k - 1].y < 12) finais[k].y = finais[k - 1].y + 12;
  const linha = (vals: (number | null)[], cor: string, i: number) => {
    const p = vals.map((v, j) => (typeof v === 'number' ? `${x(j).toFixed(1)},${y(v).toFixed(1)}` : null)).filter(Boolean).join(' ');
    const f = finais.find((q) => q.i === i);
    return `<polyline points="${p}" fill="none" stroke="${cor}" stroke-width="2"/>${f ? `<text x="${(W - dir + 6).toFixed(1)}" y="${(f.y + 4).toFixed(1)}" font-size="10" font-weight="700" fill="${cor}">${f.v}%</text>` : ''}`;
  };
  const grade = [0, 50, 100].map((g) => `<line x1="${esq}" x2="${W - dir}" y1="${y(g)}" y2="${y(g)}" stroke="#EEF0F3"/><text x="${esq - 6}" y="${y(g) + 3}" font-size="9" text-anchor="end" fill="#8A919E">${g}%</text>`).join('');
  const passo = Math.max(1, Math.ceil(pts.length / 6));
  const rot = pts.map((f, i) => (i % passo === 0 || i === pts.length - 1) ? `<text x="${x(i)}" y="${H - 5}" font-size="9" text-anchor="middle" fill="#8A919E">${porMes ? nomeDoMes(f.data) : f.data.slice(8, 10) + '/' + f.data.slice(5, 7)}</text>` : '').join('');
  return `<svg width="100%" viewBox="0 0 ${W} ${H}">${grade}${rot}${series.map((s, i) => linha(s.vals, s.cor, i)).join('')}</svg>
<div class="leg"><span><i style="background:${PROGRESSO}"></i>Homologação</span><span><i style="background:#1A1D24"></i>Migração para GA4</span>${temTags ? '<span><i style="background:#A8AEB8"></i>Tags documentadas</span>' : ''}</div>`;
}

/* ---------------- Resumo de gestão ---------------- */

export interface DadosResumoGestao {
  cab: Cabecalho;
  resumo: string | null;
  indicadores: IndicadorRelatorio[];
  historico: FotoInsights[];
  acoes: AcaoRelatorio[];
  produtos: ProdutoPainel[];
  mapas: PainelMapas;
}

export function relatorioResumoGestao(d: DadosResumoGestao): string {
  const kpis = d.indicadores.map((k) => `<div class="k">${anel(k.valor)}<div><p>${esc(k.titulo)}</p><b>${k.valor === null ? '—' : `${k.valor}%`}</b>${k.valor === null ? '<span class="neu">sem conexão</span>' : variacao(k.variacao)}</div></div>`).join('');
  const acoes = d.acoes.slice(0, 5).map((a, i) => `<tr><td style="width:14px;color:#9AA1AD">${i + 1}</td><td><b>${fmt(a.valor)}</b> ${esc(a.texto)}<br><span class="neu">${esc(a.detalhe)}</span></td><td class="r"><span class="chip">${esc(a.fonte)}</span></td></tr>`).join('');
  const MAX = 9;
  const prods = d.produtos.slice(0, MAX).map((p) => `<tr><td><b>${esc(p.nome)}</b></td><td class="r">${fmt(p.mapas)}</td><td class="r">${fmt(p.telas)}</td><td class="c">${celulaCor(p.telas ? p.homologacao : null)}</td><td class="c">${celulaCor(p.migracaoGa4)}</td><td class="r">${p.correcao ? `<b class="alerta">${fmt(p.correcao)}</b>` : '0'}</td></tr>`).join('');
  const folha = `${cabecalho(d.cab)}
${d.resumo ? `<p class="resumo">${negrito(d.resumo)}</p>` : ''}
<div class="k4">${kpis}</div>
<h2>Evolução</h2>${graficoEvolucao(d.historico)}
<h2>Onde agir primeiro</h2>${acoes ? `<table><tbody>${acoes}</tbody></table>` : '<p class="nota">Nada pedindo ação agora.</p>'}
<h2>Por produto</h2><table><thead><tr><th>Produto</th><th class="r">Mapas</th><th class="r">Telas</th><th class="c">Homologação</th><th class="c">Em GA4</th><th class="r">Telas em correção</th></tr></thead><tbody>${prods}</tbody></table>
${d.produtos.length > MAX ? `<p class="nota">E mais ${d.produtos.length - MAX} produtos com menos mapas.</p>` : ''}
<p class="nota">Homologação: telas validadas sobre o total de telas (${fmt(d.mapas.status.VALIDADO)} de ${fmt(d.mapas.totalTelas)}). Em GA4: mapas só em GA4 sobre os mapas com mensuração reconhecida.</p>`;
  return documento([folha], d.cab);
}

/* ---------------- Levantamento de CTAs ---------------- */

export function relatorioCtas(cab: Cabecalho, l: LevantamentoCtas, resumo: boolean): string {
  const top = l.linhas.slice(0, 10).map((v, i) => {
    const produtos = [...new Set(l.ocorrencias.filter((o) => o.valor === v.valor).map((o) => o.produto))].slice(0, 4);
    return `<tr><td style="color:#9AA1AD;width:14px">${i + 1}</td><td class="mono">${esc(v.valor)}</td><td class="r"><b>${fmt(v.telas)}</b></td><td class="r">${fmt(v.mapas.length)}</td><td>${produtos.map((p) => `<span class="chip">${esc(p)}</span>`).join('')}</td></tr>`;
  }).join('');
  const prods = l.porProduto.slice(0, 10).map((p) => `<tr><td><b>${esc(p.nome)}</b></td><td class="r">${fmt(p.distintos)}</td><td class="mono">${esc(p.maisUsado)}</td><td class="r">${fmt(p.telas)}</td><td class="c">${celulaCor(p.pctPadrao)}</td></tr>`).join('');
  const pad = l.paraPadronizar.slice(0, 10).map((p) => `<tr><td class="mono alerta">${esc(p.valor)}</td><td class="mono">${esc(p.sugestao)}</td><td class="r">${fmt(p.telas)}</td><td class="neu">${esc(p.diferenca)}</td></tr>`).join('');
  const lider = l.linhas[0];
  const texto = resumo && lider
    ? `<p class="resumo">Os mapas documentam <b>${fmt(l.distintos)} ${l.distintos === 1 ? 'CTA' : 'CTAs diferentes'}</b> em ${fmt(l.telasComCta)} telas. O mais usado é <b>${esc(lider.valor)}</b> (${fmt(lider.telas)} telas)${l.paraPadronizar.length ? `, e <b>${fmt(l.paraPadronizar.length)}</b> ${l.paraPadronizar.length === 1 ? 'valor parece' : 'valores parecem'} o mesmo CTA escrito de outro jeito` : ''}.</p>` : '';
  const folha = `${cabecalho(cab)}${texto}
<div class="k3"><div class="k"><div><p>CTAs distintos</p><b>${fmt(l.distintos)}</b></div></div><div class="k"><div><p>Telas com CTA</p><b>${fmt(l.telasComCta)}</b></div></div><div class="k"><div><p>Para padronizar</p><b class="${l.paraPadronizar.length ? 'alerta' : ''}">${fmt(l.paraPadronizar.length)}</b></div></div></div>
<h2>${l.linhas.length === 1 ? 'O CTA documentado' : `Os ${Math.min(10, l.linhas.length)} CTAs mais usados`}</h2><table><thead><tr><th></th><th>CTA</th><th class="r">Telas</th><th class="r">Mapas</th><th>Produtos</th></tr></thead><tbody>${top}</tbody></table>
<h2>Por produto</h2><table><thead><tr><th>Produto</th><th class="r">CTAs distintos</th><th>Mais usado</th><th class="r">Telas com CTA</th><th class="c">No padrão</th></tr></thead><tbody>${prods}</tbody></table>
<h2>Para padronizar</h2>${pad ? `<table><thead><tr><th>Escrito assim</th><th>Padrão mais usado</th><th class="r">Telas</th><th>Diferença</th></tr></thead><tbody>${pad}</tbody></table>` : '<p class="nota">Nenhum CTA parece escrito de dois jeitos.</p>'}
<p class="nota">"No padrão": valores em minúsculas, sem espaço nem acento, ou dinâmicos ({{variável}}). A lista completa, com cada mapa e tela, sai na planilha (CSV) exportada junto.</p>`;
  return documento([folha], cab);
}

/** Planilha com cada ocorrência de CTA (abre no Excel em português: separador ponto e vírgula). */
export function csvCtas(l: LevantamentoCtas): string {
  // Proteção contra fórmula: célula que começa com = + - @ vira texto
  const cel = (v: unknown) => {
    let t = String(v ?? '');
    if (/^[=+\-@]/.test(t)) t = `'${t}`;
    return /[;"\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  const porValor = new Map(l.linhas.map((v) => [v.valor, v]));
  const linhas = [['CTA', 'Situação', 'Padrão sugerido', 'Produto', 'Subproduto', 'Mapa', 'ID do mapa', 'Tela', 'Evento junto']];
  for (const o of l.ocorrencias as OcorrenciaValor[]) {
    const v = porValor.get(o.valor);
    linhas.push([o.valor, v ? ROTULO_SITUACAO_VALOR[v.situacao] : '', v?.parecidoCom || '', o.produto, o.sub, o.mapa.titulo, String(o.mapa.id), String(o.telaIndice + 1), o.junto]);
  }
  return '\uFEFF' + linhas.map((r) => r.map(cel).join(';')).join('\r\n');
}
