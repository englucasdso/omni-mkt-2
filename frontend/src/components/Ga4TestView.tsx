import React, { useEffect, useState } from 'react';
import { CabecalhoDestino, useNoDestino } from './navegacao/CabecalhoDestino';
import { CheckCircle2, AlertTriangle, Plug, RefreshCw, KeyRound, Network, FolderLock, Loader2 } from 'lucide-react';

/**
 * Teste da API do GA4 (só na máquina do servidor).
 * Conecta com o usuário do Google de quem está na VDI, passa pelo proxy do banco
 * e mostra se a comunicação volta 200, com as propriedades e os key events.
 */
interface Status {
  pastaSegredos: string;
  clienteEncontrado: boolean;
  conectado: boolean;
  conectadoEm: string | null;
  tagManagerAutorizado?: boolean;
  proxyPedeCredencial?: boolean;
  proxy: { url: string; autenticado: boolean };
}
interface TestResult {
  contas: { status: number; erro: string | null; itens: { conta: string; propriedade: string; id: string }[] };
  eventos: null | { propriedade: string; status: number; erro: string | null; itens: { nome: string; criadoEm: string | null; contagem: string | null }[] };
  duracaoMs: number;
}

async function call(path: string, body?: unknown) {
  const res = await fetch(`/api/ga4${path}`, body === undefined ? undefined : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data?.error || `Erro ${res.status}`), { etapa: data?.etapa });
  return data;
}

const Step: React.FC<{ ok: boolean; icon: React.ElementType; title: string; children: React.ReactNode }> = ({ ok, icon: Icon, title, children }) => (
  <div className={`rounded-xl border bg-white p-5 ${ok ? 'border-[#BFE3CF]' : 'border-omni-line'}`}>
    <div className="flex items-center gap-2.5 mb-2">
      <span className={`w-8 h-8 rounded-lg flex items-center justify-center ${ok ? 'bg-[#E6F4EC] text-[#1F8A55]' : 'bg-omni-mist text-omni-ink-secondary'}`}>
        {ok ? <CheckCircle2 className="w-4.5 h-4.5" /> : <Icon className="w-4.5 h-4.5" />}
      </span>
      <h3 className="font-heading font-semibold text-omni-ink">{title}</h3>
    </div>
    <div className="text-sm text-omni-ink-secondary space-y-3">{children}</div>
  </div>
);

