import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, X } from 'lucide-react';
import type { Artifact } from '../types';
import { isMap } from '../domain/artifacts';
import { findValueIssuesByParameter } from '../domain/quality/valueQuality';
import { normalizeSearchText } from '../utils/contextualSearch';
import { tituloDe, useOrdenacao } from './TabelaOrdenavel';

/**
 * Parâmetros › Por valor: em vez da chave, o que está escrito nela.
 * A chave element_name vem pronta como "CTAs". Filtra por produto e subproduto (a mesma divisão da árvore).
 */

type Situacao = 'padrao' | 'parecido' | 'fora' | 'dinamico';
interface LinhaValor {
  valor: string;
  mapas: Artifact[];
  telas: number;
  eventoJunto: string;
  situacao: Situacao;
  parecidoCom?: string;
}

const SITUACOES: Record<Situacao, { rotulo: string; classe: string }> = {
  padrao: { rotulo: 'Padrão', classe: 'bg-[#ECFDF3] text-[#15803D]' },
  parecido: { rotulo: 'Parecido', classe: 'bg-[#FFF4E5] text-[#B45309]' },
  fora: { rotulo: 'Fora do padrão', classe: 'bg-[#FFF4E5] text-[#B45309]' },
  dinamico: { rotulo: 'Dinâmico', classe: 'bg-[#F1F3F6] text-[#4A505C]' },
};
const ehCta = (chave: string) => /(^|\.)element_name$/i.test(chave);
const semProduto = 'Sem produto';
const semSub = 'Sem subproduto';
const fmt = (n: number) => n.toLocaleString('pt-BR');

