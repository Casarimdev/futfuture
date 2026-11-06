import { formatBRL } from '@futfuture/shared';
import type { TypographyVariant } from '../theme';
import { Text } from './Text';

interface MoneyProps {
  /** Valor em centavos, inteiro. */
  cents: number;
  /** Padrão `body-strong`; `display-*` para os números grandes. */
  variant?: TypographyVariant;
  /**
   * Nunca quebra a linha: se não couber, a fonte diminui (no celular). Para os números grandes
   * dos cartões.
   */
  singleLine?: boolean;
}

/** Até onde a fonte de um valor de uma linha só pode diminuir para caber. */
export const MONEY_MIN_FONT_SCALE = 0.6;

/** Valor em dinheiro: "R$ 150,00", sempre em `ink` e com números tabulares. */
export function Money({ cents, variant = 'bodyStrong', singleLine = false }: MoneyProps) {
  return (
    <Text
      variant={variant}
      color="ink"
      tabular
      numberOfLines={singleLine ? 1 : undefined}
      adjustsFontSizeToFit={singleLine}
      minimumFontScale={singleLine ? MONEY_MIN_FONT_SCALE : undefined}
    >
      {formatBRL(cents)}
    </Text>
  );
}
