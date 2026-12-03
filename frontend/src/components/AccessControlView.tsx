import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Trash2, ShieldAlert, ShieldCheck, Mail } from 'lucide-react';
import { PageHeader } from './PageHeader';

interface AccessData {
  emails: { email: string; nome: string; incluido_em: string }[];
  registro: { email: string; evento: string; em: string }[];
  modoEnvio: 'terminal' | 'outlook' | 'smtp';
  dominios: string[];
  sessaoHoras: number;
}

const MODE_LABEL: Record<string, string> = {
  terminal: 'Terminal (teste): o código aparece no terminal do servidor',
  outlook: 'Outlook da máquina do servidor',
  smtp: 'Servidor de e-mail do banco (relay SMTP)',
};

async function call(path: string, init?: RequestInit) {
  const res = await fetch(`/api/acessos${path}`, { ...init, headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || 'Não foi possível falar com o servidor.');
  return data;
}

const fmt = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export const AccessControlView: React.FC = () => {
  const [data, setData] = useState<AccessData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [nome, setNome] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<string | null>(null);

  const load = useCallback(() => {
    call('').then((d) => { setData(d); setError(null); }).catch((e) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try { await call('', { method: 'POST', body: JSON.stringify({ email, nome }) }); setEmail(''); setNome(''); load(); }
    catch (err: any) { setError(err.message); }
    finally { setBusy(false); }
  };

  const remove = async (addr: string) => {
    setBusy(true); setError(null);
    try { await call(`/${encodeURIComponent(addr)}`, { method: 'DELETE' }); setConfirm(null); load(); }
    catch (err: any) { setError(err.message); }
    finally { setBusy(false); }
  };

  const active = Boolean(data && data.emails.length > 0);
  const input = 'h-10 px-3 rounded-lg border border-omni-line bg-white text-sm text-omni-ink focus:outline-none focus:ring-2 focus:ring-omni-rubi/20 focus:border-omni-rubi';

  return (
    <div className="w-full max-w-[1100px] mx-auto px-4 sm:px-8 pb-16">
      <PageHeader title="Acessos" subtitle="Quem pode usar o OMNI pela rede. Cada pessoa entra com um código enviado no e-mail." />

      {error && <p role="alert" className="mb-4 text-sm text-[#A3122E] bg-[#FDE7EA] rounded-lg px-4 py-3">{error}</p>}

      {data && (
        <>
          <div className={`mb-5 rounded-2xl border px-5 py-4 flex gap-3 items-start ${active ? 'bg-[#E3F3EA] border-[#BFE3CF]' : 'bg-[#FFF0D6] border-[#F5D9A6]'}`}>
            {active ? <ShieldCheck className="w-5 h-5 text-[#14623D] shrink-0 mt-0.5" /> : <ShieldAlert className="w-5 h-5 text-[#8A4B00] shrink-0 mt-0.5" />}
            <div className="text-sm">
              <p className="font-semibold text-omni-ink">{active ? 'Login ativo' : 'Login desligado: qualquer pessoa da rede abre o OMNI'}</p>
              <p className="text-omni-ink-secondary mt-0.5">
                {active
                  ? `Só os e-mails abaixo entram pela rede. A sessão dura ${data.sessaoHoras} horas. Nesta máquina você entra direto.`
                  : 'Ao liberar o primeiro e-mail, o login passa a ser exigido para quem acessa pela rede. Libere o seu primeiro.'}
              </p>
              <p className="text-omni-muted mt-1.5 inline-flex items-center gap-1.5"><Mail className="w-3.5 h-3.5" />Envio do código: {MODE_LABEL[data.modoEnvio]}</p>
            </div>
          </div>

          <form onSubmit={add} className="bg-white border border-omni-line rounded-2xl p-4 flex flex-wrap gap-3 items-end mb-5">
            <div className="flex-[2_1_260px]">
              <label htmlFor="acc-email" className="block text-xs font-semibold text-omni-ink-secondary mb-1">E-mail</label>
              <input id="acc-email" type="email" required className={`${input} w-full`} value={email} onChange={(e) => setEmail(e.target.value)}
                placeholder={`nome@${data.dominios[0] || 'bradesco.com.br'}`} />
            </div>
            <div className="flex-[1_1_180px]">
              <label htmlFor="acc-nome" className="block text-xs font-semibold text-omni-ink-secondary mb-1">Nome (opcional)</label>
              <input id="acc-nome" className={`${input} w-full`} value={nome} onChange={(e) => setNome(e.target.value)} maxLength={80} />
            </div>
            <button type="submit" disabled={busy} className="h-10 px-4 rounded-lg text-sm font-semibold bg-omni-rubi text-white hover:bg-omni-bordo inline-flex items-center gap-1.5 disabled:opacity-60">
              <Plus className="w-4 h-4" />Liberar acesso
            </button>
          </form>

          <div className="grid gap-5 lg:grid-cols-[3fr_2fr]">
            <section className="bg-white border border-omni-line rounded-2xl overflow-hidden">
              <h2 className="px-5 py-3 text-sm font-semibold border-b border-omni-line-subtle">E-mails liberados ({data.emails.length})</h2>
              {data.emails.length === 0 ? (
                <p className="px-5 py-6 text-sm text-omni-muted">Nenhum e-mail liberado ainda.</p>
              ) : (
                <ul>
                  {data.emails.map((x) => (
                    <li key={x.email} className="px-5 py-3 border-t border-omni-line-subtle first:border-t-0 flex items-center gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold text-omni-ink truncate">{x.nome || x.email}</div>
                        {x.nome && <div className="text-xs text-omni-muted truncate">{x.email}</div>}
                      </div>
                      {confirm === x.email ? (
                        <span className="flex items-center gap-1.5 text-xs">
                          <button type="button" onClick={() => remove(x.email)} disabled={busy} className="h-7 px-2.5 rounded-md bg-[#C21D33] text-white font-semibold">Remover</button>
                          <button type="button" onClick={() => setConfirm(null)} className="h-7 px-2 rounded-md text-omni-ink-secondary">Cancelar</button>
                        </span>
                      ) : (
                        <button type="button" onClick={() => setConfirm(x.email)} aria-label={`Remover ${x.email}`}
                          className="w-8 h-8 rounded-lg flex items-center justify-center text-omni-muted hover:bg-omni-mist hover:text-[#C21D33]">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="bg-white border border-omni-line rounded-2xl overflow-hidden">
              <h2 className="px-5 py-3 text-sm font-semibold border-b border-omni-line-subtle">Últimas entradas</h2>
              {data.registro.length === 0 ? (
                <p className="px-5 py-6 text-sm text-omni-muted">Ninguém entrou ainda.</p>
              ) : (
                <ul className="max-h-[420px] overflow-y-auto">
                  {data.registro.map((r, i) => (
                    <li key={i} className="px-5 py-2.5 border-t border-omni-line-subtle first:border-t-0 text-sm flex items-center gap-2">
                      <span className={`w-2 h-2 rounded-full shrink-0 ${r.evento === 'entrou' ? 'bg-[#1F8A55]' : 'bg-[#E5484D]'}`} />
                      <span className="truncate flex-1 text-omni-ink">{r.email}</span>
                      <span className="text-xs text-omni-muted whitespace-nowrap">{r.evento === 'entrou' ? 'entrou' : 'sem acesso'} · {fmt(r.em)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
};
