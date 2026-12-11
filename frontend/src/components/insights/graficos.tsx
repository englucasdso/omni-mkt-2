import React, { useRef, useState } from 'react';

/**
 * Gráficos da Insights, em SVG puro.
 * Progresso (homologação, migração, documentado): verde claro. Positivo não pode ser vermelho,
 * e o tom é mais claro que o verde de Validado, para não confundir com o status da tela.
 * Vermelho claro só para queda e para o destaque da marca (faixa do resumo).
 */
export const COR_PROGRESSO = '#6CC79A';
export const TRILHA_PROGRESSO = '#E6F5EC';
export const COR_QUEDA = '#E8667C';
export const COR_MARCA = '#E8667C';
export const COR_ALERTA = '#D97706';

const fmt = (n: number) => n.toLocaleString('pt-BR');

/** Anel de progresso com o percentual no meio. Sem valor, só a trilha e um traço. */
export const Anel: React.FC<{ valor: number | null; tamanho?: number; espessura?: number; rotulo?: string; fonte?: number }> = ({
  valor, tamanho = 64, espessura = 7, rotulo, fonte,
}) => {
  const r = (tamanho - espessura) / 2;
  const c = 2 * Math.PI * r;
  const v = valor === null ? 0 : Math.max(0, Math.min(100, valor));
  return (
    <span className="relative inline-flex shrink-0" style={{ width: tamanho, height: tamanho }} role="img" aria-label={rotulo ? `${rotulo}: ${valor === null ? 'sem dado' : `${valor}%`}` : undefined}>
      <svg width={tamanho} height={tamanho} viewBox={`0 0 ${tamanho} ${tamanho}`} aria-hidden="true">
        <circle cx={tamanho / 2} cy={tamanho / 2} r={r} fill="none" stroke={TRILHA_PROGRESSO} strokeWidth={espessura} />
        {valor !== null && v > 0 && (
          <circle cx={tamanho / 2} cy={tamanho / 2} r={r} fill="none" stroke={COR_PROGRESSO} strokeWidth={espessura} strokeLinecap="round"
            strokeDasharray={`${(c * v) / 100} ${c}`} transform={`rotate(-90 ${tamanho / 2} ${tamanho / 2})`} />
        )}
      </svg>
      <span className="absolute inset-0 flex items-center justify-center font-bold text-omni-ink tabular-nums" style={{ fontSize: fonte ?? Math.round(tamanho / 4.6) }}>
        {valor === null ? '—' : `${valor}%`}
      </span>
    </span>
  );
};

