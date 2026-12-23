/**
 * PR 82: Configurações › Uso (só admin). Quem usou o OMNI, quando e o que abriu.
 * Lista de pessoas à esquerda; clicando numa pessoa, a linha do tempo das sessões ao lado.
 * Antes desta PR só o login era gravado: essas visitas aparecem só com "Entrou".
 */
import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Loader2 } from 'lucide-react';
import { PageHeader } from './PageHeader';
import { Aviso } from './ui/Avisos';
import { fetchUso, type PessoaDeUso, type ResumoDeUso, type SessaoDeUso } from '../services/uso';

const fmt = (n: number) => n.toLocaleString('pt-BR');
const hora = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

/** "hoje, 09:10" · "ontem, 17:20" · "há 6 dias" · "19/12, 10:30" */
export function quandoFoi(iso: string | null, agora = Date.now()): string {
  if (!iso) return '—';
  const d = new Date(iso);
  const hoje = new Date(agora); hoje.setHours(0, 0, 0, 0);
  const dia = new Date(d); dia.setHours(0, 0, 0, 0);
  const dias = Math.round((hoje.getTime() - dia.getTime()) / 86400000);
  if (dias === 0) return `hoje, ${hora(iso)}`;
  if (dias === 1) return `ontem, ${hora(iso)}`;
  if (dias < 7) return `há ${dias} dias`;
  return `${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}, ${hora(iso)}`;
}

const nomeDe = (p: PessoaDeUso) => p.nome || (p.email.includes('@') ? p.email.split('@')[0] : p.email) || 'Sem e-mail';
const iniciais = (n: string) => n.split(/[\s.]+/).filter(Boolean).slice(0, 2).map((x) => x[0]?.toUpperCase()).join('') || '?';
const PAPEL: Record<string, string> = { admin: 'Admin', editor: 'Editor', leitor: 'Leitor' };

const ROTULO_EVENTO: Record<string, string> = { entrou: 'Entrou', tela: '', mapa: 'Abriu o mapa', busca: 'Buscou', exportar: 'Exportou' };
const tituloEvento = (e: SessaoDeUso['eventos'][number]) => (e.tipo === 'tela' ? e.alvo : ROTULO_EVENTO[e.tipo] || e.alvo);
const detalheEvento = (e: SessaoDeUso['eventos'][number]) => (e.tipo === 'tela' ? e.detalhe : e.tipo === 'entrou' ? '' : [e.alvo, e.detalhe].filter(Boolean).join(' · '));

const Numero: React.FC<{ titulo: string; valor: React.ReactNode; detalhe: string }> = ({ titulo, valor, detalhe }) => (
  <div className="bg-white border border-omni-line rounded-2xl px-4 py-3.5">
    <p className="text-[12.5px] text-omni-muted">{titulo}</p>
    <p className="text-2xl font-bold text-omni-ink tracking-tight mt-0.5 truncate">{valor}</p>
    <p className="text-[11.5px] text-omni-muted truncate">{detalhe}</p>
  </div>
);

