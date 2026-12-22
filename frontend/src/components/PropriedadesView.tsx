/**
 * PR 84: Configurações › Propriedades (só admin). Qual propriedade do GA4 vale para cada produto,
 * em produção e em homologação. O subproduto pode ter um apontamento próprio.
 * Ordem: subproduto › produto › padrão do time › cabeçalho do mapa. Cada mudança é salva na hora.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight, Loader2, Search, X } from 'lucide-react';
import type { Artifact } from '../types';
import { isMap } from '../domain/artifacts';
import { PageHeader } from './PageHeader';
import { Aviso, avisar } from './ui/Avisos';
import { fetchApontamentos, fetchGa4Propriedades, fetchRelacao, salvarApontamentos, type Ga4Propriedade, type RelacaoFontes } from '../services/governanca';
import { cabecalhosDosMapas } from '../services/preCarregar';
import { chaveNome, propriedadesDoProduto, ROTULO_AMBIENTE, type Ambiente, type Apontamentos, type PropriedadeApontada } from '../domain/governanca/apontamentos';

const fmt = (n: number) => n.toLocaleString('pt-BR');
const LINK = 'text-[12.5px] font-semibold text-omni-rubi hover:text-omni-bordo cursor-pointer';
const nomeProduto = (a: Artifact) => String(a.produto || '').trim() || 'Sem produto';
const nomeSub = (a: Artifact) => String(a.subproduto || '').trim() || 'Sem subproduto';

const Chip: React.FC<{ p: PropriedadeApontada; nome: string; onTirar: () => void }> = ({ p, nome, onTirar }) => (
  <span className="inline-flex items-center gap-1.5 border border-omni-line rounded-full pl-2.5 pr-1 py-[3px] text-[12.5px] text-omni-ink bg-white mr-1.5 my-0.5">
    {nome}
    <span className={`rounded-full px-2 py-px text-[11px] font-semibold ${p.ambiente === 'producao' ? 'bg-[#F1F3F6] text-omni-ink' : 'bg-[#F3EEFF] text-[#6D28D9]'}`}>{ROTULO_AMBIENTE[p.ambiente] === 'produção' ? 'Produção' : 'Homologação'}</span>
    <button type="button" onClick={onTirar} aria-label={`Tirar ${nome}`} className="p-0.5 rounded-full text-[#9AA1AD] hover:text-omni-bordo hover:bg-omni-mist cursor-pointer"><X className="w-3 h-3" /></button>
  </span>
);

/** Menu "Adicionar": busca, ambiente e as propriedades (as citadas nos mapas do produto primeiro). */
const Adicionar: React.FC<{ rotulo: string; todas: Ga4Propriedade[]; sugeridas: { id: string; mapas: number }[]; ja: PropriedadeApontada[]; onEscolher: (p: PropriedadeApontada) => void }> = ({ rotulo, todas, sugeridas, ja, onEscolher }) => {
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState('');
  const [ambiente, setAmbiente] = useState<Ambiente>('producao');
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!aberto) return;
    const fechar = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setAberto(false); };
    document.addEventListener('mousedown', fechar);
    return () => document.removeEventListener('mousedown', fechar);
  }, [aberto]);
  const usos = new Map(sugeridas.map((s) => [s.id, s.mapas]));
  const termo = chaveNome(busca);
  const lista = todas
    .filter((p) => !ja.some((j) => j.id === p.id && j.ambiente === ambiente))
    .filter((p) => !termo || chaveNome(`${p.nome} ${p.id} ${p.conta}`).includes(termo))
    .sort((a, b) => (usos.get(b.id) || 0) - (usos.get(a.id) || 0) || a.nome.localeCompare(b.nome))
    .slice(0, 40);
  return (
    <span ref={ref} className="relative inline-block">
      <button type="button" onClick={() => setAberto((v) => !v)} className={LINK}>{rotulo}</button>
      {aberto && (
        <div className="absolute left-0 top-6 z-30 w-[330px] bg-white border border-omni-line rounded-2xl shadow-[0_18px_40px_-12px_rgba(0,0,0,0.25)] p-2.5">
          <label className="flex items-center gap-2 h-9 border border-omni-line rounded-lg px-2.5">
            <Search className="w-3.5 h-3.5 text-omni-muted" />
            <input autoFocus value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar propriedade…" className="flex-1 text-[12.5px] outline-none bg-transparent" />
          </label>
          <div className="flex gap-1.5 my-2.5">
            {(['producao', 'homologacao'] as Ambiente[]).map((a) => (
              <button key={a} type="button" onClick={() => setAmbiente(a)}
                className={`text-[12px] px-3 py-1 rounded-full cursor-pointer ${ambiente === a ? 'bg-omni-ink text-white font-semibold' : 'bg-[#F3F4F6] text-[#4A505C]'}`}>{a === 'producao' ? 'Produção' : 'Homologação'}</button>
            ))}
          </div>
          {sugeridas.length > 0 && !termo && <p className="text-[11.5px] text-omni-muted px-1 mb-1">Primeiro, as que os mapas deste produto citam no cabeçalho</p>}
          <ul className="max-h-[260px] overflow-y-auto">
            {lista.map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => { onEscolher({ id: p.id, ambiente }); setAberto(false); setBusca(''); }}
                  className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-[#F7F8FA] cursor-pointer">
                  <span className="block text-[13px] text-omni-ink">{p.nome}</span>
                  <span className="block text-[11.5px] text-omni-muted">{p.id}{usos.get(p.id) ? ` · citada em ${fmt(usos.get(p.id)!)} ${usos.get(p.id) === 1 ? 'mapa' : 'mapas'} deste produto` : ''}</span>
                </button>
              </li>
            ))}
            {lista.length === 0 && <li className="text-[12.5px] text-omni-muted px-2.5 py-2">Nenhuma propriedade encontrada.</li>}
          </ul>
        </div>
      )}
    </span>
  );
};

