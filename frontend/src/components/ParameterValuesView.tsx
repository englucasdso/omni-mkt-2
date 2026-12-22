import React, { useMemo, useState } from 'react';
import { SeletorComBusca } from './ui/SeletorComBusca';
import { ChevronDown, ChevronRight, X } from 'lucide-react';
import type { Artifact } from '../types';
import { isMap } from '../domain/artifacts';
import { chavesDosMapas, ehCta, linhasPorValor, ocorrenciasDaChave, parecidosDaChave, type LinhaValor, type SituacaoValor } from '../domain/parametros/valores';
import { normalizeSearchText } from '../utils/contextualSearch';
import { tituloDe, useOrdenacao } from './TabelaOrdenavel';

/**
 * Parâmetros › Por valor: em vez da chave, o que está escrito nela.
 * A chave element_name vem pronta como "CTAs". Filtra por produto e subproduto (a mesma divisão da árvore).
 */

type Situacao = SituacaoValor;

const SITUACOES: Record<Situacao, { rotulo: string; classe: string }> = {
  padrao: { rotulo: 'Padrão', classe: 'bg-[#ECFDF3] text-[#15803D]' },
  parecido: { rotulo: 'Parecido', classe: 'bg-[#FFF4E5] text-[#B45309]' },
  fora: { rotulo: 'Fora do padrão', classe: 'bg-[#FFF4E5] text-[#B45309]' },
  dinamico: { rotulo: 'Dinâmico', classe: 'bg-[#F1F3F6] text-[#4A505C]' },
};
const fmt = (n: number) => n.toLocaleString('pt-BR');
/** Telas mostradas por mapa na linha aberta; o resto abre o mapa na próxima delas */
const MAX_TELAS = 5;

