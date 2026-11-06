import type { ViewStyle } from 'react-native';

/**
 * Transição de CSS na web (react-native-web aceita `transition*` no estilo; no celular são
 * ignoradas). Os tipos do React Native não conhecem essas chaves, por isso o `as`.
 */
export function webTransition(properties: string, durationMs: number): ViewStyle {
  return {
    transitionProperty: properties,
    transitionDuration: `${durationMs}ms`,
    transitionTimingFunction: 'ease-out',
  } as ViewStyle;
}