export const PropriedadesView: React.FC<{ artifacts: Artifact[] }> = ({ artifacts }) => {
  const [apont, setApont] = useState<Apontamentos | null>(null);
  const [props, setProps] = useState<Ga4Propriedade[]>([]);
  const [relacao, setRelacao] = useState<RelacaoFontes | null>(null);
  const [erro, setErro] = useState('');
  const [abertos, setAbertos] = useState<Set<string>>(() => new Set());
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    fetchApontamentos().then(setApont).catch((e) => setErro(e?.message || 'Erro ao ler os apontamentos.'));
    fetchGa4Propriedades().then((r) => setProps(r.itens || [])).catch(() => setProps([]));
  }, []);
  const mapas = useMemo(() => artifacts.filter((a) => isMap(a) && a.artifact_type === 'MAPA'), [artifacts]);
  useEffect(() => {
    const cab = cabecalhosDosMapas(mapas);
    if (cab.length) fetchRelacao(cab).then(setRelacao).catch(() => setRelacao(null));
  }, [mapas]);

  // Produto › subprodutos, com a quantidade de mapas
  const produtos = useMemo(() => {
    const m = new Map<string, { nome: string; mapas: Artifact[]; subs: Map<string, number> }>();
    for (const a of mapas) {
      const p = m.get(nomeProduto(a)) || { nome: nomeProduto(a), mapas: [], subs: new Map() };
      p.mapas.push(a);
      p.subs.set(nomeSub(a), (p.subs.get(nomeSub(a)) || 0) + 1);
      m.set(p.nome, p);
    }
    return [...m.values()].sort((a, b) => b.mapas.length - a.mapas.length);
  }, [mapas]);
  // Propriedade do cabeçalho de cada mapa
  const pidDoMapa = useMemo(() => {
    const m = new Map<string, string>();
    for (const [pid, r] of Object.entries(relacao?.propriedades || {})) for (const id of r.mapas) m.set(String(id), pid);
    return m;
  }, [relacao]);
  const nomeDe = (id: string) => props.find((p) => p.id === id)?.nome || `Propriedade ${id}`;

  const salvar = async (novo: Apontamentos) => {
    setApont(novo);
    setSalvando(true);
    try {
      setApont(await salvarApontamentos({ produtos: novo.produtos }));
    } catch (e: any) {
      avisar(`Não foi possível salvar: ${String(e?.message || e)}`, { tipo: 'erro' });
    } finally {
      setSalvando(false);
    }
  };
  const entrada = (produto: string) => apont?.produtos[produto] || { propriedades: [], subprodutos: {} };
  const mudarProduto = (produto: string, lista: PropriedadeApontada[]) => {
    if (!apont) return;
    salvar({ ...apont, produtos: { ...apont.produtos, [produto]: { ...entrada(produto), propriedades: lista } } });
  };
  const mudarSub = (produto: string, sub: string, lista: PropriedadeApontada[]) => {
    if (!apont) return;
    const e = entrada(produto);
    const subprodutos = { ...e.subprodutos };
    if (lista.length) subprodutos[sub] = lista; else delete subprodutos[sub];
    salvar({ ...apont, produtos: { ...apont.produtos, [produto]: { ...e, subprodutos } } });
  };

  const numeros = useMemo(() => {
    let apontados = 0, cobertos = 0, diferente = 0;
    for (const p of produtos) {
      const { lista } = propriedadesDoProduto(apont, p.nome, '');
      if (!lista.length) continue;
      apontados += 1;
      cobertos += p.mapas.length;
      const ids = new Set(lista.map((x) => x.id));
      diferente += p.mapas.filter((a) => { const pid = pidDoMapa.get(String(a.id)); return pid && !ids.has(pid); }).length;
    }
    return { apontados, cobertos, diferente };
  }, [produtos, apont, pidDoMapa]);

  const sugeridas = (p: { mapas: Artifact[] }) => {
    const c = new Map<string, number>();
    for (const a of p.mapas) { const pid = pidDoMapa.get(String(a.id)); if (pid) c.set(pid, (c.get(pid) || 0) + 1); }
    return [...c.entries()].map(([id, n]) => ({ id, mapas: n })).sort((a, b) => b.mapas - a.mapas);
  };

  return (
    <div className="w-full max-w-[1200px] mx-auto px-4 sm:px-8 pb-16">
      <PageHeader title="Propriedades" caminho={['Configurações', 'Administração']} subtitle="Qual propriedade do GA4 vale para cada produto, em produção e em homologação. Só admin." />
      {erro && <Aviso tipo="erro" titulo="Não deu para ler" className="mb-4">{erro}</Aviso>}
      {!apont && !erro && <p className="flex items-center gap-2 text-sm text-omni-muted py-10 justify-center"><Loader2 className="w-4 h-4 animate-spin" />Lendo os apontamentos…</p>}
      {apont && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mb-3">
            {[
              ['Produtos apontados', `${fmt(numeros.apontados)} de ${fmt(produtos.length)}`, 'os outros usam o cabeçalho do mapa'],
              ['Mapas cobertos', fmt(numeros.cobertos), 'dos produtos apontados'],
              ['Cabeçalho diferente', `${fmt(numeros.diferente)} ${numeros.diferente === 1 ? 'mapa' : 'mapas'}`, 'citam outra propriedade no cabeçalho'],
            ].map(([t, v, d]) => (
              <div key={t} className="bg-white border border-omni-line rounded-2xl px-4 py-3.5">
                <p className="text-[12.5px] text-omni-muted">{t}</p>
                <p className="text-2xl font-bold text-omni-ink tracking-tight mt-0.5">{v}</p>
                <p className="text-[11.5px] text-omni-muted">{d}</p>
              </div>
            ))}
          </div>
          <div className="bg-white border border-omni-line rounded-2xl px-1.5 py-1">
            <table className="w-full border-collapse text-omni-ink">
              <thead><tr className="text-[12px] text-omni-muted"><th className="text-left font-medium px-3.5 py-2 w-[240px]">Produto</th><th className="text-left font-medium px-3.5 py-2">Propriedades do GA4</th></tr></thead>
              <tbody>
                {produtos.map((p) => {
                  const e = entrada(p.nome);
                  const efetivo = propriedadesDoProduto(apont, p.nome, '');
                  const aberto = abertos.has(p.nome);
                  const ids = new Set(efetivo.lista.map((x) => x.id));
                  const dif = efetivo.lista.length ? p.mapas.filter((a) => { const pid = pidDoMapa.get(String(a.id)); return pid && !ids.has(pid); }).length : 0;
                  return (
                    <React.Fragment key={p.nome}>
                      <tr className="border-t border-omni-line-subtle align-top">
                        <td className="px-3.5 py-3">
                          <button type="button" onClick={() => setAbertos((s) => { const n = new Set(s); if (n.has(p.nome)) n.delete(p.nome); else n.add(p.nome); return n; })}
                            className="inline-flex items-center gap-2 text-[13.5px] font-semibold text-left cursor-pointer hover:text-omni-bordo">
                            <ChevronRight className={`w-4 h-4 text-[#9AA1AD] transition-transform ${aberto ? 'rotate-90' : ''}`} />{p.nome}
                          </button>
                          <p className="text-[11.5px] text-omni-muted ml-6">{fmt(p.mapas.length)} {p.mapas.length === 1 ? 'mapa' : 'mapas'}</p>
                          {dif > 0 && <p className="text-[11.5px] text-[#B45309] ml-6">{fmt(dif)} {dif === 1 ? 'mapa cita' : 'mapas citam'} outra propriedade no cabeçalho</p>}
                        </td>
                        <td className="px-3.5 py-2.5">
                          {e.propriedades.map((x, i) => <Chip key={`${x.id}|${x.ambiente}`} p={x} nome={nomeDe(x.id)} onTirar={() => mudarProduto(p.nome, e.propriedades.filter((_, j) => j !== i))} />)}
                          {!e.propriedades.length && efetivo.origem === 'padrao' && <span className="text-[12.5px] text-omni-muted mr-2">Padrão do time: {efetivo.lista.map((x) => `${nomeDe(x.id)} (${ROTULO_AMBIENTE[x.ambiente]})`).join(', ')}.</span>}
                          {!e.propriedades.length && efetivo.origem !== 'padrao' && <span className="text-[12.5px] text-omni-muted mr-2">Sem apontamento: vale o cabeçalho de cada mapa.</span>}
                          <Adicionar rotulo="+ Adicionar" todas={props} sugeridas={sugeridas(p)} ja={e.propriedades} onEscolher={(x) => mudarProduto(p.nome, [...e.propriedades, x])} />
                        </td>
                      </tr>
                      {aberto && [...p.subs.entries()].sort((a, b) => b[1] - a[1]).map(([sub, n]) => {
                        const ls = e.subprodutos[sub] || [];
                        return (
                          <tr key={sub} className="bg-[#FAFAFB]">
                            <td className="pl-12 pr-3.5 py-2 text-[13px]">{sub} <span className="text-[11.5px] text-omni-muted">· {fmt(n)} {n === 1 ? 'mapa' : 'mapas'}</span></td>
                            <td className="px-3.5 py-1.5">
                              {ls.map((x, i) => <Chip key={`${x.id}|${x.ambiente}`} p={x} nome={nomeDe(x.id)} onTirar={() => mudarSub(p.nome, sub, ls.filter((_, j) => j !== i))} />)}
                              {!ls.length && <span className="text-[12.5px] text-omni-muted mr-2">igual ao produto</span>}
                              <Adicionar rotulo={ls.length ? '+ Adicionar' : 'Apontar outra'} todas={props} sugeridas={sugeridas({ mapas: p.mapas.filter((a) => nomeSub(a) === sub) })} ja={ls} onEscolher={(x) => mudarSub(p.nome, sub, [...ls, x])} />
                            </td>
                          </tr>
                        );
                      })}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="text-[11.5px] text-omni-muted mt-3">
            Vale primeiro o apontamento do subproduto, depois o do produto; sem apontamento, o cabeçalho do mapa. A conferência olha em todas as propriedades apontadas e no cabeçalho, e mostra onde achou ("No ar · produção").
            {salvando ? ' Salvando…' : apont.atualizadoEm ? ` Última mudança em ${new Date(apont.atualizadoEm).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}${apont.atualizadoPor ? ` por ${apont.atualizadoPor}` : ''}.` : ''}
          </p>
        </>
      )}
    </div>
  );
};
