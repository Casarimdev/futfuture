/**
 * Casos do valor com desconto, usados nos dois lados: `discountedAmountCents` (shared) e o
 * gatilho `invoices_check_insert` (banco, `supabase/tests/tuition.test.ts`). A fórmula é
 * `floor((amount × (100 − pct) + 50) / 100)`: centavos inteiros, centavo meio para cima. Se um
 * lado mudar, o outro tem que mudar junto, senão o banco recusa as cobranças do job.
 */
export interface DiscountCase {
  amountCents: number;
  percent: number;
  expectedCents: number;
}

export const DISCOUNT_CASES: readonly DiscountCase[] = [
  { amountCents: 15000, percent: 0, expectedCents: 15000 },
  { amountCents: 15000, percent: 10, expectedCents: 13500 },
  // 8499,15 → 8499
  { amountCents: 9999, percent: 15, expectedCents: 8499 },
  // 6700 exato
  { amountCents: 10000, percent: 33, expectedCents: 6700 },
  // 50,5 → 51 (meio centavo sobe)
  { amountCents: 101, percent: 50, expectedCents: 51 },
  // 123,45 → 123
  { amountCents: 12345, percent: 99, expectedCents: 123 },
  // 1.000.000 × 99 + 50 = 99.000.050, cabe em integer do Postgres
  { amountCents: 1000000, percent: 1, expectedCents: 990000 },
  // Bolsa integral: 0, que não vira cobrança (o check invoices_amount_range recusa)
  { amountCents: 15000, percent: 100, expectedCents: 0 },
];
