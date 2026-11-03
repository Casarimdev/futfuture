import { colors, radius, size, space } from './tokens';
import { typography } from './typography';

export type ColorScheme = keyof typeof colors;
export type ColorName = keyof (typeof colors)['light'];
export type ThemeColors = Record<ColorName, string>;

export interface Theme {
  scheme: ColorScheme;
  colors: ThemeColors;
  space: typeof space;
  radius: typeof radius;
  size: typeof size;
  typography: typeof typography;
  /** Opacidade do botão principal pressionado. 1 no tema do FUTFuture (que tem brand-strong); menor na cor da escola. */
  pressedOpacity: number;
}

export function createTheme(scheme: ColorScheme = 'light'): Theme {
  return {
    scheme,
    colors: colors[scheme],
    space,
    radius,
    size,
    typography,
    pressedOpacity: 1,
  };
}
