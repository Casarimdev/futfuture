const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

/** Espaço não separável: "R$" e o número nunca ficam em linhas diferentes. */
export const BRL_SPACE = ' ';

/**
 * Formata centavos em reais: 15000 → "R$ 150,00", com espaço não separável entre "R$" e o
 * número (nunca quebra a linha entre os dois). Dinheiro é sempre centavos inteiros.
 */
export function formatBRL(cents: number): string {
  if (!Number.isSafeInteger(cents)) {
    throw new RangeError(`formatBRL espera centavos inteiros, recebeu ${cents}`);
  }
  // O Intl usa um espaço não separável que muda de versão para versão (NBSP ou o estreito);
  // fixamos o NBSP comum.
  return brl.format(cents / 100).replace(/\s/g, BRL_SPACE);
}