/** Linha pequena de tendência (precisa de dois pontos ou mais). */
export const LinhaPequena: React.FC<{ valores: number[]; largura?: number; altura?: number }> = ({ valores, largura = 110, altura = 30 }) => {
  if (valores.length < 2) return null;
  const mn = Math.min(...valores);
  const mx = Math.max(...valores);
  const pts = valores.map((v, i) => [(i * largura) / (valores.length - 1), altura - 3 - ((v - mn) / (mx - mn || 1)) * (altura - 6)]);
  const ult = pts[pts.length - 1];
  return (
    <svg width={largura} height={altura} viewBox={`-2 0 ${largura + 4} ${altura}`} aria-hidden="true" className="shrink-0">
      <polyline points={pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')} fill="none" stroke={COR_PROGRESSO} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={ult[0]} cy={ult[1]} r={3} fill={COR_PROGRESSO} stroke="#fff" strokeWidth={1.5} />
    </svg>
  );
};

/** Variação em pontos percentuais: ▲ verde, ▼ vermelho; sem histórico ainda, um aviso neutro. */
export const Variacao: React.FC<{ valor: number | null; sufixo?: string; semHistorico?: string }> = ({ valor, sufixo = ' em 30 dias', semHistorico = 'histórico começa hoje' }) => {
  if (valor === null) return <span className="text-[12px] text-omni-muted">{semHistorico}</span>;
  if (valor === 0) return <span className="text-[12px] font-semibold text-omni-ink-secondary">estável{sufixo}</span>;
  const sobe = valor > 0;
  return (
    <span className={`text-[12px] font-semibold ${sobe ? 'text-[#15803D]' : 'text-[#B91C1C]'}`}>
      <span aria-hidden="true" className="text-[9px] mr-0.5">{sobe ? '▲' : '▼'}</span>
      <span className="sr-only">{sobe ? 'subiu' : 'caiu'} </span>
      {Math.abs(valor)} p.p.{sufixo}
    </span>
  );
};

export interface Fatia { chave: string; rotulo: string; valor: number; cor: string; onClick?: (e: React.MouseEvent) => void }

/** Rosca com o total no meio e a legenda ao lado (valor e %). */
export const Rosca: React.FC<{ fatias: Fatia[]; centro: string; subcentro: string; tamanho?: number }> = ({ fatias, centro, subcentro, tamanho = 180 }) => {
  const total = fatias.reduce((a, f) => a + f.valor, 0);
  const r = tamanho / 2 - 20;
  const c = 2 * Math.PI * r;
  let desloc = 0;
  return (
    <div className="flex items-center gap-6 flex-wrap">
      <svg width={tamanho} height={tamanho} viewBox={`0 0 ${tamanho} ${tamanho}`} role="img" aria-label={`${centro} ${subcentro}`} className="shrink-0">
        <circle cx={tamanho / 2} cy={tamanho / 2} r={r} fill="none" stroke="#F1F3F6" strokeWidth={22} />
        {total > 0 && fatias.filter((f) => f.valor > 0).map((f) => {
          const l = (c * f.valor) / total;
          const el = (
            <circle key={f.chave} cx={tamanho / 2} cy={tamanho / 2} r={r} fill="none" stroke={f.cor} strokeWidth={22}
              strokeDasharray={`${Math.max(0, l - 2).toFixed(1)} ${c.toFixed(1)}`} strokeDashoffset={(-desloc).toFixed(1)}
              transform={`rotate(-90 ${tamanho / 2} ${tamanho / 2})`} className={f.onClick ? 'cursor-pointer' : ''} onClick={f.onClick}>
              <title>{`${f.rotulo}: ${fmt(f.valor)}`}</title>
            </circle>
          );
          desloc += l;
          return el;
        })}
        <text x={tamanho / 2} y={tamanho / 2 - 2} textAnchor="middle" className="fill-omni-ink font-bold" style={{ fontSize: 28 }}>{centro}</text>
        <text x={tamanho / 2} y={tamanho / 2 + 18} textAnchor="middle" className="fill-omni-muted" style={{ fontSize: 12 }}>{subcentro}</text>
      </svg>
      <ul className="flex-1 min-w-[200px] space-y-0.5">
        {fatias.map((f) => (
          <li key={f.chave}>
            <button type="button" onClick={f.onClick} disabled={!f.onClick || f.valor === 0}
              className="w-full grid grid-cols-[12px_1fr_auto_44px] gap-2 items-center text-[13px] py-1.5 px-1 rounded-md text-left enabled:hover:bg-omni-mist enabled:cursor-pointer">
              <span className="w-2.5 h-2.5 rounded-[3px]" style={{ background: f.cor }} aria-hidden="true" />
              <span className="text-omni-ink">{f.rotulo}</span>
              <b className="tabular-nums text-omni-ink">{fmt(f.valor)}</b>
              <span className="text-right text-[12px] text-omni-muted tabular-nums">{total ? Math.round((f.valor * 100) / total) : 0}%</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
};

export interface SerieLinha { nome: string; valores: (number | null)[]; cor: string }

/**
 * Linhas num único eixo (mesma unidade), com o valor final na ponta e leitura ao passar o mouse.
 * `marcador` desenha uma linha tracejada laranja num ponto (ex.: onde começou uma queda).
 */
export const GraficoLinhas: React.FC<{
  series: SerieLinha[];
  rotulosX: string[];
  maximo?: number;
  formatoY?: (v: number) => string;
  pontos?: boolean;
  rotuloFinal?: boolean;
  marcador?: { indice: number; rotulo: string } | null;
  corMarcador?: string;
  altura?: number;
}> = ({ series, rotulosX, maximo, formatoY = (v) => fmt(v), pontos = false, rotuloFinal = false, marcador, corMarcador = COR_ALERTA, altura = 210 }) => {
  const ref = useRef<SVGSVGElement>(null);
  const [foco, setFoco] = useState<number | null>(null);
  const W = 560;
  const H = altura;
  const esq = 48;
  const dir = rotuloFinal ? 44 : 14;
  const topo = 12;
  const base = 26;
  const n = rotulosX.length;
  const valores = series.flatMap((s) => s.valores.filter((v): v is number => typeof v === 'number'));
  const teto = maximo ?? niceMax(Math.max(1, ...valores));
  const x = (i: number) => esq + (n <= 1 ? 0 : (i * (W - esq - dir)) / (n - 1));
  const y = (v: number) => topo + (H - topo - base) * (1 - v / teto);
  const grade = [0, 0.25, 0.5, 0.75, 1].map((f) => teto * f);
  const passoX = Math.max(1, Math.ceil(n / 6));
  // Rótulos na ponta das linhas: afasta os que ficariam um em cima do outro
  const posFinal = new Map<string, number>();
  if (rotuloFinal) {
    const finais = series.map((s) => {
      const u = [...s.valores].reverse().find((v) => typeof v === 'number') as number | undefined;
      return { nome: s.nome, y: u === undefined ? null : y(u) };
    }).filter((f): f is { nome: string; y: number } => f.y !== null).sort((a, b) => a.y - b.y);
    for (let i = 1; i < finais.length; i++) if (finais[i].y - finais[i - 1].y < 14) finais[i].y = finais[i - 1].y + 14;
    finais.forEach((f) => posFinal.set(f.nome, f.y));
  }
  const mover = (e: React.MouseEvent) => {
    const el = ref.current;
    if (!el || n < 1) return;
    const box = el.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    const i = Math.round(((px - esq) / (W - esq - dir)) * (n - 1));
    setFoco(Math.max(0, Math.min(n - 1, i)));
  };
  return (
    <div className="relative">
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label={series.map((s) => s.nome).join(', ')}
        onMouseMove={mover} onMouseLeave={() => setFoco(null)}>
        {grade.map((g) => (
          <g key={g}>
            <line x1={esq} x2={W - dir} y1={y(g)} y2={y(g)} stroke="#EEF0F3" />
            <text x={esq - 8} y={y(g) + 4} textAnchor="end" className="fill-[#8A919E]" style={{ fontSize: 11 }}>{formatoY(g)}</text>
          </g>
        ))}
        {rotulosX.map((r, i) => (i % passoX === 0 || i === n - 1) && (
          <text key={i} x={x(i)} y={H - 6} textAnchor="middle" className="fill-[#8A919E]" style={{ fontSize: 11 }}>{r}</text>
        ))}
        {marcador && marcador.indice >= 0 && marcador.indice < n && (
          <g>
            <line x1={x(marcador.indice)} x2={x(marcador.indice)} y1={topo} y2={H - base} stroke={corMarcador} strokeDasharray="3 3" />
            <text x={x(marcador.indice) + 6} y={topo + 11} style={{ fontSize: 11, fill: corMarcador }}>{marcador.rotulo}</text>
          </g>
        )}
        {series.map((s) => {
          const pts = s.valores.map((v, i) => (typeof v === 'number' ? `${x(i).toFixed(1)},${y(v).toFixed(1)}` : null)).filter(Boolean);
          const ultimo = [...s.valores].reverse().find((v) => typeof v === 'number') as number | undefined;
          const iUlt = s.valores.lastIndexOf(ultimo as number);
          return (
            <g key={s.nome}>
              <polyline points={pts.join(' ')} fill="none" stroke={s.cor} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
              {pontos && s.valores.map((v, i) => typeof v === 'number' && <circle key={i} cx={x(i)} cy={y(v)} r={3.5} fill={s.cor} stroke="#fff" strokeWidth={1.5} />)}
              {rotuloFinal && ultimo !== undefined && (
                <text x={x(iUlt) + 8} y={(posFinal.get(s.nome) ?? y(ultimo)) + 4} style={{ fontSize: 12, fill: s.cor, fontWeight: 700 }}>{formatoY(ultimo)}</text>
              )}
            </g>
          );
        })}
        {foco !== null && <line x1={x(foco)} x2={x(foco)} y1={topo} y2={H - base} stroke="#C4CAD3" />}
      </svg>
      {foco !== null && (
        <div className="pointer-events-none absolute top-1 z-10 rounded-lg border border-omni-line bg-white px-3 py-2 shadow-md text-[12px] min-w-[160px]"
          style={{ left: `clamp(0px, calc(${(x(foco) / W) * 100}% + 10px), calc(100% - 180px))` }}>
          <p className="font-semibold text-omni-ink mb-1">{rotulosX[foco]}</p>
          {series.map((s) => (
            <p key={s.nome} className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-1.5 text-omni-ink-secondary"><i className="inline-block w-3 h-[3px] rounded" style={{ background: s.cor }} />{s.nome}</span>
              <b className="tabular-nums text-omni-ink">{typeof s.valores[foco] === 'number' ? formatoY(s.valores[foco] as number) : '—'}</b>
            </p>
          ))}
        </div>
      )}
      <div className="flex flex-wrap gap-x-4 gap-y-1 mt-1">
        {series.map((s) => (
          <span key={s.nome} className="inline-flex items-center gap-1.5 text-[12px] text-omni-ink-secondary"><i className="inline-block w-3.5 h-[3px] rounded" style={{ background: s.cor }} />{s.nome}</span>
        ))}
      </div>
    </div>
  );
};

/** Teto "redondo" para o eixo (1, 2, 2,5 ou 5 vezes uma potência de 10). */
function niceMax(v: number) {
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 2, 2.5, 5, 10]) if (v <= m * p) return m * p;
  return 10 * p;
}

/** Números grandes curtos: 1.800 → "1,8 mil". */
export const curto = (v: number) => (v >= 1_000_000 ? `${(v / 1_000_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mi` : v >= 1000 ? `${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil` : fmt(v));
