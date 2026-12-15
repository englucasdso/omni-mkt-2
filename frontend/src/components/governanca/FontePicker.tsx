import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Minus, Search, TriangleAlert, X } from 'lucide-react';
import type { Artifact } from '../../types';
import { isMap } from '../../domain/artifacts';
import { mapHeader } from '../../domain/export/mapContract';
import {
  chaveConteiner, conteineresLigados as ligados, GovernancaErro, resolverFonte, salvarFonteDoTime,
  type FonteDoTime, type Ga4Propriedade, type GtmConteiner, type RelacaoFontes,
} from '../../services/governanca';
import { podeComo } from '../../auth/AuthGate';

/**
 * Seletor único das telas de Governança: a propriedade do GA4 e os contêineres do Tag Manager.
 * Um GA4 pode ter vários GTMs: os ligados a ele pelos cabeçalhos dos mapas vêm todos marcados.
 * Tem busca por nome, ID da propriedade, G- e GTM-.
 * A fonte é a do time, igual para todo mundo: só o admin troca (fica salva no servidor).
 * Quem não é admin pode olhar outra propriedade só nesta visita; ao recarregar, volta a do time.
 */

const comoErro = (e: unknown) => (e instanceof GovernancaErro ? e : new GovernancaErro(String((e as Error)?.message || e), null));
const sem = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const plural = (n: number, um: string, varios: string) => `${n.toLocaleString('pt-BR')} ${n === 1 ? um : varios}`;

const Caixinha: React.FC<{ estado: 'sim' | 'nao' | 'parte' }> = ({ estado }) => (
  <span className={`w-4 h-4 rounded-[4px] border-[1.5px] shrink-0 flex items-center justify-center ${estado === 'sim' ? 'bg-omni-rubi border-omni-rubi' : estado === 'parte' ? 'border-omni-rubi bg-white' : 'border-[#C4C9D2] bg-white'}`}>
    {estado === 'sim' && <Check className="w-3 h-3 text-white" strokeWidth={3.5} />}
    {estado === 'parte' && <Minus className="w-3 h-3 text-omni-rubi" strokeWidth={3.5} />}
  </span>
);

