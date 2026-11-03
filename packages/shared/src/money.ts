const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

/** Formata centavos em reais: 15000 → "R$ 150,00". Dinheiro é sempre centavos inteiros. */
export function formatBRL(cents: number): string {
  if (!Number.isSafeInteger(cents)) {
    throw new RangeError(`formatBRL espera centavos inteiros, recebeu ${cents}`);
  }
  // O Intl separa "R$" do número com espaço não separável; usamos espaço comum.
  return brl.format(cents / 100).replace(/\s/g, ' ');
}
