import { Text as RNText, type TextProps as RNTextProps } from 'react-native';
import { useTheme, type ColorName, type TypographyVariant } from '../theme';
import { fontFamilyFor } from '../theme/typography';

export interface TextProps extends RNTextProps {
  /** Estilo de texto do design system. Padrão: `body`. */
  variant?: TypographyVariant;
  /** Cor do tema. Padrão: `ink`. */
  color?: ColorName;
  /** Peso 700 (botões e item ativo da navegação). */
  bold?: boolean;
  /** Números tabulares, para valores e datas em coluna. */
  tabular?: boolean;
}

/**
 * Todo texto do app passa por aqui: fonte, tamanho e cor sempre do tema.
 * Segue o tamanho de fonte do sistema (allowFontScaling); os display-* crescem no máximo 1,3x.
 */
export function Text({
  variant = 'body',
  color = 'ink',
  bold = false,
  tabular = false,
  style,
  ...props
}: TextProps) {
  const theme = useTheme();
  const { style: typeStyle, maxFontSizeMultiplier } = theme.typography[variant];
  const family = variant.startsWith('display') ? 'display' : 'sans';
  return (
    <RNText
      allowFontScaling
      maxFontSizeMultiplier={maxFontSizeMultiplier}
      {...props}
      style={[
        typeStyle,
        { color: theme.colors[color] },
        bold && { fontFamily: fontFamilyFor(family, 700) },
        tabular && { fontVariant: ['tabular-nums'] },
        style,
      ]}
    />
  );
}
