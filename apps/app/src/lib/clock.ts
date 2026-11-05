/**
 * Agora, para as telas que dependem do dia (a chamada). Um lugar só para os testes trocarem a
 * hora sem relógio falso no Jest (que congela o Date e trava as esperas da Testing Library).
 */
export function now(): Date {
  return new Date();
}
