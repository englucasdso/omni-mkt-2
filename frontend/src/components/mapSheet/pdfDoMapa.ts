/**
 * PDF do mapa para mandar às pessoas: capa (homologação, ficha e jornada) e uma tela por página
 * (print, parâmetros, código de disparo e notas). Documento HTML completo, gerado no servidor
 * pelo mesmo gerador da Insights; o rodapé com "Página N de T" vem do servidor.
 */
import type { Artifact, ScreenItem, SnippetItem } from '../../types';
import { getMapStatusMetrics, getStatusStyle } from '../../domain/status';
import { getMeasurementLabel, resolveMeasurementClass } from '../../domain/measurement/measurementResolver';
import { localPrintUrl, mapHeader } from '../../domain/export/mapContract';
import { formatUltimaSincronizacao } from '../../utils/helpers';

const VERMELHO = '#CC092F';
const PROGRESSO = '#6CC79A';
const TRILHA = '#E6F5EC';
const OS_LABEL: Record<string, string> = { android: 'Android', ios: 'iOS' };

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/* ---------- Eventos e rótulos da tela (os mesmos do índice da página do mapa) ---------- */
export const valorDoParametro = (snippet: SnippetItem, nomes: string[]) => {
  for (const n of nomes) {
    const p = (snippet.parameters || []).find((x) => (x.path || x.name) === n || x.name === n);
    const v = p ? String(p.normalized_value ?? p.raw_value ?? '').trim() : '';
    if (v && !/^\{\{.*\}\}$/.test(v)) return v;
  }
  return '';
};
export const ehEventoDeTela = (ev: string) => /screen|page_?view/i.test(ev);

/** Eventos que a tela dispara, com um rótulo curto (nome da tela ou elemento clicado). */
export function eventosDaTela(screen: ScreenItem): { evento: string; rotulo: string }[] {
  const out: { evento: string; rotulo: string }[] = [];
  for (const sn of screen.snippets || []) {
    const evento = String(sn.event_raw || '').trim() || 'Sem evento';
    if (out.some((o) => o.evento === evento)) continue;
    const rotulo = ehEventoDeTela(evento)
      ? valorDoParametro(sn, ['screen.name', 'screen_name', 'name', 'page_title'])
      : valorDoParametro(sn, ['ga_event.element_name', 'element_name', 'ga_event.action', 'action']);
    out.push({ evento, rotulo });
  }
  return out.length ? out : [{ evento: 'Sem evento', rotulo: '' }];
}

/* ---------- Peças ---------- */
function etiqueta(status?: string | null, prefixo = ''): string {
  const s = getStatusStyle(status);
  return `<span class="pill" style="background:${s.hex}1F"><i style="background:${s.hex}"></i>${prefixo ? `<em>${esc(prefixo)}</em>` : ''}${esc(s.label)}</span>`;
}
const etiquetasDaTela = (t: ScreenItem) => (t.status_by_os
  ? (['android', 'ios'] as const).filter((k) => t.status_by_os?.[k]).map((k) => etiqueta(t.status_by_os?.[k], `${OS_LABEL[k]} · `)).join(' ')
  : etiqueta(t.status));

function anel(p: number | null, t = 92, e = 10): string {
  const r = (t - e) / 2;
  const c = 2 * Math.PI * r;
  const v = p === null ? 0 : Math.max(0, Math.min(100, p));
  return `<svg width="${t}" height="${t}" viewBox="0 0 ${t} ${t}"><circle cx="${t / 2}" cy="${t / 2}" r="${r}" fill="none" stroke="${TRILHA}" stroke-width="${e}"/>${
    v > 0 ? `<circle cx="${t / 2}" cy="${t / 2}" r="${r}" fill="none" stroke="${PROGRESSO}" stroke-width="${e}" stroke-linecap="round" stroke-dasharray="${(c * v) / 100} ${c}" transform="rotate(-90 ${t / 2} ${t / 2})"/>` : ''
  }<text x="${t / 2}" y="${t / 2 + 6}" text-anchor="middle" font-size="18" font-weight="700" fill="#1A1D24">${p === null ? '—' : `${p}%`}</text></svg>`;
}

