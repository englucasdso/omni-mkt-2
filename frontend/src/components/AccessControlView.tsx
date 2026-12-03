import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Trash2, ShieldAlert, ShieldCheck, Mail, Send, Check, Loader2 } from 'lucide-react';
import { PageHeader } from './PageHeader';

interface AccessData {
  emails: { email: string; nome: string; incluido_em: string }[];
  registro: { email: string; evento: string; em: string }[];
  envio: Sending;
  dominios: string[];
  sessaoHoras: number;
}

type Mode = 'outlook' | 'smtp' | 'terminal';
interface Sending { modo: Mode; smtp: { host: string; porta: number; remetente: string } }

const MODES: { id: Mode; title: string; text: string }[] = [
  { id: 'outlook', title: 'Outlook desta máquina', text: 'Usa o Outlook aberto aqui. O e-mail sai com o seu endereço. Deixe o Outlook aberto.' },
  { id: 'smtp', title: 'Servidor de e-mail do banco (relay)', text: 'Depois da Liberação de Relay no Portal ASTI para o IP desta máquina.' },
  { id: 'terminal', title: 'Só teste', text: 'Ninguém recebe e-mail: o código aparece no terminal do servidor.' },
];

const SendingCard: React.FC<{ value: Sending; onSaved: () => void }> = ({ value, onSaved }) => {
  const [form, setForm] = useState<Sending>(value);
  const [para, setPara] = useState('');
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'testing' | 'tested'>('idle');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => setForm(value), [value]);
  const changed = JSON.stringify(form) !== JSON.stringify(value);
  const field = 'h-9 px-3 rounded-lg border border-omni-line bg-white text-sm text-omni-ink focus:outline-none focus:ring-2 focus:ring-omni-rubi/20 focus:border-omni-rubi';

  const save = async () => {
    setState('saving'); setMsg(null);
    try {
      await call('/envio', { method: 'PUT', body: JSON.stringify(form) });
      setState('saved'); setMsg({ ok: true, text: 'Forma de envio salva.' });
      onSaved();
      setTimeout(() => setState('idle'), 1500);
    } catch (e: any) { setState('idle'); setMsg({ ok: false, text: e.message }); }
  };
  const test = async () => {
    setState('testing'); setMsg(null);
    try {
      await call('/envio/teste', { method: 'POST', body: JSON.stringify({ ...form, para }) });
      setState('tested');
      setMsg({ ok: true, text: form.modo === 'terminal' ? 'Teste feito: o código 123456 apareceu no terminal do servidor.' : `E-mail de teste enviado para ${para}. Confira a caixa de entrada.` });
      setTimeout(() => setState('idle'), 1500);
    } catch (e: any) { setState('idle'); setMsg({ ok: false, text: e.message }); }
  };

  return (
    <section className="bg-white border border-omni-line rounded-2xl p-5 mb-5">
      <h2 className="text-sm font-semibold text-omni-ink inline-flex items-center gap-2"><Mail className="w-4 h-4" />Como o código é enviado</h2>
      <div className="grid gap-2 sm:grid-cols-3 mt-3" role="radiogroup" aria-label="Forma de envio do código">
        {MODES.map((m) => {
          const on = form.modo === m.id;
          return (
            <button key={m.id} type="button" role="radio" aria-checked={on} onClick={() => setForm({ ...form, modo: m.id })}
              className={`text-left rounded-xl border p-3 transition-colors ${on ? 'border-omni-rubi bg-[#FFF5F7] ring-1 ring-omni-rubi' : 'border-omni-line hover:bg-omni-mist'}`}>
              <span className="flex items-center gap-2 text-sm font-semibold text-omni-ink">
                <span className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${on ? 'border-omni-rubi' : 'border-[#C3C8D1]'}`}>
                  {on && <span className="w-2 h-2 rounded-full bg-omni-rubi" />}
                </span>
                {m.title}
              </span>
              <span className="block text-xs text-omni-muted mt-1 leading-snug">{m.text}</span>
            </button>
          );
        })}
      </div>
      {form.modo === 'smtp' && (
        <div className="grid gap-3 sm:grid-cols-[2fr_100px_2fr] mt-3">
          <div><label htmlFor="smtp-host" className="block text-xs font-semibold text-omni-ink-secondary mb-1">Servidor</label>
            <input id="smtp-host" className={`${field} w-full`} value={form.smtp.host} onChange={(e) => setForm({ ...form, smtp: { ...form.smtp, host: e.target.value } })} /></div>
          <div><label htmlFor="smtp-porta" className="block text-xs font-semibold text-omni-ink-secondary mb-1">Porta</label>
            <input id="smtp-porta" type="number" className={`${field} w-full`} value={form.smtp.porta} onChange={(e) => setForm({ ...form, smtp: { ...form.smtp, porta: Number(e.target.value) } })} /></div>
          <div><label htmlFor="smtp-from" className="block text-xs font-semibold text-omni-ink-secondary mb-1">Remetente</label>
            <input id="smtp-from" type="email" className={`${field} w-full`} placeholder="omni@bradesco.com.br" value={form.smtp.remetente} onChange={(e) => setForm({ ...form, smtp: { ...form.smtp, remetente: e.target.value } })} /></div>
        </div>
      )}
      <div className="flex flex-wrap items-end gap-2 mt-4">
        <button type="button" onClick={save} disabled={!changed || state === 'saving'}
          className={`h-9 px-4 rounded-lg text-sm font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 ${state === 'saved' ? 'bg-[#1F8A55] text-white' : 'bg-omni-rubi text-white hover:bg-omni-bordo'}`}>
          {state === 'saving' ? <Loader2 className="w-4 h-4 animate-spin" /> : state === 'saved' ? <Check className="w-4 h-4" /> : null}
          {state === 'saving' ? 'Salvando…' : state === 'saved' ? 'Salvo' : 'Salvar'}
        </button>
        <div className="flex-1" />
        <div>
          <label htmlFor="teste-para" className="block text-xs font-semibold text-omni-ink-secondary mb-1">Testar envio para</label>
          <input id="teste-para" type="email" className={`${field} w-64`} placeholder="seu e-mail" value={para} onChange={(e) => setPara(e.target.value)} />
        </div>
        <button type="button" onClick={test} disabled={state === 'testing' || (form.modo !== 'terminal' && !para)}
          className="h-9 px-4 rounded-lg text-sm font-semibold border border-omni-line text-omni-ink hover:bg-omni-mist inline-flex items-center gap-1.5 disabled:opacity-50">
          {state === 'testing' ? <Loader2 className="w-4 h-4 animate-spin" /> : state === 'tested' ? <Check className="w-4 h-4 text-[#1F8A55]" /> : <Send className="w-4 h-4" />}
          {state === 'testing' ? 'Enviando…' : 'Enviar teste'}
        </button>
      </div>
      {msg && <p role="status" className={`mt-3 text-sm rounded-lg px-3 py-2 ${msg.ok ? 'bg-[#E3F3EA] text-[#14623D]' : 'bg-[#FDE7EA] text-[#A3122E]'}`}>{msg.text}</p>}
    </section>
  );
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
            </div>
          </div>

          <SendingCard value={data.envio} onSaved={load} />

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
