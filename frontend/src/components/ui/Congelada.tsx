import React from 'react';

/**
 * Tela mantida viva e escondida (para voltar sem recarregar) não se redesenha enquanto
 * está escondida (PR 69). Antes, qualquer clique no OMNI redesenhava também a Saúde, o Painel
 * e as outras telas já visitadas, mesmo fora da vista. Ao voltar para a frente, ela se
 * redesenha uma vez, com os dados atuais.
 */
export const Congelada = React.memo(
  ({ children }: { ativa: boolean; children: React.ReactNode }) => <>{children}</>,
  (antes, depois) => !antes.ativa && !depois.ativa,
);
Congelada.displayName = 'Congelada';
