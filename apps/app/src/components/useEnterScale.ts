import { useEffect, useRef, useState } from 'react';
import { Animated, Platform } from 'react-native';
import { useReducedMotion, useTheme } from '../theme';

/** Selo entra crescendo de 80% a 100% (docs/design-direcao-a.md, Movimento). */
export const ENTER_SCALE_FROM = 0.8;

/**
 * Escala para um selo que acabou de trocar de estado (`key`). No primeiro desenho não anima
 * (a lista inteira crescendo ao abrir distrai); com "reduzir movimento", nunca anima.
 */
export function useEnterScale(key: string): Animated.Value {
  const theme = useTheme();
  const reducedMotion = useReducedMotion();
  // Valor animado criado uma vez (useState em vez de useRef: é lido no render).
  const [scale] = useState(() => new Animated.Value(1));
  const previous = useRef(key);

  useEffect(() => {
    if (previous.current === key) return;
    previous.current = key;
    if (reducedMotion) return;
    scale.setValue(ENTER_SCALE_FROM);
    Animated.timing(scale, {
      toValue: 1,
      duration: theme.motion.chipIn,
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  }, [key, reducedMotion, scale, theme.motion.chipIn]);

  return scale;
}
