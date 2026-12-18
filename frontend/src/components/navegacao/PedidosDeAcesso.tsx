import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, KeyRound, Lock, X } from 'lucide-react';
import { aguardarAprovacaoConfluence, entrarNoConfluence, enviarCodigoConfluence, fetchPedidosDeAcesso, informarProxy, type PedidosDeAcesso as Pedidos } from '../../services/acessos';
import { classeBotao } from '../ui/Botao';

/**
 * PR 79: faixa só para o administrador quando uma fonte para por falta de acesso
 * (o Confluence pediu login ou falta a senha do proxy). O botão abre uma janela para informar
 * usuário e senha daqui mesmo; o servidor entra na VDI por você e não guarda a senha.
 * Confere de minuto em minuto; some quando não há nada pendente.
 */
type Qual = 'confluence' | 'proxy';

const hora = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '');

export const PedidosDeAcesso: React.FC<{ admin: boolean; onMudou?: (p: Pedidos | null) => void }> = ({ admin, onMudou }) => {
  const [pedidos, setPedidos] = useState<Pedidos | null>(null);
  const [janela, setJanela] = useState<Qual | null>(null);

  const olhar = useCallback(() => {
    fetchPedidosDeAcesso().then((p) => { setPedidos(p); onMudou?.(p); }).catch(() => {});
  }, [onMudou]);

  useEffect(() => {
    if (!admin) return;
    olhar();
    const t = setInterval(olhar, 60000);
    // Uma atualização acabou de esbarrar no login: confere na hora
    window.addEventListener('omni:pedidos-de-acesso', olhar);
    return () => { clearInterval(t); window.removeEventListener('omni:pedidos-de-acesso', olhar); };
  }, [admin, olhar]);

  if (!admin || !pedidos) return null;
  const itens: { qual: Qual; texto: string; botao: string }[] = [];
  if (pedidos.confluence.pedeLogin) itens.push({ qual: 'confluence', botao: 'Entrar no Confluence', texto: `O Confluence pediu login${pedidos.confluence.desde ? ` às ${hora(pedidos.confluence.desde)}` : ''}. As atualizações automáticas do Confluence estão paradas.` });
  if (pedidos.proxy.falta) itens.push({ qual: 'proxy', botao: 'Informar o proxy', texto: 'Falta o usuário e a senha do proxy. O GA4 e o Tag Manager não estão atualizando.' });

  return (
    <>
      {itens.map((i) => (
        <div key={i.qual} role="status" className="shrink-0 flex items-center gap-2.5 h-10 px-6 sm:px-10 text-[12.5px] bg-[#FFFBEB] text-[#78350F] shadow-[inset_0_-1px_0_#FDE68A]">
          <AlertTriangle className="w-4 h-4 text-[#D97706] shrink-0" aria-hidden="true" />
          <span className="flex-1 truncate font-medium">{i.texto}</span>
          <button type="button" onClick={() => setJanela(i.qual)}
            className="shrink-0 h-7 px-3 rounded-full text-[12px] font-semibold bg-white text-[#78350F] shadow-[inset_0_0_0_1px_#FDE68A] hover:opacity-90 cursor-pointer">
            {i.botao}
          </button>
        </div>
      ))}
      {janela && <JanelaDeAcesso qual={janela} usuario={janela === 'confluence' ? pedidos.confluence.usuario : pedidos.proxy.usuario} onFechar={() => { setJanela(null); olhar(); }} />}
    </>
  );
};

