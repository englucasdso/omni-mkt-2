import React, { useEffect, useMemo, useState } from 'react';
import { Check, ChevronDown, Download, Loader2, X } from 'lucide-react';
import { PAGINAS_RELATORIO, type PaginaRelatorio } from '../../domain/insights/relatorio';
import { Botao } from '../ui/Botao';
import { baixarArquivo, baixarRelatorioPdf } from '../../services/insights';
import { paginarRelatorio } from './paginar';

export type TipoRelatorio = 'gestao' | 'ctas';

const TIPOS: { id: TipoRelatorio; titulo: string; texto: string }[] = [
  { id: 'gestao', titulo: 'Relatório de mensuração', texto: 'Para a gestão: por produto, por subproduto, conversões e o que está documentado × o que chega.' },
  { id: 'ctas', titulo: 'Levantamento de CTAs', texto: 'Os CTAs (element_name) por produto, com o que padronizar. Pode vir com a planilha.' },
];

/** produtos vazio = todos; um só = visão do produto (PR 80) */
export interface OpcoesRelatorio { tipo: TipoRelatorio; produtos: string[]; resumo: boolean; paginas: PaginaRelatorio[] }

const CHAVE_PAGINAS = 'omni:relatorio-paginas';
const TODAS: PaginaRelatorio[] = PAGINAS_RELATORIO.map((p) => p.id);
function lerPaginas(): PaginaRelatorio[] {
  try {
    const v = JSON.parse(localStorage.getItem(CHAVE_PAGINAS) || 'null');
    if (Array.isArray(v)) return ['principal', ...v.filter((x: string) => TODAS.includes(x as PaginaRelatorio) && x !== 'principal')] as PaginaRelatorio[];
  } catch { /* sem armazenamento: todas */ }
  return TODAS;
}

/**
 * Janela de exportação: tipo de relatório, produtos e opções, com a prévia ao lado.
 * O PDF sai do servidor; se ele não conseguir, abre a impressão do navegador com o mesmo relatório.
 */