export const ParameterValuesView: React.FC<{
  artifacts: Artifact[];
  onOpenMap: (map: Artifact) => void;
  searchTerm?: string;
}> = ({ artifacts, onOpenMap, searchTerm = '' }) => {
  const mapas = useMemo(() => artifacts.filter((a) => isMap(a)), [artifacts]);

  // Chaves usadas nos códigos de disparo, da mais usada para a menos
  const chaves = useMemo(() => {
    const c = new Map<string, number>();
    for (const m of mapas) for (const t of m.screens || []) for (const s of t.snippets || []) for (const p of s.parameters || []) {
      const k = p.path || p.name;
      if (k) c.set(k, (c.get(k) || 0) + 1);
    }
    return [...c.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
  }, [mapas]);
  const padraoChave = chaves.find(ehCta) || chaves[0] || '';
  const [chaveEscolhida, setChave] = useState('');
  const chave = chaveEscolhida && chaves.includes(chaveEscolhida) ? chaveEscolhida : padraoChave;
  const [produto, setProduto] = useState('');
  const [subproduto, setSubproduto] = useState('');
  const [aberto, setAberto] = useState<string | null>(null);

  // Evento que acompanha: o action do ga_event para CTAs; nos outros, o nome do evento
  const chaveJunto = chave.startsWith('ga_event.') && chave !== 'ga_event.action' ? 'ga_event.action' : 'event';

  // Ocorrências da chave: valor, mapa, tela, produto e o evento que vai junto
  const ocorrencias = useMemo(() => {
    const out: { valor: string; tipo: string; mapa: Artifact; tela: string; produto: string; sub: string; junto: string }[] = [];
    for (const m of mapas) for (const t of m.screens || []) for (const s of t.snippets || []) {
      const ps = s.parameters || [];
      const junto = ps.find((p) => (p.path || p.name) === chaveJunto)?.normalized_value || '';
      for (const p of ps) {
        if ((p.path || p.name) !== chave) continue;
        const v = String(p.normalized_value ?? p.raw_value ?? '').trim();
        if (!v) continue;
        out.push({ valor: v, tipo: p.value_type, mapa: m, tela: `${m.id}:${t.screen_index}`, produto: m.produto || semProduto, sub: m.subproduto || semSub, junto });
      }
    }
    return out;
  }, [mapas, chave, chaveJunto]);

  // Mesmo CTA escrito diferente: usa a mesma regra da aba Por chave (erro de digitação e grafia)
  const parecidos = useMemo(() => findValueIssuesByParameter(mapas).get(chave) || new Map(), [mapas, chave]);

  const situacaoDe = (valor: string, tipo: string): { s: Situacao; com?: string } => {
    if (tipo === 'PLACEHOLDER' || /^\{\{.*\}\}$/.test(valor)) return { s: 'dinamico' };
    const issue = parecidos.get(valor);
    if (issue) return { s: 'parecido', com: issue.suggestion };
    if (/[A-Z\s]|[^\x00-\x7F]/.test(valor)) return { s: 'fora' };
    return { s: 'padrao' };
  };

  const montar = (lista: typeof ocorrencias): LinhaValor[] => {
    const por = new Map<string, { mapas: Map<string, Artifact>; telas: Set<string>; juntos: Map<string, number>; tipo: string }>();
    for (const o of lista) {
      const e = por.get(o.valor) || { mapas: new Map(), telas: new Set(), juntos: new Map(), tipo: o.tipo };
      e.mapas.set(o.mapa.id, o.mapa);
      e.telas.add(o.tela);
      if (o.junto) e.juntos.set(o.junto, (e.juntos.get(o.junto) || 0) + 1);
      por.set(o.valor, e);
    }
    return [...por.entries()].map(([valor, e]) => {
      const sit = situacaoDe(valor, e.tipo);
      return {
        valor, mapas: [...e.mapas.values()], telas: e.telas.size,
        eventoJunto: [...e.juntos.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || '',
        situacao: sit.s, parecidoCom: sit.com,
      };
    }).sort((a, b) => b.mapas.length - a.mapas.length);
  };

  // Por produto (sem o filtro): quantos valores e quanto está no padrão
  const porProduto = useMemo(() => {
    const g = new Map<string, typeof ocorrencias>();
    for (const o of ocorrencias) g.set(o.produto, [...(g.get(o.produto) || []), o]);
    return [...g.entries()].map(([nome, lista]) => {
      const linhas = montar(lista);
      const ok = linhas.filter((l) => l.situacao === 'padrao' || l.situacao === 'dinamico').length;
      return { nome, total: linhas.length, pct: linhas.length ? Math.round((ok / linhas.length) * 100) : 0 };
    }).sort((a, b) => b.total - a.total);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ocorrencias, parecidos]);

  const subprodutos = useMemo(() => [...new Set(ocorrencias.filter((o) => o.produto === produto).map((o) => o.sub))].sort((a, b) => a.localeCompare(b, 'pt-BR')), [ocorrencias, produto]);
  const filtradas = ocorrencias.filter((o) => (!produto || o.produto === produto) && (!subproduto || o.sub === subproduto));
  const linhasTodas = montar(filtradas);
  const termo = normalizeSearchText(searchTerm.trim());
  const linhas = termo ? linhasTodas.filter((l) => normalizeSearchText(`${l.valor} ${l.eventoJunto} ${l.mapas.map((m) => m.titulo).join(' ')}`).includes(termo)) : linhasTodas;
  const ordem = useOrdenacao(linhas, {
    valor: (l) => l.valor, mapas: (l) => l.mapas.length, telas: (l) => l.telas, junto: (l) => l.eventoJunto, situacao: (l) => SITUACOES[l.situacao].rotulo,
  });
  const titulo = tituloDe(ordem);
  const totalGeral = useMemo(() => new Set(ocorrencias.map((o) => o.valor)).size, [ocorrencias]);
  const conta = (s: Situacao) => linhasTodas.filter((l) => l.situacao === s).length;
  const nomeChave = ehCta(chave) ? 'CTAs' : 'Valores';
  const escolherProduto = (p: string) => { setProduto(p === produto ? '' : p); setSubproduto(''); };

  const sel = 'h-9 pl-3 pr-8 bg-white border border-omni-line rounded-lg text-[13px] text-omni-ink focus:outline-none focus:border-omni-rubi cursor-pointer';

  if (!chaves.length) return <p className="text-sm text-omni-muted mt-6">Nenhum parâmetro encontrado nos mapas.</p>;

  return (
    <div className="mt-4">
      <div className="flex flex-wrap items-center gap-2.5">
        <label className="flex items-center gap-2 text-xs text-omni-muted">
          Chave
          <select value={chave} onChange={(e) => { setChave(e.target.value); setAberto(null); }} className={`${sel} font-mono max-w-[320px]`} aria-label="Chave do parâmetro">
            {chaves.map((k) => <option key={k} value={k}>{ehCta(k) ? `${k} · CTAs` : k}</option>)}
          </select>
        </label>
        <span className="w-px h-6 bg-omni-line mx-1" />
        <label className="flex items-center gap-2 text-xs text-omni-muted">
          Produto
          <select value={produto} onChange={(e) => { setProduto(e.target.value); setSubproduto(''); }} className={`${sel} ${produto ? 'border-omni-rubi' : ''}`} aria-label="Produto">
            <option value="">Todos</option>
            {porProduto.map((p) => <option key={p.nome} value={p.nome}>{p.nome}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2 text-xs text-omni-muted">
          Subproduto
          <select value={subproduto} onChange={(e) => setSubproduto(e.target.value)} disabled={!produto} className={`${sel} disabled:opacity-50 disabled:cursor-not-allowed`} aria-label="Subproduto">
            <option value="">Todos</option>
            {subprodutos.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
        {(produto || subproduto) && (
          <button type="button" onClick={() => { setProduto(''); setSubproduto(''); }} className="inline-flex items-center gap-1 text-xs font-semibold text-omni-bordo hover:underline cursor-pointer">
            <X className="w-3.5 h-3.5" /> Limpar
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 mt-4">
        {[
          [`${nomeChave} diferentes`, fmt(linhasTodas.length), produto ? `em ${subproduto || produto}, de ${fmt(totalGeral)} no total` : `valores de ${chave}`, false],
          ['Parecidos', fmt(conta('parecido')), 'o mesmo valor escrito de outro jeito', conta('parecido') > 0],
          ['Fora do padrão', fmt(conta('fora')), 'maiúscula, espaço ou acento', conta('fora') > 0],
          ['Dinâmicos', fmt(conta('dinamico')), 'vêm de variável {{...}}', false],
        ].map(([r, v, d, al]) => (
          <div key={String(r)} className="bg-white border border-[#E6E9EE] rounded-xl px-4 py-3.5">
            <p className="text-[12.5px] text-omni-ink-secondary">{r}</p>
            <p className={`text-2xl font-bold mt-1 tabular-nums ${al ? 'text-[#B45309]' : 'text-omni-ink'}`}>{v}</p>
            <p className="text-[11.5px] text-omni-muted mt-0.5">{d}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[340px_1fr] gap-3.5 mt-4 items-start">
        <div className="bg-white border border-[#E6E9EE] rounded-xl px-3 py-3.5">
          <p className="text-[13px] font-bold text-omni-ink px-2 mb-2">{nomeChave} por produto</p>
          {porProduto.map((p) => {
            const cor = p.pct >= 80 ? '#15803D' : '#B45309';
            const on = produto === p.nome;
            return (
              <button key={p.nome} type="button" onClick={() => escolherProduto(p.nome)}
                className={`w-full flex items-center gap-2.5 px-2 py-2 rounded-lg text-left cursor-pointer ${on ? 'bg-omni-rubi/10' : 'hover:bg-omni-mist'}`}>
                <span className={`flex-1 min-w-0 truncate text-[13px] ${on ? 'font-semibold text-omni-ink' : 'text-omni-ink'}`}>{p.nome}</span>
                <span className="text-[11.5px] text-omni-muted w-16 text-right tabular-nums">{fmt(p.total)}</span>
                <span className="w-16 h-1.5 rounded-full bg-[#EEF0F3] relative overflow-hidden" aria-hidden="true">
                  <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${p.pct}%`, background: cor }} />
                </span>
                <span className="text-xs font-semibold w-10 text-right tabular-nums" style={{ color: cor }}>{p.pct}%</span>
              </button>
            );
          })}
          <p className="text-[11.5px] text-omni-muted px-2 mt-2">% no padrão. Clique no produto para filtrar.</p>
        </div>

        <div className="bg-white border border-[#E6E9EE] rounded-xl overflow-hidden">
          <table className="w-full table-fixed text-[13px] border-collapse">
            <colgroup><col style={{ width: '30%' }} /><col style={{ width: '10%' }} /><col style={{ width: '9%' }} /><col style={{ width: '23%' }} /><col style={{ width: '28%' }} /></colgroup>
            <thead>
              <tr className="bg-[#FAFBFC] border-b border-[#EEF0F3] text-[11.5px] font-semibold text-[#8A919C]">
                {titulo('valor', 'Valor', { className: 'text-left px-4 py-2.5' })}
                {titulo('mapas', 'Mapas', { className: 'text-right px-3 py-2.5', direita: true })}
                {titulo('telas', 'Telas', { className: 'text-right px-3 py-2.5', direita: true })}
                {titulo('junto', 'Evento junto', { className: 'text-left px-3 py-2.5' })}
                {titulo('situacao', 'Situação', { className: 'text-left px-3 py-2.5' })}
              </tr>
            </thead>
            <tbody>
              {ordem.ordenada.map((l) => {
                const exp = aberto === l.valor;
                return (
                  <React.Fragment key={l.valor}>
                    <tr className={`border-b border-[#F1F3F6] cursor-pointer hover:bg-[#FBFBFC] ${exp ? 'bg-[#FBFBFC]' : ''}`} onClick={() => setAberto(exp ? null : l.valor)} aria-expanded={exp}>
                      <td className="px-4 py-2.5">
                        <span className="flex items-center gap-1.5 min-w-0">
                          {exp ? <ChevronDown className="w-3.5 h-3.5 text-omni-muted shrink-0" /> : <ChevronRight className="w-3.5 h-3.5 text-omni-muted shrink-0" />}
                          <span className="font-mono text-[12.5px] text-omni-ink truncate" title={l.valor}>{l.valor}</span>
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{fmt(l.mapas.length)}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{fmt(l.telas)}</td>
                      <td className="px-3 py-2.5 font-mono text-[12px] text-omni-ink-secondary truncate" title={l.eventoJunto}>{l.eventoJunto || '—'}</td>
                      <td className="px-3 py-2.5">
                        <span className={`inline-block max-w-full truncate align-middle text-[11.5px] font-semibold px-2 py-[3px] rounded-md ${SITUACOES[l.situacao].classe}`}
                          title={l.parecidoCom ? `Parecido com ${l.parecidoCom}` : undefined}>
                          {l.situacao === 'parecido' && l.parecidoCom ? `Parecido com ${l.parecidoCom}` : SITUACOES[l.situacao].rotulo}
                        </span>
                      </td>
                    </tr>
                    {exp && (
                      <tr className="border-b border-[#F1F3F6] bg-[#FBFBFC]">
                        <td colSpan={5} className="px-4 pb-3.5 pt-1">
                          <p className="text-[11.5px] text-omni-muted mb-2">{fmt(l.mapas.length)} {l.mapas.length === 1 ? 'mapa usa' : 'mapas usam'} este valor</p>
                          <div className="flex flex-wrap gap-1.5">
                            {l.mapas.slice(0, 30).map((m) => (
                              <button key={m.id} type="button" onClick={(e) => { e.stopPropagation(); onOpenMap(m); }}
                                className="text-xs px-2.5 py-1 rounded-full border border-omni-line bg-white text-omni-ink hover:border-omni-rubi/50 hover:text-omni-bordo cursor-pointer max-w-[320px] truncate">
                                {m.titulo}
                              </button>
                            ))}
                            {l.mapas.length > 30 && <span className="text-xs text-omni-muted self-center">e mais {fmt(l.mapas.length - 30)}</span>}
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
              {ordem.ordenada.length === 0 && (
                <tr><td colSpan={5} className="px-4 py-8 text-center text-sm text-omni-muted">Nenhum valor {termo ? 'para essa busca' : 'nesse filtro'}.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
