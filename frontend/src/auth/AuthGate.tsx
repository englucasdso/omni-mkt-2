import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Loader2, Mail, KeyRound, ArrowLeft, Check } from 'lucide-react';

/**
 * Login por código no e-mail. Enquanto a lista de acessos estiver vazia, ou na
 * máquina do servidor, o OMNI abre direto, como antes.
 */
export interface AuthInfo {
  autenticado: boolean;
  local: boolean;
  loginObrigatorio: boolean;
  email: string | null;
  /** Nome cadastrado em Acessos (para a saudação) */
  nome?: string;
  /** leitor (padrão), editor (trilhas e documentos) ou admin (tudo); na máquina do servidor, admin */
  papel?: 'leitor' | 'editor' | 'admin';
  dominios: string[];
}

const NIVEL = { leitor: 0, editor: 1, admin: 2 } as const;
let papelGuardado: AuthInfo['papel'] = 'leitor';
let localGuardado = false;
/** Está na máquina do servidor (a conexão com o Google só se faz ali). */
export const noServidor = () => localGuardado;
/** Papel de quem está usando (para telas que decidem o que mostrar). */
export const papelAtual = () => papelGuardado || 'leitor';
export const podeComo = (papel: 'editor' | 'admin') => NIVEL[papelAtual()] >= NIVEL[papel];

const AuthContext = createContext<{ info: AuthInfo | null; logout: () => void }>({ info: null, logout: () => {} });
export const useAuth = () => useContext(AuthContext);

const CHAVE_NOME = 'omni:nome';
/** Primeiro nome para a saudação: o cadastrado em Acessos, o do e-mail ou o que a pessoa informou neste navegador. */
export function primeiroNome(info: AuthInfo | null): string {
  const cap = (t: string) => t ? t.charAt(0).toUpperCase() + t.slice(1).toLowerCase() : '';
  const cadastrado = (info?.nome || '').trim().split(/\s+/)[0];
  if (cadastrado) return cap(cadastrado);
  const doEmail = (info?.email || '').split('@')[0].split(/[._-]/)[0];
  if (doEmail && /^[a-zà-ú]{2,}$/i.test(doEmail)) return cap(doEmail);
  try { return (localStorage.getItem(CHAVE_NOME) || '').trim(); } catch { return ''; }
}
export function guardarNome(nome: string) {
  try { localStorage.setItem(CHAVE_NOME, nome.replace(/\s+/g, ' ').trim().slice(0, 30)); } catch { /* sem armazenamento */ }
}

/** Disparado pela camada de API quando o servidor responde 401 (sessão vencida ou acesso retirado). */
export const LOGIN_REQUIRED_EVENT = 'omni:login-required';

async function post(path: string, body: unknown) {
  const res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || 'Não foi possível falar com o servidor do OMNI.');
  return data;
}

