/**
 * Arquivo: backend/src/middleware/localOnly.js
 * Propósito: Limitar ações administrativas (atualizar e cancelar a sincronização)
 * a pedidos feitos na própria máquina onde o OMNI está rodando.
 *
 * Por quê: a sincronização abre o Chrome (Playwright) na máquina do servidor.
 * Se um colega clicar em "Atualizar" pelo link da rede, o Chrome abriria escondido
 * na máquina do servidor, esperando um login que ninguém vai fazer.
 *
 * Usa só o endereço da conexão (socket). Cabeçalhos como X-Forwarded-For
 * são ignorados de propósito, porque qualquer um pode forjá-los.
 */

const LOCAL_ADDRESSES = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

export function isLocalRequest(req) {
  const address = req?.socket?.remoteAddress || '';
  return LOCAL_ADDRESSES.has(address);
}

export function localOnly(req, res, next) {
  if (isLocalRequest(req)) return next();
  console.warn(`[API] ${req.method} ${req.originalUrl} recusado: pedido de fora da máquina do servidor (${req?.socket?.remoteAddress || 'desconhecido'}).`);
  res.status(403).json({
    error: 'A atualização do Confluence só pode ser feita na máquina onde o OMNI está instalado.',
    code: 'SYNC_LOCAL_ONLY'
  });
}