export const ExportarRelatorio: React.FC<{
  aberto: boolean;
  onFechar: () => void;
  produtos: string[];
  produtoInicial?: string;
  mes: string;
  temCtas: boolean;
  gerarHtml: (o: OpcoesRelatorio) => string;
  gerarCsv: (produtos: string[]) => string | null;
  nomeArquivo: (o: OpcoesRelatorio) => string;
  /** Relatório escolhido no menu Exportar (PR 72) */
  tipoInicial?: TipoRelatorio;
}> = ({ aberto, onFechar, produtos: produtos_, produtoInicial = '', mes, temCtas, gerarHtml, gerarCsv, nomeArquivo, tipoInicial = 'gestao' }) => {
  const [tipo, setTipo] = useState<TipoRelatorio>(tipoInicial);
  useEffect(() => { if (aberto) setTipo(tipoInicial); }, [aberto, tipoInicial]);
  const [produtos, setProdutos] = useState<string[]>(produtoInicial ? [produtoInicial] : []);
  const [listaAberta, setListaAberta] = useState(false);
  const [paginas, setPaginas] = useState<PaginaRelatorio[]>(lerPaginas);
  const marcarPagina = (id: PaginaRelatorio) => setPaginas((atual) => {
    const novo = atual.includes(id) ? atual.filter((x) => x !== id) : [...atual, id];
    try { localStorage.setItem(CHAVE_PAGINAS, JSON.stringify(novo)); } catch { /* segue sem lembrar */ }
    return novo;
  });
  const marcarProduto = (p: string) => setProdutos((atual) => (atual.includes(p) ? atual.filter((x) => x !== p) : [...atual, p]));
  const [resumo, setResumo] = useState(true);
  const [planilha, setPlanilha] = useState(true);
  const [gerando, setGerando] = useState(false);
  const [aviso, setAviso] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);

  useEffect(() => { if (aberto) { setAviso(null); setProdutos(produtoInicial ? [produtoInicial] : []); setListaAberta(false); } }, [aberto, produtoInicial]);
  useEffect(() => {
    if (!aberto) return;
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && !gerando && onFechar();
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [aberto, gerando, onFechar]);

  const opcoes: OpcoesRelatorio = { tipo, produtos, resumo, paginas };
  const um = produtos.length === 1;
  const paginasVisiveis = PAGINAS_RELATORIO.filter((p) => !(um && p.soVarios));
  const totalPaginas = paginasVisiveis.filter((p) => p.id === 'principal' || paginas.includes(p.id)).length;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const bruto = useMemo(() => (aberto ? gerarHtml(opcoes) : ''), [aberto, tipo, produtos.join('|'), resumo, paginas.join('|'), gerarHtml]);
  // PR 83: as folhas são medidas e divididas no navegador (o que não cabe vai para uma folha nova)
  const [paginado, setPaginado] = useState<{ de: string; html: string } | null>(null);
  useEffect(() => {
    let vivo = true;
    if (bruto) paginarRelatorio(bruto).then((h) => { if (vivo) setPaginado({ de: bruto, html: h }); });
    return () => { vivo = false; };
  }, [bruto]);
  const html = paginado?.de === bruto ? paginado.html : bruto;
  const folhas = (html.match(/<section class="folha"/g) || []).length;

  if (!aberto) return null;

  const baixar = async () => {
    setGerando(true);
    setAviso(null);
    try {
      const nome = nomeArquivo(opcoes);
      const final = paginado?.de === bruto ? paginado.html : await paginarRelatorio(bruto);
      const como = await baixarRelatorioPdf(final, nome);
      if (tipo === 'ctas' && planilha) {
        const csv = gerarCsv(produtos);
        if (csv) baixarArquivo(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `${nome}.csv`);
      }
      setAviso(como === 'baixado'
        ? { tipo: 'ok', texto: tipo === 'ctas' && planilha ? 'PDF e planilha baixados.' : 'PDF baixado.' }
        : { tipo: 'ok', texto: 'O servidor não conseguiu gerar o PDF; abrimos a impressão do navegador. Escolha "Salvar como PDF".' });
    } catch (e: any) {
      setAviso({ tipo: 'erro', texto: String(e?.message || e) });
    } finally {
      setGerando(false);
    }
  };

  const radio = (on: boolean) => `w-4 h-4 rounded-full shrink-0 mt-0.5 ${on ? 'border-[5px] border-omni-rubi' : 'border-[1.5px] border-[#C4CAD3]'}`;
  const caixa = 'h-10 w-full px-3 bg-white border border-[#D5D9E0] rounded-[10px] text-[13px] text-omni-ink focus:outline-none focus:border-omni-rubi';

  return (
    <div className="fixed inset-0 z-[70] bg-[rgba(17,24,39,0.45)] flex items-center justify-center p-4" onMouseDown={(e) => { if (e.target === e.currentTarget && !gerando) onFechar(); }}>
      <div role="dialog" aria-modal="true" aria-labelledby="exportar-titulo" className="w-full max-w-[920px] max-h-[92vh] overflow-auto bg-white rounded-[18px] shadow-2xl grid md:grid-cols-[1fr_300px]">
        <div className="p-6 sm:p-7">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 id="exportar-titulo" className="text-xl font-heading font-bold text-omni-ink">Exportar relatório</h2>
              <p className="text-[13px] text-omni-muted mt-1">Um PDF pronto para mandar, com os números de hoje.</p>
            </div>
            <button type="button" onClick={onFechar} disabled={gerando} aria-label="Fechar" className="p-1.5 rounded-lg text-omni-muted hover:bg-omni-mist cursor-pointer"><X className="w-5 h-5" /></button>
          </div>

          <div className="mt-5 space-y-2" role="radiogroup" aria-label="Tipo de relatório">
            {TIPOS.map((t) => {
              const on = tipo === t.id;
              const off = t.id === 'ctas' && !temCtas;
              return (
                <button key={t.id} type="button" role="radio" aria-checked={on} disabled={off} onClick={() => setTipo(t.id)}
                  className={`w-full flex gap-3 text-left px-4 py-3 rounded-xl cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 ${on ? 'border-2 border-omni-rubi bg-[#FFF7F8]' : 'border border-[#E6E9EE] bg-white hover:border-[#C4CAD3]'}`}>
                  <span className={radio(on)} aria-hidden="true" />
                  <span>
                    <span className="block text-[14px] font-semibold text-omni-ink">{t.titulo}</span>
                    <span className="block text-[12.5px] text-omni-muted mt-0.5">{off ? 'Nenhum mapa usa element_name nos códigos de disparo.' : t.texto}</span>
                  </span>
                </button>
              );
            })}
          </div>

          <div className="grid sm:grid-cols-2 gap-3 mt-4">
            <label className="block">
              <span className="block text-[12px] font-semibold text-omni-ink mb-1.5">Período</span>
              <span className={`${caixa} flex items-center bg-[#F7F8FA] text-omni-ink-secondary`}>{mes} · números de hoje</span>
            </label>
            <div className="block">
              <span className="block text-[12px] font-semibold text-omni-ink mb-1.5">Produtos</span>
              <button type="button" aria-expanded={listaAberta} onClick={() => setListaAberta((v) => !v)}
                className={`${caixa} flex items-center justify-between text-left cursor-pointer`}>
                <span className="truncate">{produtos.length === 0 ? 'Todos os produtos' : um ? produtos[0] : `${produtos.length} produtos`}</span>
                <ChevronDown className={`w-4 h-4 text-omni-muted shrink-0 transition-transform ${listaAberta ? 'rotate-180' : ''}`} />
              </button>
            </div>
          </div>
          {listaAberta && (
            <div className="mt-2 rounded-xl border border-[#E6E9EE] bg-white p-2">
              <button type="button" onClick={() => setProdutos([])} className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-[13px] text-left hover:bg-[#F7F8FA] cursor-pointer">
                <span className={`w-4 h-4 rounded-[5px] flex items-center justify-center ${produtos.length === 0 ? 'bg-omni-rubi text-white' : 'border-[1.5px] border-[#C4CAD3]'}`}>{produtos.length === 0 && <Check className="w-3 h-3" />}</span>
                <span className="font-semibold text-omni-ink">Todos os produtos</span>
              </button>
              <div className="grid sm:grid-cols-2 gap-x-2 max-h-[168px] overflow-auto mt-1">
                {produtos_.map((p) => {
                  const on = produtos.includes(p);
                  return (
                    <button key={p} type="button" onClick={() => marcarProduto(p)} className="flex items-center gap-2 px-2 py-1.5 rounded-lg text-[13px] text-left hover:bg-[#F7F8FA] cursor-pointer min-w-0">
                      <span className={`w-4 h-4 shrink-0 rounded-[5px] flex items-center justify-center ${on ? 'bg-omni-rubi text-white' : 'border-[1.5px] border-[#C4CAD3]'}`}>{on && <Check className="w-3 h-3" />}</span>
                      <span className="truncate text-omni-ink">{p}</span>
                    </button>
                  );
                })}
              </div>
              <p className="text-[11.5px] text-omni-muted px-2 pt-1.5">Um produto só gera a visão do produto, por subproduto e comparada com o banco.</p>
            </div>
          )}

          {tipo === 'gestao' && (
            <div className="mt-4">
              <span className="block text-[12px] font-semibold text-omni-ink mb-1.5">Páginas <span className="font-normal text-omni-muted">· {totalPaginas} {totalPaginas === 1 ? 'página' : 'páginas'}</span></span>
              <div className="grid sm:grid-cols-2 gap-1.5">
                {paginasVisiveis.map((p) => {
                  const fixa = p.id === 'principal';
                  const on = fixa || paginas.includes(p.id);
                  return (
                    <button key={p.id} type="button" disabled={fixa} onClick={() => marcarPagina(p.id)} aria-pressed={on}
                      className={`flex gap-2.5 text-left px-3 py-2 rounded-xl border cursor-pointer disabled:cursor-default ${on ? 'border-[#F3C5CE] bg-[#FFF7F8]' : 'border-[#E6E9EE] bg-white hover:border-[#C4CAD3]'}`}>
                      <span className={`w-4 h-4 mt-0.5 shrink-0 rounded-[5px] flex items-center justify-center ${on ? 'bg-omni-rubi text-white' : 'border-[1.5px] border-[#C4CAD3]'} ${fixa ? 'opacity-60' : ''}`}>{on && <Check className="w-3 h-3" />}</span>
                      <span className="min-w-0">
                        <span className="block text-[13px] font-semibold text-omni-ink">{p.titulo}{fixa && <span className="font-normal text-omni-muted"> · sempre vai</span>}</span>
                        <span className="block text-[11.5px] text-omni-muted leading-snug">{p.texto}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="mt-4 space-y-2">
            {/* PR 87: o relatório de gestão não tem mais o resumo em texto; o de CTAs continua com a opção */}
            {tipo === 'ctas' && (            <label className="flex items-center gap-2 text-[13px] text-omni-ink cursor-pointer">
                <input type="checkbox" checked={resumo} onChange={(e) => setResumo(e.target.checked)} className="w-4 h-4 accent-omni-rubi" />
                Resumo em texto no começo
              </label>
            )}
            {tipo === 'ctas' && (
              <label className="flex items-center gap-2 text-[13px] text-omni-ink cursor-pointer">
                <input type="checkbox" checked={planilha} onChange={(e) => setPlanilha(e.target.checked)} className="w-4 h-4 accent-omni-rubi" />
                Planilha (CSV) com a lista completa, cada mapa e tela
              </label>
            )}
          </div>

          {aviso && <p role="status" className={`mt-4 text-[13px] rounded-lg px-3 py-2 ${aviso.tipo === 'ok' ? 'bg-[#ECFDF3] text-[#15803D]' : 'bg-[#FDE7EA] text-[#A3122E]'}`}>{aviso.texto}</p>}

          <div className="flex justify-end gap-2 mt-6">
            <Botao onClick={onFechar} disabled={gerando}>{aviso?.tipo === 'ok' ? 'Fechar' : 'Cancelar'}</Botao>
            <Botao tipo="primario" onClick={baixar} disabled={gerando} icone={gerando ? ({ className }) => <Loader2 className={`${className} animate-spin`} /> : Download}>
              {gerando ? 'Gerando o PDF…' : 'Baixar PDF'}
            </Botao>
          </div>
        </div>

        <div className="hidden md:block bg-[#F3F4F6] border-l border-[#E6E9EE] p-5">
          <p className="text-[12px] font-semibold text-omni-muted mb-2.5">Prévia</p>
          <div className="w-[262px] h-[371px] overflow-hidden rounded-md bg-white shadow-sm border border-[#E6E9EE]">
            <iframe title="Prévia do relatório" srcDoc={html} sandbox="" tabIndex={-1}
              style={{ width: 794, height: 1123, border: 0, transform: 'scale(0.33)', transformOrigin: '0 0', pointerEvents: 'none' }} />
          </div>
          <p className="text-[11.5px] text-omni-muted mt-2.5">A primeira página, como vai sair no PDF{folhas ? ` (${folhas} ${folhas === 1 ? 'folha' : 'folhas'} no total)` : ''}.</p>
        </div>
      </div>
    </div>
  );
};
