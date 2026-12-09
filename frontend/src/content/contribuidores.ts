/**
 * Contribuidores do OMNI, na ordem em que aparecem na página.
 * Para incluir alguém: nome e papel (curto, do que a pessoa fez pelo projeto).
 */
export interface Contribuidor { nome: string; papel: string }

export const CONTRIBUIDORES: Contribuidor[] = [
  { nome: 'Lucas', papel: 'Criação e desenvolvimento' },
  { nome: 'Rafael', papel: 'Ideação · busca' },
  { nome: 'Caju', papel: 'Ideação · inventário' },
  { nome: 'Ed', papel: 'Apoio técnico' },
];
