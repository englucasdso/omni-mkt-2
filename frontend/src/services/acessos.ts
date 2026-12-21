/**
 * Pedidos de acesso (PR 79): quando o Confluence pede login ou falta a senha do proxy, o administrador
 * informa pelo próprio OMNI, de qualquer computador da rede, sem entrar na VDI.
 * A senha vai direto para o servidor, que a usa na hora e não guarda em disco nem no log.
 * O login do Confluence é o da Microsoft: e-mail › senha › (às vezes) código ou aprovação no celular.
 */
export interface PedidosDeAcesso {
  confluence: { pedeLogin: boolean; desde: string | null; usuario?: string | null };
  proxy: { falta: boolean; usuario?: string | null };
}
export interface RespostaLogin {
  ok: boolean;
  /** A Microsoft pediu mais uma etapa: o código do autenticador ou a aprovação no celular */
  etapa?: 'codigo' | 'aprovar';
  /** Número para tocar no Authenticator, quando a Microsoft mostra um */
  numero?: string;
  mensagem?: string;
}

async function enviar<T>(url: string, corpo?: unknown): Promise<T> {
  const r = await fetch(url, { method: corpo === undefined ? 'GET' : 'POST', headers: corpo === undefined ? undefined : { 'Content-Type': 'application/json' }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const body = await r.json().catch(() => ({}));
  if (!r.ok && !('ok' in body)) throw new Error(body?.error || `Não foi possível falar com o servidor (${r.status}).`);
  return body as T;
}

export const fetchPedidosDeAcesso = () => enviar<PedidosDeAcesso>('/api/credenciais/pendencias');
export const entrarNoConfluence = (usuario: string, senha: string) => enviar<RespostaLogin>('/api/credenciais/confluence', { usuario, senha });
export const enviarCodigoConfluence = (codigo: string) => enviar<RespostaLogin>('/api/credenciais/confluence/codigo', { codigo });
export const aguardarAprovacaoConfluence = () => enviar<RespostaLogin>('/api/credenciais/confluence/aguardar', {});
export const informarProxy = (usuario: string, senha: string) => enviar<RespostaLogin>('/api/credenciais/proxy', { usuario, senha });