const StatusPill: React.FC<{ code: number }> = ({ code }) => (
  <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-xs font-semibold ${code === 200 ? 'bg-[#E6F4EC] text-[#1F8A55]' : 'bg-[#FDE7EA] text-[#A3122E]'}`}>
    {code === 200 ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
    {code === 200 ? '200 · ok' : `${code} · erro`}
  </span>
);

export const Ga4TestView: React.FC = () => {
  const noDestino = useNoDestino('ga4');
  const [st, setSt] = useState<Status | null>(null);
  const [proxyUrl, setProxyUrl] = useState('');
  const [proxyUser, setProxyUser] = useState('');
  const [proxyPass, setProxyPass] = useState('');
  const [prop, setProp] = useState('151569123');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);
  const [result, setResult] = useState<TestResult | null>(null);

  const load = () => call('/status').then((s: Status) => { setSt(s); if (s.proxy.url && !proxyUrl) setProxyUrl(s.proxy.url); }).catch((e) => setMsg({ tipo: 'erro', texto: e.message }));

  useEffect(() => {
    load();
    const q = new URLSearchParams(window.location.search);
    if (q.get('conectado')) setMsg({ tipo: 'ok', texto: 'Conectado com o Google. Agora clique em Testar.' });
    if (q.get('erro')) setMsg({ tipo: 'erro', texto: q.get('erro') || '' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const saveProxy = async () => {
    setMsg(null);
    try {
      setSt(await call('/proxy', { url: proxyUrl, user: proxyUser, pass: proxyPass }));
      setMsg({ tipo: 'ok', texto: 'Guardado. O endereço fica salvo; usuário e senha valem até o OMNI fechar.' });
    } catch (e: any) { setMsg({ tipo: 'erro', texto: e.message }); }
  };

  const test = async () => {
    setBusy(true); setMsg(null); setResult(null);
    try {
      setResult(await call('/testar', { propriedade: prop }));
    } catch (e: any) {
      const onde: Record<string, string> = { proxy: 'no proxy', rede: 'na rede', token: 'no login do Google', login: 'no login', credencial: 'na credencial' };
      setMsg({ tipo: 'erro', texto: `${e.message}${e.etapa && onde[e.etapa] ? ` (falhou ${onde[e.etapa]})` : ''}` });
    } finally { setBusy(false); }
  };

  const input = 'w-full h-10 px-3 rounded-lg border border-omni-line bg-white text-sm text-omni-ink focus:outline-none focus:ring-2 focus:ring-omni-rubi/25 focus:border-omni-rubi';
  const btn = 'inline-flex items-center gap-2 h-10 px-4 rounded-lg text-sm font-semibold disabled:opacity-60';

  return (
    <div className={noDestino ? 'space-y-5 pb-10' : 'max-w-3xl mx-auto py-6 space-y-5'}>
      {noDestino ? (
        <CabecalhoDestino subtitulo="Liga o OMNI ao GA4 e ao Tag Manager com o seu usuário, passando pelo proxy do banco. Só leitura. Esta tela só abre na máquina do servidor." />
      ) : (
        <div>
          <h2 className="text-xl font-heading font-bold text-omni-ink">GA4 e Tag Manager · conexão</h2>
          <p className="text-sm text-omni-ink-secondary mt-1">Liga o OMNI ao GA4 e ao Tag Manager com o seu usuário, passando pelo proxy do banco. Só leitura. As telas de Governança usam esta conexão. Esta tela só abre nesta máquina.</p>
        </div>
      )}

      {msg && (
        <div role={msg.tipo === 'erro' ? 'alert' : 'status'} className={`rounded-xl px-4 py-3 text-sm flex gap-2 ${msg.tipo === 'ok' ? 'bg-[#E6F4EC] text-[#1F6B44]' : 'bg-amber-50 border border-amber-200 text-amber-900'}`}>
          {msg.tipo === 'ok' ? <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" /> : <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />}
          <span>{msg.texto}</span>
        </div>
      )}

      <Step ok={Boolean(st?.clienteEncontrado)} icon={FolderLock} title="1. Credencial do app">
        {st?.clienteEncontrado
          ? <p>Credencial encontrada.</p>
          : <p>Coloque o JSON baixado do GCP (Desktop app) com o nome <b>ga4-oauth-client.json</b> na pasta <code className="text-xs bg-omni-mist px-1.5 py-0.5 rounded">{st?.pastaSegredos || '...'}</code> e clique em Atualizar.</p>}
        <button type="button" onClick={load} className={`${btn} border border-omni-line text-omni-ink-secondary hover:bg-omni-mist`}><RefreshCw className="w-4 h-4" />Atualizar</button>
      </Step>

      <Step ok={Boolean(st?.proxy.url && st?.proxy.autenticado)} icon={Network} title="2. Proxy do banco">
        <p>O endereço fica guardado. Usuário e senha de rede valem até o OMNI fechar e nunca são gravados: depois de reiniciar, é só digitar os dois de novo.</p>
        {st?.proxyPedeCredencial && <p className="text-[#B45309]">O OMNI foi reiniciado: informe seu usuário e senha de rede para voltar a ler o GA4 e o Tag Manager.</p>}
        <div className="grid sm:grid-cols-3 gap-2">
          <input className={input} placeholder="endereço:porta" value={proxyUrl} onChange={(e) => setProxyUrl(e.target.value)} aria-label="Endereço do proxy" />
          <input className={input} placeholder="usuário (se pedir)" value={proxyUser} onChange={(e) => setProxyUser(e.target.value)} aria-label="Usuário do proxy" autoComplete="off" />
          <input className={input} type="password" placeholder="senha (se pedir)" value={proxyPass} onChange={(e) => setProxyPass(e.target.value)} aria-label="Senha do proxy" autoComplete="off" />
        </div>
        <button type="button" onClick={saveProxy} className={`${btn} border border-omni-line text-omni-ink-secondary hover:bg-omni-mist`}>Guardar</button>
      </Step>

      <Step ok={Boolean(st?.conectado)} icon={KeyRound} title="3. Conectar com o Google">
        <p>{st?.conectado ? `Conectado${st.conectadoEm ? ` em ${new Date(st.conectadoEm).toLocaleString('pt-BR')}` : ''}.` : 'Abre o login do Google com a sua conta do banco. Depois de aprovar, você volta para esta tela.'}</p>
        {st?.conectado && !st.tagManagerAutorizado && (
          <p className="text-[#B45309]">Este login é anterior ao Tag Manager. Clique em <b>Conectar de novo</b> para liberar a leitura do Tag Manager também.</p>
        )}
        <div className="flex gap-2">
          <a href="/api/ga4/conectar" aria-disabled={!st?.clienteEncontrado} className={`${btn} bg-omni-rubi hover:bg-omni-bordo text-white ${!st?.clienteEncontrado ? 'pointer-events-none opacity-60' : ''}`}><Plug className="w-4 h-4" />{st?.conectado ? 'Conectar de novo' : 'Conectar com o Google'}</a>
          {st?.conectado && <button type="button" onClick={async () => setSt(await call('/desconectar', {}))} className={`${btn} border border-omni-line text-omni-ink-secondary hover:bg-omni-mist`}>Desconectar</button>}
        </div>
      </Step>

      <Step ok={result?.contas.status === 200} icon={Plug} title="4. Testar a comunicação">
        <div className="flex gap-2 items-center">
          <input className={`${input} max-w-[200px]`} value={prop} onChange={(e) => setProp(e.target.value)} aria-label="ID da propriedade GA4" placeholder="ID da propriedade" />
          <button type="button" onClick={test} disabled={busy || !st?.conectado} className={`${btn} bg-omni-rubi hover:bg-omni-bordo text-white`}>
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plug className="w-4 h-4" />}{busy ? 'Testando…' : 'Testar'}
          </button>
        </div>
        {result && (
          <div className="space-y-4 pt-1">
            <div>
              <div className="flex items-center gap-2 mb-2"><b className="text-omni-ink">Propriedades que você enxerga</b><StatusPill code={result.contas.status} /><span className="text-xs text-omni-muted">{result.duracaoMs} ms</span></div>
              {result.contas.erro && <p className="text-[#A3122E]">{result.contas.erro}</p>}
              <ul className="max-h-48 overflow-auto rounded-lg border border-omni-line divide-y divide-omni-line">
                {result.contas.itens.map((p) => (
                  <li key={p.id} className="px-3 py-2 flex justify-between gap-3"><span className="truncate">{p.conta} › {p.propriedade}</span><span className="text-omni-muted tabular-nums">{p.id}</span></li>
                ))}
                {result.contas.itens.length === 0 && <li className="px-3 py-2 text-omni-muted">Nenhuma propriedade.</li>}
              </ul>
            </div>
            {result.eventos && (
              <div>
                <div className="flex items-center gap-2 mb-2"><b className="text-omni-ink">Key events da propriedade {result.eventos.propriedade}</b><StatusPill code={result.eventos.status} /></div>
                {result.eventos.erro && <p className="text-[#A3122E]">{result.eventos.erro}</p>}
                <ul className="max-h-64 overflow-auto rounded-lg border border-omni-line divide-y divide-omni-line">
                  {result.eventos.itens.map((k) => <li key={k.nome} className="px-3 py-2 font-mono text-[13px] text-omni-ink">{k.nome}</li>)}
                  {result.eventos.itens.length === 0 && !result.eventos.erro && <li className="px-3 py-2 text-omni-muted">Nenhum key event.</li>}
                </ul>
              </div>
            )}
          </div>
        )}
      </Step>
    </div>
  );
};

export default Ga4TestView;
