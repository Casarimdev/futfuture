import { colors, motion, radius, shadow, size, space } from './tokens';
import { typography } from './typography';

export type ColorScheme = keyof typeof colors;
export type ColorName = keyof (typeof colors)['light'];
export type ThemeColors = Record<ColorName, string>;

/**
 * Espessuras de linha do docs/design-system.md (não estão no design/tokens.json):
 * borda de campo e botão secundário 1px, anel de foco 2px, traço dos ícones Lucide 2px.
 */
export const line = { border: 1, focus: 2, icon: 2 } as const;

export interface Theme {
  scheme: ColorScheme;
  colors: ThemeColors;
  space: typeof space;
  radius: typeof radius;
  size: typeof size;
  shadow: typeof shadow;
  motion: typeof motion;
  typography: typeof typography;
  line: typeof line;
  /** Opacidade do botão principal pressionado. 1 no tema do FUTFuture (que tem brand-strong); menor na cor da escola. */
  pressedOpacity: number;
  /**
   * Cor da escola clara demais para o fundo branco (tarefa 17): o botão principal e o
   * cabeçalho da página do responsável ganham borda em `border-strong`. Só o
   * `SchoolThemeProvider` liga.
   */
  schoolOutline: boolean;
}

export function createTheme(scheme: ColorScheme = 'light'): Theme {
  return {
    scheme,
    colors: colors[scheme],
    space,
    radius,
    size,
    shadow,
    motion,
    typography,
    line,
    pressedOpacity: 1,
    schoolOutline: false,
  };
}

/** Anel de foco de 2px, sólido, em todo controle. `outline` não ocupa espaço, então nada pula quando o foco chega. */
export function focusRing(theme: Theme, focused: boolean) {
  return focused
    ? {
        outlineColor: theme.colors.focus,
        outlineWidth: theme.line.focus,
        outlineStyle: 'solid' as const,
        outlineOffset: theme.line.focus,
      }
    : null;
}