const Sessao: React.FC<{ s: SessaoDeUso; aberta: boolean; onAlternar: () => void }> = ({ s, aberta, onAlternar }) => (
  <div className="border-t border-omni-line-subtle first:border-t-0">
    <button type="button" onClick={onAlternar} className="w-full flex items-center gap-2 py-2 text-left text-[12.5px]">
      {aberta ? <ChevronDown className="w-3.5 h-3.5 text-omni-muted" /> : <ChevronRight className="w-3.5 h-3.5 text-omni-muted" />}
      <span className="flex-1 text-omni-ink">{quandoFoi(s.inicio)}</span>
      <span className="text-omni-muted">{s.minutos ? `${s.minutos} min · ` : ''}{s.eventos.filter((e) => e.tipo !== 'entrou').length} {s.eventos.filter((e) => e.tipo !== 'entrou').length === 1 ? 'ação' : 'ações'}</span>
    </button>
    {aberta && (
      <ol className="pb-2">
        {s.eventos.map((e, i) => (
          <li key={i} className="flex gap-3 py-1.5">
            <span className="w-11 shrink-0 text-[12px] text-omni-muted tabular-nums">{hora(e.em)}</span>
            <span className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${e.tipo === 'entrou' ? 'bg-[#1F8A55]' : 'bg-[#C9CDD4]'}`} />
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-omni-ink">{tituloEvento(e)}</p>
              {detalheEvento(e) && <p className="text-[12px] text-omni-muted break-words">{detalheEvento(e)}</p>}
            </div>
          </li>
        ))}
      </ol>
    )}
  </div>
);

export const UsoView: React.FC = () => {
  const [dados, setDados] = useState<ResumoDeUso | null>(null);
  const [erro, setErro] = useState('');
  const [sel, setSel] = useState<string | null>(null);
  const [aberta, setAberta] = useState(0);

  useEffect(() => {
    let vivo = true;
    fetchUso().then((d) => { if (vivo) setDados(d); }).catch((e) => { if (vivo) setErro(e?.message || 'Erro ao ler o uso.'); });
    return () => { vivo = false; };
  }, []);

  const pessoa = useMemo(() => dados?.pessoas.find((p) => p.email === sel) || null, [dados, sel]);
  const t = dados?.totais;

  return (
    <div className="w-full max-w-[1200px] mx-auto px-4 sm:px-8 pb-16">
      <PageHeader title="Uso" caminho={['Configurações', 'Administração']} subtitle="Quem usou o OMNI e o que abriu. Só admin vê esta tela." />
      {erro && <Aviso tipo="erro" titulo="Não deu para ler o uso" className="mb-4">{erro}</Aviso>}
      {!dados && !erro && <p className="flex items-center gap-2 text-sm text-omni-muted py-10 justify-center"><Loader2 className="w-4 h-4 animate-spin" />Lendo o uso…</p>}
      {dados && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 mb-3">
            <Numero titulo="Pessoas" valor={fmt(t!.pessoas30)} detalhe="usaram nos últimos 30 dias" />
            <Numero titulo="Sessões" valor={fmt(t!.sessoes30)} detalhe="nos últimos 30 dias" />
            <Numero titulo="Hoje" valor={fmt(t!.hoje)} detalhe={t!.hoje === 1 ? 'pessoa entrou' : 'pessoas entraram'} />
            <Numero titulo="Tela mais vista" valor={t!.telaMaisVista || '—'} detalhe={t!.segundaTela ? `depois: ${t!.segundaTela}` : 'ainda sem telas registradas'} />
          </div>
          {!dados.pessoas.length ? (
            <div className="bg-white border border-dashed border-omni-line rounded-2xl p-8 text-center text-sm text-omni-muted">
              Ninguém usou o OMNI pela rede ainda. O uso aparece aqui assim que alguém entrar.
            </div>
          ) : (
            <div className={`grid gap-3 items-start ${pessoa ? 'lg:grid-cols-[1.35fr_1fr]' : ''}`}>
              <div className="bg-white border border-omni-line rounded-2xl px-1.5 py-1 overflow-x-auto">
                <table className="w-full text-[13px] text-omni-ink border-collapse">
                  <thead>
                    <tr className="text-[12px] text-omni-muted">
                      <th className="text-left font-medium px-3.5 py-2">Pessoa</th>
                      <th className="text-left font-medium px-3.5 py-2">Última visita</th>
                      <th className="text-right font-medium px-3.5 py-2">Sessões em 30 dias</th>
                      <th className="text-left font-medium px-3.5 py-2">Mais visto</th>
                      <th className="w-8" />
                    </tr>
                  </thead>
                  <tbody>
                    {dados.pessoas.map((p) => {
                      const ativo = p.email === sel;
                      return (
                        <tr key={p.email || 'sem'} onClick={() => { setSel(ativo ? null : p.email); setAberta(0); }}
                          className={`border-t border-omni-line-subtle cursor-pointer ${ativo ? 'bg-[#FFF5F6]' : 'hover:bg-omni-mist/60'}`}>
                          <td className="px-3.5 py-2.5">
                            <span className="inline-flex items-center gap-2.5">
                              <span className={`w-7 h-7 rounded-full grid place-items-center text-[11px] font-semibold text-white ${p.papel === 'admin' ? 'bg-omni-bordo' : 'bg-[#4A505C]'}`}>{iniciais(nomeDe(p))}</span>
                              <span><b className="font-semibold">{nomeDe(p)}</b><br /><span className="text-[12px] text-omni-muted">{PAPEL[p.papel] || p.email}</span></span>
                            </span>
                          </td>
                          <td className="px-3.5 py-2.5 whitespace-nowrap">{quandoFoi(p.ultima)}</td>
                          <td className="px-3.5 py-2.5 text-right tabular-nums">{p.sessoes30}</td>
                          <td className="px-3.5 py-2.5 text-omni-muted">{p.maisVisto.join(' · ') || 'só login'}</td>
                          <td className="px-2 text-omni-muted">{ativo ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {pessoa && (
                <div className="bg-white border border-omni-line rounded-2xl px-5 py-4 lg:sticky lg:top-20">
                  <p className="text-[15px] font-semibold text-omni-ink">{nomeDe(pessoa)}</p>
                  <p className="text-[12px] text-omni-muted">{pessoa.email} · {pessoa.sessoes30} {pessoa.sessoes30 === 1 ? 'sessão' : 'sessões'} em 30 dias</p>
                  <p className="text-[12px] font-semibold text-omni-muted mt-4 mb-1">Sessões (mais recente primeiro)</p>
                  {pessoa.sessoes.map((s, i) => <Sessao key={s.inicio} s={s} aberta={aberta === i} onAlternar={() => setAberta(aberta === i ? -1 : i)} />)}
                </div>
              )}
            </div>
          )}
          <p className="text-[11.5px] text-omni-muted mt-3.5">Guarda as telas abertas, os mapas, as buscas e as exportações por 90 dias. Antes de 22/12/2026, só o login era gravado.</p>
        </>
      )}
    </div>
  );
};