export const FonteSeletor: React.FC<{
  artifacts: Artifact[];
  propriedade: Ga4Propriedade | null;
  conteineres: GtmConteiner[];
  onChange: (p: Ga4Propriedade | null, c: GtmConteiner[]) => void;
  onErroGa4?: (e: GovernancaErro | null) => void;
  onErroGtm?: (e: GovernancaErro | null) => void;
}> = ({ artifacts, propriedade, conteineres, onChange, onErroGa4, onErroGtm }) => {
  const [props, setProps] = useState<Ga4Propriedade[] | null>(null);
  const [conts, setConts] = useState<GtmConteiner[]>([]);
  const [rel, setRel] = useState<RelacaoFontes | null>(null);
  const [doTime, setDoTime] = useState<FonteDoTime | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erroSalvar, setErroSalvar] = useState('');
  const [erroGa4, setErroGa4] = useState('');
  const admin = podeComo('admin');
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState('');
  const [rascunhoP, setRascunhoP] = useState<Ga4Propriedade | null>(null);
  const [rascunhoC, setRascunhoC] = useState<string[]>([]);
  const ref = useRef<HTMLDivElement>(null);
  const campo = useRef<HTMLInputElement>(null);

  // Cabeçalho de cada mapa (GA4 e GTM como estão no Confluence)
  const cabecalhos = useMemo(() => artifacts.filter((a) => isMap(a)).map((a) => {
    const h = mapHeader(a);
    return { id: String(a.id), ga4: h.ga4 || '', gtm: h.gtm || '' };
  }).filter((m) => m.ga4 || m.gtm), [artifacts]);

  // Leitura inicial: a fonte do time (ou, sem nenhuma, a propriedade com mais mapas e os GTMs dela)
  useEffect(() => {
    let vivo = true;
    resolverFonte(cabecalhos, { comVisita: true }).then((f) => {
      if (!vivo) return;
      if (f.erroGa4) setErroGa4(f.erroGa4.message);
      onErroGa4?.(f.erroGa4);
      onErroGtm?.(f.erroGtm);
      setProps(f.props);
      setConts(f.conts);
      setRel(f.rel);
      setDoTime(f.doTime);
      onChange(f.propriedade, f.conteineres);
    });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cabecalhos.length]);

  // Fechar ao clicar fora ou com Esc
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setAberto(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setAberto(false); };
    document.addEventListener('mousedown', fora);
    document.addEventListener('keydown', esc);
    setTimeout(() => campo.current?.focus(), 0);
    return () => { document.removeEventListener('mousedown', fora); document.removeEventListener('keydown', esc); };
  }, [aberto]);

  const abrir = () => {
    setRascunhoP(propriedade);
    setRascunhoC(conteineres.map(chaveConteiner));
    setBusca('');
    setAberto(true);
  };
  const escolherPropriedade = (p: Ga4Propriedade) => {
    setRascunhoP(p);
    setRascunhoC(ligados(rel, p.id, conts).map((x) => chaveConteiner(x.c)));
  };
  const aplicar = async () => {
    const lista = rascunhoC.map((k) => conts.find((c) => chaveConteiner(c) === k)).filter(Boolean) as GtmConteiner[];
    setErroSalvar('');
    if (admin && rascunhoP) {
      // Admin: vira a fonte do time, para todo mundo
      setSalvando(true);
      try {
        setDoTime(await salvarFonteDoTime(rascunhoP.id, rascunhoC));
      } catch (e) {
        setErroSalvar(String((e as Error)?.message || e));
        setSalvando(false);
        return;
      }
      setSalvando(false);
    }
    onChange(rascunhoP, lista);
    setAberto(false);
  };

  const ehDoTime = Boolean(doTime && propriedade && doTime.propriedade === propriedade.id
    && doTime.conteineres.length === conteineres.length && conteineres.every((c) => doTime.conteineres.includes(chaveConteiner(c))));
  const voltarAoTime = () => {
    if (!doTime) return;
    const p = props?.find((x) => x.id === doTime.propriedade) || null;
    const lista = doTime.conteineres.map((k) => conts.find((c) => chaveConteiner(c) === k)).filter(Boolean) as GtmConteiner[];
    onChange(p, lista.length || !p ? lista : ligados(rel, p.id, conts).map((x) => x.c));
  };

  if (erroGa4 && !conts.length) return <span className="text-xs text-omni-muted" title={erroGa4}>GA4 e Tag Manager indisponíveis agora</span>;
  if (!props) return <span className="text-xs text-omni-muted">Carregando propriedades e contêineres…</span>;

  // Busca: nome, ID da propriedade, G- (pelos fluxos) e GTM-
  const q = sem(busca.trim());
  const bate = (...txt: (string | undefined)[]) => !q || txt.some((t) => t && sem(t).includes(q));
  const listaP = props.filter((p) => bate(p.nome, p.id, p.conta, ...(rel?.medicoes[p.id] || []))
    || (q && ligados(rel, p.id, conts).some((x) => bate(x.c.publicId, x.c.nome))));
  const doGa4 = rascunhoP ? ligados(rel, rascunhoP.id, conts) : [];
  const chavesGa4 = new Set(doGa4.map((x) => chaveConteiner(x.c)));
  const ligadosVisiveis = doGa4.filter((x) => bate(x.c.nome, x.c.publicId, x.c.conta));
  // Outros contêineres só aparecem na busca (ou quando o GA4 não tem nenhum ligado)
  const outros = conts.filter((c) => !chavesGa4.has(chaveConteiner(c)) && (q ? bate(c.nome, c.publicId, c.conta) : !doGa4.length));
  const semGtm = rascunhoP ? rel?.propriedades[rascunhoP.id]?.semGtm.length || 0 : 0;
  const marcados = doGa4.filter((x) => rascunhoC.includes(chaveConteiner(x.c))).length;
  const estadoTodos: 'sim' | 'nao' | 'parte' = !doGa4.length || marcados === 0 ? 'nao' : marcados === doGa4.length ? 'sim' : 'parte';
  const alternar = (k: string) => setRascunhoC((l) => (l.includes(k) ? l.filter((x) => x !== k) : [...l, k]));
  const alternarTodos = () => setRascunhoC((l) => (estadoTodos === 'sim' ? l.filter((k) => !chavesGa4.has(k)) : [...new Set([...l, ...chavesGa4])]));

  const rotuloConts = conteineres.length === 0 ? 'nenhum contêiner' : conteineres.length === 1 ? `${conteineres[0].nome} · ${conteineres[0].publicId}` : plural(conteineres.length, 'contêiner', 'contêineres');
  const linha = 'w-full flex items-center gap-2.5 px-2.5 min-h-[48px] rounded-lg text-left text-[13px] leading-tight cursor-pointer';

  return (
    <div ref={ref} className="relative flex items-center gap-2">
      {doTime && !ehDoTime && (
        <button type="button" onClick={voltarAoTime} className="text-xs font-semibold text-omni-bordo hover:underline cursor-pointer whitespace-nowrap">Voltar à fonte do time</button>
      )}
      <button type="button" onClick={() => (aberto ? setAberto(false) : abrir())} aria-expanded={aberto}
        className="h-9 flex items-center gap-2 pl-3 pr-2.5 bg-white border border-omni-line rounded-lg text-xs font-ui text-omni-ink hover:border-omni-rubi/50 cursor-pointer max-w-[560px]">
        <span className="text-omni-muted shrink-0">{ehDoTime || !doTime ? 'Fonte do time' : 'Vendo'}</span>
        <b className="font-semibold truncate">{propriedade ? propriedade.nome : 'Escolha um GA4'}</b>
        <span className="text-omni-muted shrink-0">+</span>
        <span className="truncate">{rotuloConts}</span>
        <ChevronDown className="w-3.5 h-3.5 text-omni-muted shrink-0" aria-hidden="true" />
      </button>

      {aberto && (
        <div className="absolute right-0 top-11 z-50 w-[760px] max-w-[calc(100vw-120px)] bg-white border border-omni-line rounded-2xl shadow-overlay p-4">
          <div className="relative">
            <Search className="w-4 h-4 text-omni-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
            <input ref={campo} type="text" value={busca} onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar por nome, ID da propriedade, G- ou GTM-" aria-label="Buscar propriedade ou contêiner"
              className="w-full h-10 pl-9 pr-8 border-[1.5px] border-omni-line rounded-lg text-[13.5px] text-omni-ink placeholder:text-omni-muted focus:outline-none focus:border-omni-rubi" />
            {busca && <button type="button" onClick={() => setBusca('')} aria-label="Limpar busca" className="absolute right-2.5 top-1/2 -translate-y-1/2 text-omni-muted hover:text-omni-ink cursor-pointer"><X className="w-3.5 h-3.5" /></button>}
          </div>

          <div className="grid grid-cols-2 gap-4 mt-3">
            <div className="max-h-[340px] overflow-y-auto pr-1">
              <p className="text-[11.5px] font-semibold text-omni-muted px-2 py-1">Propriedade do GA4</p>
              {listaP.length === 0 && <p className="text-xs text-omni-muted px-2 py-2">Nenhuma propriedade com “{busca}”.</p>}
              {listaP.map((p) => {
                const r = rel?.propriedades[p.id];
                const nG = r ? Object.keys(r.conteineres).length : 0;
                return (
                  <button key={p.id} type="button" onClick={() => escolherPropriedade(p)}
                    className={`${linha} ${rascunhoP?.id === p.id ? 'bg-omni-rubi/10' : 'hover:bg-omni-mist'}`}>
                    <span className="flex-1 min-w-0 py-1.5"><span className="block font-semibold text-omni-ink truncate">{p.nome}</span><span className="block font-mono text-[11.5px] text-omni-muted mt-0.5">{p.id}</span></span>
                    <span className="text-xs text-omni-muted shrink-0">{r ? `${plural(r.mapas.length, 'mapa', 'mapas')} · ${plural(nG, 'GTM', 'GTMs')}` : 'sem mapas'}</span>
                  </button>
                );
              })}
            </div>

            <div className="border-l border-omni-line-subtle pl-4 max-h-[340px] overflow-y-auto pr-1">
              <p className="text-[11.5px] font-semibold text-omni-muted px-2 py-1">{rascunhoP ? `Contêineres ligados a ${rascunhoP.nome} pelos mapas` : 'Contêineres'}</p>
              {doGa4.length > 0 && (
                <>
                  <button type="button" onClick={alternarTodos} className={`${linha} hover:bg-omni-mist border-b border-omni-line-subtle rounded-none mb-1`}>
                    <Caixinha estado={estadoTodos} /><span className="flex-1 font-semibold text-omni-ink">Todos os contêineres</span>
                    <span className="text-xs text-omni-muted">{plural(doGa4.length, 'contêiner', 'contêineres')}</span>
                  </button>
                  {ligadosVisiveis.map(({ c, mapas }) => (
                    <button key={chaveConteiner(c)} type="button" onClick={() => alternar(chaveConteiner(c))} className={`${linha} hover:bg-omni-mist`}>
                      <Caixinha estado={rascunhoC.includes(chaveConteiner(c)) ? 'sim' : 'nao'} />
                      <span className="flex-1 min-w-0 py-1.5"><span className="block font-semibold text-omni-ink truncate">{c.nome}</span><span className="block font-mono text-[11.5px] text-omni-muted mt-0.5">{c.publicId}</span></span>
                      <span className="text-xs text-omni-muted shrink-0">{plural(mapas, 'mapa', 'mapas')}</span>
                    </button>
                  ))}
                </>
              )}
              {rascunhoP && !doGa4.length && <p className="text-xs text-omni-muted px-2 py-1.5">Nenhum mapa desta propriedade informa o GTM. Escolha o contêiner abaixo.</p>}
              {outros.length > 0 && (
                <>
                  <p className="text-[11.5px] font-semibold text-omni-muted px-2 pt-3 pb-1">{doGa4.length ? 'Outros contêineres' : 'Contêineres que o OMNI acessa'}</p>
                  {outros.map((c) => (
                    <button key={chaveConteiner(c)} type="button" onClick={() => alternar(chaveConteiner(c))} className={`${linha} hover:bg-omni-mist`}>
                      <Caixinha estado={rascunhoC.includes(chaveConteiner(c)) ? 'sim' : 'nao'} />
                      <span className="flex-1 min-w-0 py-1.5"><span className="block font-semibold text-omni-ink truncate">{c.nome}</span><span className="block font-mono text-[11.5px] text-omni-muted mt-0.5">{c.publicId}</span></span>
                    </button>
                  ))}
                </>
              )}
              {semGtm > 0 && (
                <p className="flex gap-1.5 items-start text-[12.5px] text-[#B45309] px-2 pt-3"><TriangleAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  {plural(semGtm, 'mapa desta propriedade não informa', 'mapas desta propriedade não informam')} o GTM no cabeçalho
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-omni-line-subtle mt-3 pt-3">
            <p className="flex-1 text-[12px] text-omni-muted leading-snug pr-2">
              {erroSalvar ? <span className="text-[#B45309]">{erroSalvar}</span>
                : admin ? 'Ao aplicar, esta vira a fonte do time: todo mundo passa a ver esta propriedade e estes contêineres.'
                : `Vale só para esta visita. A fonte do time${doTime ? '' : ' (a propriedade com mais mapas)'} é escolhida pelo admin.`}
            </p>
            <button type="button" onClick={() => setAberto(false)} className="h-8 px-3.5 rounded-full border border-omni-line text-xs font-semibold text-omni-ink-secondary hover:bg-omni-mist cursor-pointer">Cancelar</button>
            <button type="button" onClick={aplicar} disabled={!rascunhoP || salvando}
              className="h-8 px-3.5 rounded-full bg-omni-rubi text-white text-xs font-semibold hover:bg-omni-bordo disabled:opacity-50 cursor-pointer">
              {salvando ? 'Salvando…' : admin ? 'Salvar para o time' : 'Aplicar'}{rascunhoC.length ? ` · ${plural(rascunhoC.length, 'contêiner', 'contêineres')}` : ''}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