export const ParameterValuesView: React.FC<{
  artifacts: Artifact[];
  /** Abre o mapa; com o índice da tela, já aberto e destacado nela */
  onOpenMap: (map: Artifact, telaIndice?: number) => void;
  searchTerm?: string;
}> = ({ artifacts, onOpenMap, searchTerm = '' }) => {
  const mapas = useMemo(() => artifacts.filter((a) => isMap(a)), [artifacts]);

  // Chaves usadas nos códigos de disparo, da mais usada para a menos
  const chaves = useMemo(() => chavesDosMapas(mapas), [mapas]);
  const padraoChave = chaves.find(ehCta) || chaves[0] || '';
  const [chaveEscolhida, setChave] = useState('');
  const chave = chaveEscolhida && chaves.includes(chaveEscolhida) ? chaveEscolhida : padraoChave;
  const [produto, setProduto] = useState('');
  const [subproduto, setSubproduto] = useState('');
  // PR 81: filtro por situação (padrão, parecido, fora do padrão, dinâmico)
  const [situacao, setSituacao] = useState<'' | Situacao>('');
  const [aberto, setAberto] = useState<string | null>(null);

  // Ocorrências da chave: valor, mapa, tela, produto e o evento que vai junto
  const ocorrencias = useMemo(() => ocorrenciasDaChave(mapas, chave), [mapas, chave]);

  // Mesmo CTA escrito diferente: usa a mesma regra da aba Por chave (erro de digitação e grafia)
  const parecidos = useMemo(() => parecidosDaChave(mapas, chave), [mapas, chave]);
  const montar = (lista: typeof ocorrencias): LinhaValor[] => linhasPorValor(lista, parecidos);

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
  const naSituacao = situacao ? linhasTodas.filter((l) => l.situacao === situacao) : linhasTodas;
  const linhas = termo ? naSituacao.filter((l) => normalizeSearchText(`${l.valor} ${l.eventoJunto} ${l.mapas.map((m) => m.titulo).join(' ')}`).includes(termo)) : naSituacao;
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
          <SeletorComBusca rotulo="Chave do parâmetro" mono ativo={false} className="max-w-[320px]" valor={chave} onChange={(v) => { setChave(v); setAberto(null); }}
            opcoes={chaves.map((k) => ({ valor: k, rotulo: ehCta(k) ? `${k} · CTAs` : k }))} />
        </label>
        <span className="w-px h-6 bg-omni-line mx-1" />
        <label className="flex items-center gap-2 text-xs text-omni-muted">
          Produto
          <SeletorComBusca rotulo="Produto" valor={produto} onChange={(v) => { setProduto(v); setSubproduto(''); }}
            opcoes={[{ valor: '', rotulo: 'Todos' }, ...porProduto.map((p) => ({ valor: p.nome, rotulo: p.nome }))]} />
        </label>
        <label className="flex items-center gap-2 text-xs text-omni-muted">
          Subproduto
          <SeletorComBusca rotulo="Subproduto" desabilitado={!produto} valor={subproduto} onChange={setSubproduto}
            opcoes={[{ valor: '', rotulo: 'Todos' }, ...subprodutos.map((x) => ({ valor: x, rotulo: x }))]} />
        </label>
        <label className="flex items-center gap-2 text-xs text-omni-muted">
          Situação
          <SeletorComBusca rotulo="Situação" valor={situacao} onChange={(v) => setSituacao(v as '' | Situacao)}
            opcoes={[{ valor: '', rotulo: 'Todas' }, ...(Object.keys(SITUACOES) as Situacao[]).map((x) => ({ valor: x, rotulo: `${SITUACOES[x].rotulo} · ${fmt(conta(x))}` }))]} />
        </label>
        {(produto || subproduto || situacao) && (
          <button type="button" onClick={() => { setProduto(''); setSubproduto(''); setSituacao(''); }} className="inline-flex items-center gap-1 text-xs font-semibold text-omni-bordo hover:underline cursor-pointer">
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
                          <p className="text-[11.5px] text-omni-muted mb-2.5">{fmt(l.mapas.length)} {l.mapas.length === 1 ? 'mapa usa' : 'mapas usam'} este valor em {fmt(l.telas)} {l.telas === 1 ? 'tela' : 'telas'}. Clique na tela para abrir o mapa nela.</p>
                          <div className="flex flex-col gap-3">
                            {l.mapas.slice(0, 30).map((m) => {
                              const telas = l.telasPorMapa.get(m.id) || [];
                              const resto = telas.length - MAX_TELAS;
                              return (
                                <div key={m.id} className="min-w-0">
                                  <p className="text-[12.5px] font-semibold text-omni-ink truncate mb-1.5" title={m.titulo}>{m.titulo}</p>
                                  <div className="flex flex-wrap gap-1.5">
                                    {telas.slice(0, MAX_TELAS).map((t) => (
                                      <button key={t.indice} type="button" onClick={(e) => { e.stopPropagation(); onOpenMap(m, t.indice); }}
                                        className="text-xs px-2.5 py-1 rounded-md border border-omni-line bg-white text-omni-ink hover:border-omni-rubi/50 hover:text-omni-bordo cursor-pointer max-w-[280px] truncate">
                                        Tela {t.indice + 1}{t.secao ? <span className="text-omni-muted"> · {t.secao}</span> : null}
                                      </button>
                                    ))}
                                    {resto > 0 && (
                                      <button type="button" onClick={(e) => { e.stopPropagation(); onOpenMap(m, telas[MAX_TELAS].indice); }}
                                        className="text-xs px-2 py-1 text-omni-bordo hover:underline cursor-pointer">
                                        e mais {fmt(resto)}
                                      </button>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                            {l.mapas.length > 30 && <span className="text-xs text-omni-muted">e mais {fmt(l.mapas.length - 30)} mapas</span>}
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
              {ordem.ordenada.length === 0 && (
                <tr><td colSpan={5} className="px-4 py-8 text-center text-sm text-omni-muted">Nenhum valor {termo ? "para essa busca" : "nesse filtro"}.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
