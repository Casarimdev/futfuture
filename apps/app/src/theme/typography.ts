import type { TextStyle } from 'react-native';
import { typeScale } from './tokens';

export type TypographyVariant = keyof typeof typeScale;

// Nome da fonte carregada pelo expo-font para cada família e peso de design/tokens.json.
// O peso vai no nome da fonte, não em fontWeight: no Android, fontWeight com fonte própria cai na fonte do sistema.
const fontFamilies = {
  sans: {
    400: 'Inter_400Regular',
    500: 'Inter_500Medium',
    600: 'Inter_600SemiBold',
    700: 'Inter_700Bold',
    800: 'Inter_800ExtraBold',
  },
  display: { 700: 'BarlowCondensed_700Bold' },
} as const;

export function fontFamilyFor(family: 'sans' | 'display', weight: number): string {
  const byWeight: Partial<Record<number, string>> = fontFamilies[family];
  const name = byWeight[weight];
  if (!name) {
    throw new Error(`Fonte ${family} sem peso ${weight} carregado em src/theme/fontAssets.ts`);
  }
  return name;
}

/**
 * Os números grandes (display-*) já são enormes: com a fonte do sistema no máximo, quebram a tela.
 * Eles crescem até 1,3x; o resto segue a escala do sistema sem limite.
 */
export const DISPLAY_MAX_FONT_SCALE = 1.3;

export interface TypographyStyle {
  style: Pick<TextStyle, 'fontFamily' | 'fontSize' | 'lineHeight' | 'letterSpacing'>;
  maxFontSizeMultiplier?: number;
}

export const typography = Object.fromEntries(
  Object.entries(typeScale).map(([variant, t]) => [
    variant,
    {
      style: {
        fontFamily: fontFamilyFor(t.family, t.fontWeight),
        fontSize: t.fontSize,
        lineHeight: t.lineHeight,
        ...('letterSpacing' in t ? { letterSpacing: t.letterSpacing } : {}),
      },
      ...(t.family === 'display' ? { maxFontSizeMultiplier: DISPLAY_MAX_FONT_SCALE } : {}),
    },
  ]),
) as Record<TypographyVariant, TypographyStyle>;
