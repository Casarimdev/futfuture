import { createContext, useContext } from 'react';
import { useWindowDimensions } from 'react-native';
import { useTheme } from '../theme';

/**
 * `wide`: a partir de `size-wide-min` (web no computador, tablet): menu lateral e topo largo.
 * `narrow`: celular e janela estreita: barra de navegação inferior e topo do celular.
 */
export type LayoutMode = 'wide' | 'narrow';

/**
 * Força o modo de layout (só a tela /dev/telas, que mostra o celular e o computador numa
 * moldura do tamanho certo dentro da mesma janela). `null`: decide pela largura da janela.
 */
export const LayoutModeOverride = createContext<LayoutMode | null>(null);

export function useLayoutMode(): LayoutMode {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const forced = useContext(LayoutModeOverride);
  if (forced) return forced;
  return width >= theme.size.wideMin ? 'wide' : 'narrow';
}
