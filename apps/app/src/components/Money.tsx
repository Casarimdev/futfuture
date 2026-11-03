import { formatBRL } from '@futfuture/shared';
import type { TypographyVariant } from '../theme';
import { Text } from './Text';

interface MoneyProps {
  /** Valor em centavos, inteiro. */
  cents: number;
  /** Padrão `body-strong`; `display-*` para os números grandes. */
  variant?: TypographyVariant;
}

/** Valor em dinheiro: "R$ 150,00", sempre em `ink` e com números tabulares. */
export function Money({ cents, variant = 'bodyStrong' }: MoneyProps) {
  return (
    <Text variant={variant} color="ink" tabular>
      {formatBRL(cents)}
    </Text>
  );
}