const JanelaDeAcesso: React.FC<{ qual: Qual; usuario?: string | null; onFechar: () => void }> = ({ qual, usuario: inicial, onFechar }) => {
  const [usuario, setUsuario] = useState(inicial || '');
  const [senha, setSenha] = useState('');
  const [codigo, setCodigo] = useState('');
  const [etapa, setEtapa] = useState<'senha' | 'codigo' | 'aprovar' | 'pronto'>('senha');
  const [numero, setNumero] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');

  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !enviando) onFechar(); };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [enviando, onFechar]);

  const confluence = qual === 'confluence';
  const titulo = confluence ? 'Entrar no Confluence' : 'Usuário e senha do proxy';
  const explica = confluence
    ? 'O OMNI entra no Confluence pelo Chrome da VDI, em segundo plano. Você não precisa abrir a VDI.'
    : 'O OMNI usa o proxy para ler o GA4 e o Tag Manager. Vale até o servidor reiniciar.';

  const tratar = (r: { ok: boolean; etapa?: 'codigo' | 'aprovar'; numero?: string; mensagem?: string }) => {
    if (r.etapa === 'codigo') { setEtapa('codigo'); return; }
    if (r.etapa === 'aprovar') { setNumero(r.numero || ''); setEtapa('aprovar'); return; }
    if (!r.ok) { if (etapa === 'aprovar') setEtapa('senha'); setErro(r.mensagem || 'Não deu certo. Confira e tente de novo.'); return; }
    setEtapa('pronto');
  };

  // Aprovação no celular: o servidor espera a Microsoft liberar (até 90 s por vez)
  useEffect(() => {
    if (etapa !== 'aprovar') return;
    let vivo = true;
    setEnviando(true);
    aguardarAprovacaoConfluence()
      .then((r) => { if (vivo) tratar(r.etapa === 'aprovar' && !r.ok ? { ok: false, mensagem: 'A aprovação não chegou. Tente de novo.' } : r); })
      .catch((x) => { if (vivo) { setEtapa('senha'); setErro(x instanceof Error ? x.message : 'Não foi possível falar com o servidor.'); } })
      .finally(() => { if (vivo) setEnviando(false); });
    return () => { vivo = false; };
  }, [etapa]); // eslint-disable-line react-hooks/exhaustive-deps

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro('');
    if (etapa === 'senha' && (!usuario.trim() || !senha)) { setErro('Informe o usuário e a senha.'); return; }
    if (etapa === 'codigo' && !codigo.trim()) { setErro('Informe o código.'); return; }
    setEnviando(true);
    try {
      const r = etapa === 'codigo' ? await enviarCodigoConfluence(codigo.trim())
        : confluence ? await entrarNoConfluence(usuario.trim(), senha) : await informarProxy(usuario.trim(), senha);
      setSenha('');
      tratar(r);
    } catch (x) {
      setErro(x instanceof Error ? x.message : 'Não foi possível falar com o servidor.');
    } finally { setEnviando(false); }
  };

  const campo = 'block w-full h-10 px-3 rounded-[10px] bg-[#F2F3F5] text-[13.5px] text-omni-ink shadow-[inset_0_0_0_1px_#E6E9EE] focus:outline-none focus:shadow-[inset_0_0_0_1.5px_#A30B2B]';
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/30 backdrop-blur-[2px] p-4" onMouseDown={(e) => { if (e.target === e.currentTarget && !enviando) onFechar(); }}>
      <div role="dialog" aria-modal="true" aria-label={titulo} className="w-full max-w-[420px] rounded-2xl bg-white p-6 shadow-[0_24px_60px_rgba(0,0,0,.18)]">
        <div className="flex items-start gap-3">
          <span className="w-10 h-10 rounded-full bg-[#FBE9EC] text-omni-bordo flex items-center justify-center shrink-0">
            {etapa === 'pronto' ? <CheckCircle2 className="w-5 h-5 text-[#16A34A]" /> : <KeyRound className="w-5 h-5" />}
          </span>
          <div className="flex-1 min-w-0">
            <h2 className="text-[17px] font-semibold text-omni-ink">{etapa === 'pronto' ? (confluence ? 'Pronto, o Confluence entrou' : 'Pronto, proxy informado') : etapa === 'codigo' ? 'A Microsoft pediu um código' : etapa === 'aprovar' ? 'Aprove no celular' : titulo}</h2>
            <p className="mt-1 text-[13px] text-omni-ink-secondary leading-relaxed">
              {etapa === 'pronto'
                ? (confluence ? 'A sessão está valendo de novo. A atualização que ficou para trás já começou.' : 'O GA4 e o Tag Manager já voltaram a atualizar.')
                : etapa === 'codigo' ? 'Digite o código do Microsoft Authenticator.'
                : etapa === 'aprovar' ? 'Abra o Microsoft Authenticator no celular e aprove o login.' : explica}
            </p>
          </div>
          <button type="button" onClick={onFechar} disabled={enviando} aria-label="Fechar" className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-black/5 cursor-pointer shrink-0"><X className="w-4 h-4" /></button>
        </div>

        {etapa === 'aprovar' ? (
          <div className="mt-5 flex flex-col items-center gap-3 pb-1">
            {numero && <span className="text-[44px] font-semibold tabular-nums text-omni-ink leading-none">{numero}</span>}
            <p className="text-[12.5px] text-omni-ink-secondary text-center">{numero ? 'Toque neste número no Authenticator.' : 'Esperando você aprovar…'}</p>
            <button type="button" className={classeBotao('secundario')} onClick={onFechar}>Cancelar</button>
          </div>
        ) : etapa !== 'pronto' ? (
          <form onSubmit={enviar} className="mt-5 flex flex-col gap-3">
            {etapa === 'senha' ? (
              <>
                <label className="text-[12px] font-semibold text-omni-ink-secondary">{confluence ? 'E-mail do banco' : 'Usuário'}
                  <input className={`${campo} mt-1`} autoComplete="username" placeholder={confluence ? 'nome@bradesco.com.br' : undefined} value={usuario} onChange={(e) => setUsuario(e.target.value)} autoFocus={!usuario} />
                </label>
                <label className="text-[12px] font-semibold text-omni-ink-secondary">Senha
                  <input className={`${campo} mt-1`} type="password" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} autoFocus={Boolean(usuario)} />
                </label>
              </>
            ) : (
              <label className="text-[12px] font-semibold text-omni-ink-secondary">Código
                <input className={`${campo} mt-1 tracking-[0.3em] font-mono`} inputMode="numeric" autoComplete="one-time-code" value={codigo} onChange={(e) => setCodigo(e.target.value)} autoFocus />
              </label>
            )}
            {erro && <p className="text-[12.5px] text-[#B91C1C]">{erro}</p>}
            <p className="flex items-start gap-1.5 text-[11.5px] text-omni-muted leading-relaxed">
              <Lock className="w-3.5 h-3.5 mt-[1px] shrink-0" aria-hidden="true" />
              A senha vai direto para o servidor do OMNI, é usada na hora e não fica guardada.
            </p>
            <div className="mt-1 flex justify-end gap-2">
              <button type="button" className={classeBotao('secundario')} onClick={onFechar} disabled={enviando}>Cancelar</button>
              <button type="submit" className={classeBotao('primario')} disabled={enviando}>
                {enviando ? 'Entrando…' : etapa === 'codigo' ? 'Confirmar código' : confluence ? 'Entrar' : 'Salvar'}
              </button>
            </div>
          </form>
        ) : (
          <div className="mt-5 flex justify-end"><button type="button" className={classeBotao('primario')} onClick={onFechar}>Fechar</button></div>
        )}
      </div>
    </div>
  );
};