/** Código com as chaves e os textos destacados (sem cor de fundo escura: imprime bem). */
function codigoRealcado(codigo: string): string {
  return esc(codigo)
    .replace(/(&#39;|&quot;)(.*?)\1/g, (m) => `<span class="s">${m}</span>`)
    .replace(/^(\s*)([A-Za-z_$][\w$.]*)(\s*:)/gm, '$1<span class="k">$2</span>$3');
}

const CSS = `
@page { size: A4; margin: 12mm 0 16mm; }
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: 'Bradesco Sans', 'Rethink Sans', 'Segoe UI', Arial, sans-serif; color: #1A1D24; background: #fff; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.pg { padding: 0 15mm; }
.quebra { break-before: page; page-break-before: always; }
.faixa { display: flex; justify-content: space-between; align-items: center; padding-bottom: 7mm; border-bottom: 3px solid ${VERMELHO}; font-size: 11px; color: #6B7280; }
.marca { display: flex; align-items: center; gap: 7px; font-weight: 800; letter-spacing: .06em; color: ${VERMELHO}; font-size: 13px; }
.marca i { width: 16px; height: 16px; border-radius: 50%; background: ${VERMELHO}; display: inline-block; }
.cam { font-size: 11px; color: #6B7280; margin-top: 20px; }
h1 { font-size: 28px; letter-spacing: -.02em; margin-top: 6px; line-height: 1.15; }
.sub { font-size: 11.5px; color: #6B7280; margin-top: 5px; } .sub b { color: #1A1D24; }
.hero { margin-top: 20px; padding: 18px; border: 1px solid #EEF0F3; border-radius: 14px; background: #FAFCFB; break-inside: avoid; }
.homo { display: flex; align-items: center; gap: 14px; } .homo b { font-size: 16px; } .homo p { font-size: 11.5px; color: #6B7280; margin-top: 2px; }
.barra { display: flex; gap: 3px; height: 8px; border-radius: 4px; overflow: hidden; margin-top: 16px; background: #F1F3F6; }
.leg { display: flex; flex-wrap: wrap; gap: 6px 16px; font-size: 10.5px; color: #4B5260; margin-top: 8px; }
.leg i { display: inline-block; width: 8px; height: 8px; border-radius: 2px; margin-right: 5px; }
.fichas { display: grid; grid-template-columns: repeat(3, 1fr); margin-top: 14px; border: 1px solid #EEF0F3; border-radius: 12px; overflow: hidden; break-inside: avoid; }
.fichas div { padding: 9px 12px; border-right: 1px solid #EEF0F3; border-bottom: 1px solid #EEF0F3; min-width: 0; }
.fichas p { font-size: 9.5px; color: #6B7280; } .fichas b { font-size: 12px; overflow-wrap: anywhere; } .fichas .vazio { color: #9AA1AD; font-weight: 400; }
h2 { font-size: 14px; margin: 20px 0 6px; }
.etapa { font-size: 11px; font-weight: 700; color: ${VERMELHO}; margin: 12px 0 2px; }
.indice { list-style: none; }
.indice a { display: flex; align-items: center; gap: 12px; padding: 7px 0; border-bottom: 1px solid #F0F2F5; font-size: 12px; color: inherit; text-decoration: none; break-inside: avoid; }
.num { width: 22px; height: 22px; border-radius: 50%; background: #F1F3F6; display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 10.5px; flex-shrink: 0; }
.tn { flex: 1; min-width: 0; } .tn em { display: block; font-style: normal; color: #6B7280; font-size: 10px; }
.pill { display: inline-flex; align-items: center; gap: 5px; font-size: 10px; font-weight: 700; border-radius: 999px; padding: 3px 9px; white-space: nowrap; color: #1A1D24; }
.pill i { width: 6px; height: 6px; border-radius: 50%; display: inline-block; } .pill em { font-style: normal; font-weight: 500; color: #4B5260; }
.tira { display: flex; justify-content: center; gap: 14px; margin-top: 16px; padding: 14px; background: #F7F8FA; border-radius: 14px; break-inside: avoid; }
.tira figure { width: 92px; text-align: center; font-size: 9px; color: #4B5260; }
.tira img { width: 92px; height: 150px; object-fit: contain; object-position: top; border-radius: 8px; background: #fff; border: 1px solid #E6E9EE; display: block; margin-bottom: 5px; }
.th { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding-bottom: 8px; border-bottom: 1px solid #EEF0F3; }
.tnum { font-size: 11px; font-weight: 700; color: ${VERMELHO}; }
.ttl { font-size: 22px; margin: 12px 0 0; letter-spacing: -.01em; overflow-wrap: anywhere; }
.corpo { display: grid; grid-template-columns: 58mm 1fr; gap: 6mm; margin-top: 14px; align-items: start; }
.print { background: #F7F8FA; border-radius: 14px; padding: 10px; text-align: center; break-inside: avoid; }
.print img { max-width: 100%; max-height: 150mm; border-radius: 8px; display: block; margin: 0 auto; }
.print p { font-size: 9px; color: #9AA1AD; margin-top: 6px; }
.semprint { height: 70mm; display: flex; align-items: center; justify-content: center; font-size: 10px; color: #9AA1AD; }
.ev { font-size: 10px; font-weight: 700; color: #4B5260; margin: 0 0 4px; } .ev + .ev, table + .ev { margin-top: 12px; }
table { width: 100%; border-collapse: collapse; font-size: 10.5px; }
th { font-size: 9.5px; color: #6B7280; text-align: left; padding: 6px 8px; border-bottom: 1px solid #E6E9EE; font-weight: 600; }
td { padding: 5px 8px; border-bottom: 1px solid #F0F2F5; vertical-align: top; } tr { break-inside: avoid; }
tbody tr:nth-child(odd) td { background: #FAFBFC; }
.mono { font-family: Consolas, 'Courier New', monospace; font-size: 10px; overflow-wrap: anywhere; } .v { color: #7B0209; }
.codigo { margin-top: 14px; border: 1px solid #EEF0F3; border-radius: 12px; overflow: hidden; }
.cl { font-size: 9.5px; font-weight: 700; color: #6B7280; padding: 7px 12px; background: #F7F8FA; border-bottom: 1px solid #EEF0F3; }
pre { font-family: Consolas, 'Courier New', monospace; font-size: 9.5px; line-height: 1.55; padding: 10px 12px; color: #1A1D24; white-space: pre-wrap; overflow-wrap: anywhere; }
pre .k { color: #4B5260; } pre .s { color: #7B0209; }
.notas { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 12px; }
.notas div { background: #F7F8FA; border-radius: 10px; padding: 10px 12px; font-size: 10.5px; line-height: 1.5; white-space: pre-line; break-inside: avoid; }
.notas p { font-size: 9.5px; font-weight: 700; color: #6B7280; margin-bottom: 3px; white-space: normal; }
.evid { margin-top: 12px; background: #FFF6F7; border-radius: 10px; padding: 10px 12px; break-inside: avoid; }
.evid .et { font-size: 9.5px; font-weight: 700; color: #A3122E; margin-bottom: 6px; }
.evid .ec { display: flex; gap: 10px; align-items: flex-start; font-size: 10.5px; line-height: 1.5; white-space: pre-line; }
.evid img { max-width: 55%; max-height: 40mm; flex: 0 1 auto; border-radius: 6px; border: 1px solid #F6D3D9; background: #fff; }
.evid .ei { font-size: 9.5px; font-weight: 700; color: #4B5260; margin-top: 6px; }
.vazia { padding: 30px; text-align: center; font-size: 12px; color: #6B7280; border: 1px dashed #D5D9E0; border-radius: 12px; margin-top: 20px; }
`;

export interface OpcoesPdfDoMapa {
  /** Endereço de um print a partir do caminho do Confluence (servidor: omni.local; impressão: o próprio OMNI). */
  urlDoPrint: (caminho?: string) => string | null;
  geradoEm?: Date;
  linkDoMapa?: string;
}

/** Endereço dos prints para o gerador do servidor (ele entrega o arquivo guardado, sem rede). */
export const urlPrintServidor = (caminho?: string) => {
  const local = localPrintUrl(caminho);
  return local ? `https://omni.local${local}` : null;
};

export function rodapeDoMapa(map: Artifact): string {
  return `${map.titulo}${map.versao ? ` · versão ${map.versao}` : ''} · OMNI · Bradesco MarTech`;
}

export function htmlDoMapa(map: Artifact, o: OpcoesPdfDoMapa): string {
  const telas = map.screens || [];
  const m = getMapStatusMetrics(map);
  const h = mapHeader(map);
  const quando = (o.geradoEm || new Date()).toLocaleDateString('pt-BR');
  const total = Math.max(1, m.recognizedScreens);

  /* ---- capa ---- */
  const partes = ([
    ['VALIDADO', m.validated, 'validada', 'validadas'], ['CORREÇÃO', m.correction, 'em correção', 'em correção'], ['NOVO', m.new, 'nova', 'novas'],
    ['EXCLUIR', m.exclude, 'excluir', 'excluir'], ['DESCONTINUAR', m.discontinue, 'descontinuar', 'descontinuar'],
  ] as const).map(([s, n, um, varios]) => ({ s, n, rotulo: `${n} ${n === 1 ? um : varios}`, cor: getStatusStyle(s).hex }));
  const barra = partes.filter((p) => p.n > 0).map((p) => `<div style="flex:${p.n / total};background:${p.cor}"></div>`).join('');
  const legenda = partes.filter((p) => p.n > 0 || ['VALIDADO', 'CORREÇÃO', 'NOVO'].includes(p.s)).map((p) => `<span><i style="background:${p.cor}"></i>${p.rotulo}</span>`).join('');
  const ficha = ([
    ['Produto', h.produto], ['Nº da task', h.task], ['Mensuração', getMeasurementLabel(resolveMeasurementClass(map))],
    ['Propriedade GA4 / Stream', h.ga4], ['Contêiner GTM', h.gtm], ['Responsável', map.responsavel && map.responsavel !== '-' ? map.responsavel : ''],
    ...(h.firebase ? [['Firebase', h.firebase]] : []), ...(h.dominio ? [['Domínio', h.dominio]] : []),
  ] as [string, string][]);
  while (ficha.length % 3) ficha.push(['', '']);
  const fichaHtml = ficha.map(([r, v]) => `<div><p>${esc(r)}</p>${r ? (v ? `<b>${esc(v)}</b>` : '<b class="vazio">Não informado</b>') : ''}</div>`).join('');

  let etapaAtual: string | null = null;
  const indice = telas.map((t) => {
    const n = t.screen_index + 1;
    const ev = eventosDaTela(t);
    const titulo = ev[0].rotulo || `Tela ${n}`;
    const cab = t.section && t.section !== etapaAtual ? `<li class="etapa">${esc(t.section)}</li>` : '';
    etapaAtual = t.section || null;
    return `${cab}<li><a href="#tela-${n}"><span class="num">${n}</span><span class="tn">${esc(titulo)}<em>${esc(ev.map((e) => e.evento).join(' · '))}</em></span>${etiquetasDaTela(t)}</a></li>`;
  }).join('');
  const comPrint = telas.filter((t) => o.urlDoPrint(t.image_name));
  const tira = comPrint.length >= 2
    ? `<div class="tira">${comPrint.slice(0, 5).map((t) => `<figure><img src="${esc(o.urlDoPrint(t.image_name))}" alt=""><figcaption>Tela ${t.screen_index + 1}</figcaption></figure>`).join('')}</div>`
    : '';
  const capa = `<section class="pg">
<div class="faixa"><span class="marca"><i></i>OMNI</span><span>Mapa de mensuração</span></div>
<h1>${esc(map.titulo)}</h1>
<p class="sub">Versão ${esc(map.versao || '—')} · atualizado em ${esc(formatUltimaSincronizacao(map.ultima_atualizacao))}${map.responsavel && map.responsavel !== '-' ? ` por ${esc(map.responsavel)}` : ''} · gerado em ${esc(quando)}</p>
${m.hasScreens ? `<div class="hero"><div class="homo">${anel(m.homologationPercentage)}<div><b>Homologação</b><p>${m.validated} de ${m.totalScreens} ${m.totalScreens === 1 ? 'tela validada' : 'telas validadas'}</p></div></div>
<div class="barra">${barra}</div><div class="leg">${legenda}</div></div>` : ''}
<div class="fichas">${fichaHtml}</div>
${telas.length ? `<h2>Jornada</h2><ol class="indice">${indice}</ol>${tira}` : '<p class="vazia">Nenhuma tela reconhecida neste mapa. Confira no Confluence se ele segue a estrutura de mapa.</p>'}
${o.linkDoMapa ? `<p class="sub" style="margin-top:14px">Versão on-line: ${esc(o.linkDoMapa)}</p>` : ''}
</section>`;

  /* ---- uma tela por página ---- */
  const paginas = telas.map((t) => {
    const n = t.screen_index + 1;
    const ev = eventosDaTela(t);
    const titulo = ev[0].rotulo || `Tela ${n}`;
    const url = o.urlDoPrint(t.image_name);
    const snippets = t.snippets || [];
    const tabelas = snippets.map((sn) => {
      const ps = sn.parameters || [];
      if (!ps.length) return '';
      const linhas = ps.map((p) => `<tr><td class="mono">${esc(p.path || p.name)}</td><td class="mono v">${esc(String(p.normalized_value ?? p.raw_value ?? ''))}</td></tr>`).join('');
      return `${snippets.length > 1 ? `<p class="ev">Evento ${esc(sn.event_raw || '—')}</p>` : ''}<table><thead><tr><th>Parâmetro</th><th>Valor esperado</th></tr></thead><tbody>${linhas}</tbody></table>`;
    }).join('') || '<p class="sub">Nenhum parâmetro reconhecido no código desta tela.</p>';
    const codigos = snippets.filter((sn) => sn.raw_code).map((sn) => `<div class="codigo"><p class="cl">Código de disparo${snippets.length > 1 && sn.event_raw ? ` · ${esc(sn.event_raw)}` : ''}</p><pre>${codigoRealcado(sn.raw_code)}</pre></div>`).join('');
    const notas = [
      t.instruction ? `<div><p>Instrução</p>${esc(t.instruction)}</div>` : '',
      t.additional_information ? `<div><p>Para o dev</p>${esc(t.additional_information)}</div>` : '',
    ].filter(Boolean).join('');
    const urlEvidencia = o.urlDoPrint(t.evidence_image);
    const evidencia = t.evidence || t.evidence_info || urlEvidencia
      ? `<div class="evid"><p class="et">Evidência da homologação</p><div class="ec">${urlEvidencia ? `<img src="${esc(urlEvidencia)}" alt="Evidência da tela ${n}">` : ''}<div>${t.evidence ? `<p>${esc(t.evidence)}</p>` : ''}${t.evidence_info ? `<p class="ei">Informações da evidência</p><p>${esc(t.evidence_info)}</p>` : ''}</div></div></div>`
      : '';
    return `<section class="pg quebra" id="tela-${n}">
<div class="th"><span class="tnum">Tela ${n} de ${telas.length}${t.section ? ` · ${esc(t.section)}` : ''}</span><span>${etiquetasDaTela(t)}</span></div>
<h2 class="ttl">${esc(titulo)}</h2><p class="sub">${ev.map((e) => `Evento <b>${esc(e.evento)}</b>`).join(' · ')}</p>
<div class="corpo"><div class="print">${url ? `<img src="${esc(url)}" alt="Print da tela ${n}"><p>Print da tela no Confluence</p>` : '<div class="semprint">Sem print nesta tela</div>'}</div><div>${tabelas}${evidencia}</div></div>
${codigos}
${notas ? `<div class="notas">${notas}</div>` : ''}
</section>`;
  }).join('');

  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(map.titulo)}</title><style>${CSS}</style></head><body>${capa}${paginas}</body></html>`;
}
