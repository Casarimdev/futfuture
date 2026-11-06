import { useWindowDimensions } from 'react-native';
import { useTheme } from '../theme';

/**
 * `wide`: a partir de `size-wide-min` (web no computador, tablet): menu lateral e topo largo.
 * `narrow`: celular e janela estreita: barra de navegação inferior e topo do celular.
 */
export type LayoutMode = 'wide' | 'narrow';

export function useLayoutMode(): LayoutMode {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  return width >= theme.size.wideMin ? 'wide' : 'narrow';
}