const LoginScreen: React.FC<{ dominios: string[]; onDone: () => void }> = ({ dominios, onDone }) => {
  const [step, setStep] = useState<'email' | 'codigo' | 'ok'>('email');
  const [email, setEmail] = useState(() => { try { return localStorage.getItem('omni_login_email') || ''; } catch { return ''; } });
  const [codigo, setCodigo] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const codeRef = useRef<HTMLInputElement>(null);

  useEffect(() => { if (step === 'codigo') codeRef.current?.focus(); }, [step]);

  const askCode = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setBusy(true); setError(null); setNotice(null);
    try {
      await post('/api/auth/codigo', { email });
      try { localStorage.setItem('omni_login_email', email.trim().toLowerCase()); } catch { /* segue */ }
      setStep('codigo');
      setCodigo('');
      setNotice(`Enviamos um código de 6 dígitos para ${email.trim().toLowerCase()}. Ele vale por 10 minutos.`);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const enter = async (e?: React.FormEvent, value = codigo) => {
    e?.preventDefault();
    if (busy || value.length !== 6) return;
    setBusy(true); setError(null);
    try {
      await post('/api/auth/entrar', { email, codigo: value });
      // Confirmação visível antes de abrir o OMNI
      setStep('ok');
      setTimeout(onDone, 1100);
    } catch (err: any) {
      setError(err.message);
      setCodigo('');
      setBusy(false);
      codeRef.current?.focus();
    }
  };

  // Ao completar os 6 dígitos, confere sozinho
  const onCodeChange = (v: string) => {
    const digits = v.replace(/\D/g, '').slice(0, 6);
    setCodigo(digits);
    if (error) setError(null);
    if (digits.length === 6) enter(undefined, digits);
  };

  const input = 'w-full h-11 px-3.5 rounded-[10px] border border-black/[0.06] bg-white text-omni-ink transition-shadow focus:outline-none focus:border-transparent focus:shadow-[0_0_0_3px_rgba(204,9,47,0.12),0_0_0_1px_rgba(204,9,47,0.4)]';

  return (
    <div className="min-h-screen flex bg-white">
      {/* Painel da marca: fica de lado, o formulário em fundo claro (some em telas estreitas) */}
      <aside className="hidden md:flex relative overflow-hidden w-[38%] max-w-[520px] min-w-[380px] flex-col justify-between p-14 text-white"
        style={{ background: 'linear-gradient(165deg, #9E0723 0%, #CC092F 100%)' }}>
        <span aria-hidden="true" className="absolute rounded-full border border-white/15" style={{ width: 520, height: 520, right: -260, top: -160 }} />
        <span aria-hidden="true" className="absolute rounded-full border border-white/15" style={{ width: 340, height: 340, right: -170, top: -70 }} />
        <div className="relative flex items-center gap-3 text-xl font-heading font-bold tracking-wide">
          <img src="/omni-logo-branco.png" alt="" className="w-8 h-8 object-contain" />OMNI
        </div>
        <div className="relative">
          <h2 className="text-[38px] leading-[1.15] font-heading font-semibold max-w-[360px]">Governança de mensuração em um só lugar</h2>
          <p className="mt-4 text-[15px] leading-relaxed text-[#FFD9E0] max-w-[340px]">Mapas, padrões e documentos de tagueamento do Bradesco, organizados e atualizados.</p>
        </div>
        <p className="relative text-xs text-[#FFC2CD]">MarTech Bradesco</p>
      </aside>

      <main className="flex-1 flex items-center justify-center p-6 bg-[#FBFBFC]">
        <div className="w-full max-w-[360px]">
        {/* Marca só aparece aqui quando o painel lateral some */}
        <div className="md:hidden flex items-center gap-3 mb-8">
          <div className="w-10 h-10 rounded-xl flex items-center justify-center bg-omni-rubi">
            <img src="/omni-logo-branco.png" alt="" className="w-6 h-6 object-contain" />
          </div>
          <div>
            <p className="text-lg font-heading font-bold text-omni-ink leading-tight">OMNI</p>
            <p className="text-xs text-omni-muted">Governança de mensuração</p>
          </div>
        </div>
        {step !== 'ok' && (
          <div className="mb-7">
            <h1 className="text-2xl font-heading font-bold text-omni-ink">Entrar</h1>
            <p className="mt-1.5 text-sm text-omni-muted">{step === 'email' ? 'Use seu e-mail corporativo.' : (notice || 'Digite o código que chegou no seu e-mail.')}</p>
          </div>
        )}

        {step === 'ok' ? (
          <div className="py-6 flex flex-col items-center text-center" role="status" aria-live="polite">
            <div className="omni-auth-ok w-16 h-16 rounded-full bg-[#1F8A55] flex items-center justify-center shadow-lg">
              <Check className="w-8 h-8 text-white" strokeWidth={3} aria-hidden="true" />
            </div>
            <p className="mt-4 text-base font-semibold text-omni-ink">Acesso autorizado</p>
            <p className="mt-1 text-sm text-omni-muted inline-flex items-center gap-1.5">
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />Abrindo o OMNI…
            </p>
          </div>
        ) : step === 'email' ? (
          <form onSubmit={askCode} className="space-y-4">
            <div>
              <label htmlFor="login-email" className="block text-sm font-semibold text-omni-ink mb-1.5">E-mail corporativo</label>
              <input id="login-email" type="email" autoComplete="email" required autoFocus className={input}
                value={email} onChange={(e) => setEmail(e.target.value)}
                placeholder={`nome@${dominios[0] || 'bradesco.com.br'}`} />
              <p className="text-xs text-omni-muted mt-1.5">Você recebe um código no e-mail para entrar.</p>
            </div>
            {error && <p role="alert" className="text-sm text-[#A3122E] bg-[#FDE7EA] rounded-lg px-3 py-2">{error}</p>}
            <button type="submit" disabled={busy}
              className="omni-btn-primario w-full h-11 rounded-full text-white font-semibold inline-flex items-center justify-center gap-2 transition-[filter,transform] duration-150 hover:brightness-110 active:scale-[0.99] disabled:opacity-60">
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />}
              {busy ? 'Enviando código…' : 'Receber código'}
            </button>
          </form>
        ) : (
          <form onSubmit={enter} className="space-y-4">
            <div>
              <label htmlFor="login-codigo" className="block text-sm font-semibold text-omni-ink mb-1.5">Código</label>
              <input id="login-codigo" ref={codeRef} inputMode="numeric" autoComplete="one-time-code" maxLength={6} required
                disabled={busy}
                aria-invalid={Boolean(error)}
                className={`${input} text-center text-2xl tracking-[0.5em] font-semibold disabled:bg-omni-mist ${error ? 'border-[#C21D33] omni-auth-shake' : ''}`}
                value={codigo} onChange={(e) => onCodeChange(e.target.value)} />
            </div>
            {error && <p role="alert" className="text-sm text-[#A3122E] bg-[#FDE7EA] rounded-lg px-3 py-2">{error}</p>}
            <button type="submit" disabled={busy || codigo.length !== 6}
              className="omni-btn-primario w-full h-11 rounded-full text-white font-semibold inline-flex items-center justify-center gap-2 transition-[filter,transform] duration-150 hover:brightness-110 active:scale-[0.99] disabled:opacity-60">
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
              {busy ? 'Conferindo…' : 'Entrar'}
            </button>
            <div className="flex items-center justify-between text-sm">
              <button type="button" onClick={() => { setStep('email'); setError(null); }} className="inline-flex items-center gap-1 text-omni-ink-secondary hover:text-omni-ink">
                <ArrowLeft className="w-3.5 h-3.5" />Trocar e-mail
              </button>
              <button type="button" onClick={() => askCode()} disabled={busy} className="inline-flex items-center h-7 px-2.5 rounded-full bg-[rgba(142,11,38,0.07)] text-[#8E0B26] font-medium hover:bg-[rgba(142,11,38,0.12)] disabled:opacity-60">
                Enviar outro código
              </button>
            </div>
          </form>
        )}
        </div>
      </main>
    </div>
  );
};

