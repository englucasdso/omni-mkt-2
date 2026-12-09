import React, { useEffect, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { fetchGa4Propriedades, fetchGtmConteineres, GovernancaErro, type Ga4Propriedade, type GtmConteiner } from '../../services/governanca';

const comoErro = (e: unknown) => (e instanceof GovernancaErro ? e : new GovernancaErro(String((e as Error)?.message || e), null));

/**
 * Seletores do canto superior direito: qual propriedade do GA4 e qual contêiner
 * do Tag Manager as telas de Governança analisam. A escolha fica guardada no navegador.
 */
const selectCls = 'appearance-none h-8 pl-3 pr-8 bg-white border border-omni-line rounded-lg text-xs font-ui text-omni-ink focus:outline-none focus:ring-2 focus:ring-omni-rubi/20 focus:border-omni-rubi cursor-pointer max-w-[340px] truncate';

const Caixa: React.FC<{ rotulo: string; children: React.ReactNode }> = ({ rotulo, children }) => (
  <label className="flex items-center gap-2 text-xs font-ui text-omni-muted">
    <span className="shrink-0">{rotulo}</span>
    <span className="relative">
      {children}
      <ChevronDown className="w-3.5 h-3.5 text-omni-muted absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
    </span>
  </label>
);

export const Ga4PropertyPicker: React.FC<{ value: string; onChange: (p: Ga4Propriedade | null) => void; onErro?: (e: GovernancaErro | null) => void }> = ({ value, onChange, onErro }) => {
  const [itens, setItens] = useState<Ga4Propriedade[] | null>(null);
  const [erro, setErro] = useState('');
  useEffect(() => {
    fetchGa4Propriedades()
      .then((r) => {
        onErro?.(null);
        setItens(r.itens);
        // Sem escolha guardada (ou escolha que sumiu): fica a primeira
        const atual = r.itens.find((p) => p.id === value) || r.itens[0] || null;
        onChange(atual);
      })
      .catch((e) => { const er = comoErro(e); setErro(er.message); onErro?.(er); onChange(null); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (erro) return <span className="text-xs text-omni-muted" title={erro}>GA4 indisponível agora</span>;
  if (!itens) return <span className="text-xs text-omni-muted">Carregando propriedades…</span>;
  if (!itens.length) return <span className="text-xs text-omni-muted">Nenhuma propriedade liberada para o login</span>;
  return (
    <Caixa rotulo="Propriedade GA4">
      <select className={selectCls} value={value} onChange={(e) => onChange(itens.find((p) => p.id === e.target.value) || null)}>
        {[...new Set(itens.map((p) => p.conta))].map((conta) => (
          <optgroup key={conta} label={conta}>
            {itens.filter((p) => p.conta === conta).map((p) => <option key={p.id} value={p.id}>{p.nome} ({p.id})</option>)}
          </optgroup>
        ))}
      </select>
    </Caixa>
  );
};

export const GtmContainerPicker: React.FC<{ value: string; onChange: (c: GtmConteiner | null) => void; onErro?: (e: GovernancaErro | null) => void }> = ({ value, onChange, onErro }) => {
  const [itens, setItens] = useState<GtmConteiner[] | null>(null);
  const [erro, setErro] = useState('');
  const chave = (c: GtmConteiner) => `${c.contaId}:${c.id}`;
  useEffect(() => {
    fetchGtmConteineres()
      .then((r) => {
        onErro?.(null);
        setItens(r.itens);
        const atual = r.itens.find((c) => chave(c) === value) || r.itens[0] || null;
        onChange(atual);
      })
      .catch((e) => { const er = comoErro(e); setErro(er.message); onErro?.(er); onChange(null); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (erro) return <span className="text-xs text-omni-muted" title={erro}>Tag Manager indisponível agora</span>;
  if (!itens) return <span className="text-xs text-omni-muted">Carregando contêineres…</span>;
  if (!itens.length) return <span className="text-xs text-omni-muted">Nenhum contêiner liberado para o login</span>;
  return (
    <Caixa rotulo="Contêiner">
      <select className={selectCls} value={value} onChange={(e) => onChange(itens.find((c) => chave(c) === e.target.value) || null)}>
        {[...new Set(itens.map((c) => c.conta))].map((conta) => (
          <optgroup key={conta} label={conta}>
            {itens.filter((c) => c.conta === conta).map((c) => <option key={chave(c)} value={chave(c)}>{c.nome} ({c.publicId})</option>)}
          </optgroup>
        ))}
      </select>
    </Caixa>
  );
};
