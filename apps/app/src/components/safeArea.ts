import { useContext } from 'react';
import { SafeAreaInsetsContext, type EdgeInsets } from 'react-native-safe-area-context';

const NO_INSETS: EdgeInsets = { top: 0, bottom: 0, left: 0, right: 0 };

/**
 * Margens da área segura (relógio e barra de status em cima, barra de gestos embaixo). Fora de
 * um SafeAreaProvider (catálogo, testes de componente), zero em vez de erro.
 */
export function useSafeInsets(): EdgeInsets {
  return useContext(SafeAreaInsetsContext) ?? NO_INSETS;
}

export function useSafeAreaTop(): number {
  return useSafeInsets().top;
}