export const AuthGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [info, setInfo] = useState<AuthInfo | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    fetch('/api/auth/me')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error())))
      .then((d: AuthInfo) => { papelGuardado = d.papel || (d.local ? 'admin' : 'leitor'); localGuardado = d.local; setInfo(d); setError(null); })
      .catch(() => setError('O servidor do OMNI não respondeu. Confira se ele está no ar e recarregue a página.'));
  }, []);

  useEffect(load, [load]);
  useEffect(() => {
    const onRequired = () => setInfo((cur) => (cur ? { ...cur, autenticado: false } : cur));
    window.addEventListener(LOGIN_REQUIRED_EVENT, onRequired);
    return () => window.removeEventListener(LOGIN_REQUIRED_EVENT, onRequired);
  }, []);

  const logout = useCallback(() => {
    fetch('/api/auth/sair', { method: 'POST' }).finally(() => window.location.reload());
  }, []);

  if (error) return <div className="min-h-screen flex items-center justify-center p-6 text-sm text-omni-ink-secondary">{error}</div>;
  if (!info) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-omni-muted" aria-label="Carregando" />
      </div>
    );
  }
  if (!info.autenticado) return <LoginScreen dominios={info.dominios} onDone={() => window.location.reload()} />;
  return <AuthContext.Provider value={{ info, logout }}>{children}</AuthContext.Provider>;
};
