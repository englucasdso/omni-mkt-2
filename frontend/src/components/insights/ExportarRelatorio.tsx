import React, { useEffect, useMemo, useState } from 'react';
import { SeletorComBusca } from '../ui/SeletorComBusca';
import { Download, Loader2, X } from 'lucide-react';
import { Botao } from '../ui/Botao';
import { baixarArquivo, baixarRelatorioPdf } from '../../services/insights';

export type TipoRelatorio = 'gestao' | 'ctas';

const TIPOS: { id: TipoRelatorio; titulo: string; texto: string }[] = [
  { id: 'gestao', titulo: 'Resumo de gestão', texto: 'Os indicadores, a evolução, onde agir e a tabela por produto. 1 página.' },
  { id: 'ctas', titulo: 'Levantamento de CTAs', texto: 'Os CTAs (element_name) por produto, com o que padronizar. Pode vir com a planilha.' },
];

export interface OpcoesRelatorio { tipo: TipoRelatorio; produto: string; resumo: boolean }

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
  gerarCsv: (produto: string) => string | null;
  nomeArquivo: (o: OpcoesRelatorio) => string;
  /** Relatório escolhido no menu Exportar (PR 72) */
  tipoInicial?: TipoRelatorio;
}> = ({ aberto, onFechar, produtos, produtoInicial = '', mes, temCtas, gerarHtml, gerarCsv, nomeArquivo, tipoInicial = 'gestao' }) => {
  const [tipo, setTipo] = useState<TipoRelatorio>(tipoInicial);
  useEffect(() => { if (aberto) setTipo(tipoInicial); }, [aberto, tipoInicial]);
  const [produto, setProduto] = useState(produtoInicial);
  const [resumo, setResumo] = useState(true);
  const [planilha, setPlanilha] = useState(true);
  const [gerando, setGerando] = useState(false);
  const [aviso, setAviso] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);

  useEffect(() => { if (aberto) { setAviso(null); setProduto(produtoInicial); } }, [aberto, produtoInicial]);
  useEffect(() => {
    if (!aberto) return;
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && !gerando && onFechar();
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [aberto, gerando, onFechar]);

  const opcoes: OpcoesRelatorio = { tipo, produto, resumo };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const html = useMemo(() => (aberto ? gerarHtml(opcoes) : ''), [aberto, tipo, produto, resumo, gerarHtml]);

  if (!aberto) return null;

  const baixar = async () => {
    setGerando(true);
    setAviso(null);
    try {
      const nome = nomeArquivo(opcoes);
      const como = await baixarRelatorioPdf(html, nome);
      if (tipo === 'ctas' && planilha) {
        const csv = gerarCsv(produto);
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
              <SeletorComBusca rotulo="Produtos" className="w-full !h-10" ativo={false} valor={produto} onChange={setProduto}
                opcoes={[{ valor: '', rotulo: 'Todos' }, ...produtos.map((p) => ({ valor: p, rotulo: p }))]} />
            </div>
          </div>

          <div className="mt-4 space-y-2">
            <label className="flex items-center gap-2 text-[13px] text-omni-ink cursor-pointer">
              <input type="checkbox" checked={resumo} onChange={(e) => setResumo(e.target.checked)} className="w-4 h-4 accent-omni-rubi" />
              Resumo em texto no começo
            </label>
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
          <p className="text-[11.5px] text-omni-muted mt-2.5">A primeira página, como vai sair no PDF.</p>
        </div>
      </div>
    </div>
  );
};
