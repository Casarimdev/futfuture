import { useEffect, useRef, useState } from 'react';
import { Animated, View } from 'react-native';
import { useReducedMotion, useTheme, type ColorName } from '../theme';

interface ProgressBarProps {
  /** De 0 a 1. */
  value: number;
  /**
   * `frame`: verde sobre o topo escuro (presentes). `brand`: azul sobre cartão. `success`: verde
   * sobre cartão (recebido do mês).
   */
  tone?: 'frame' | 'brand' | 'success';
  testID?: string;
}

const tones: Record<'frame' | 'brand' | 'success', { fill: ColorName; track: ColorName }> = {
  frame: { fill: 'frameSuccess', track: 'frameLine' },
  brand: { fill: 'brand', track: 'border' },
  success: { fill: 'success', track: 'border' },
};

/**
 * Barra de progresso decorativa (quem usa diz o número em texto ou no rótulo). Ao aparecer,
 * cresce da esquerda em 1s; depois acompanha o valor em 200ms. Com "reduzir movimento", não anima.
 */
export function ProgressBar({ value, tone = 'brand', testID }: ProgressBarProps) {
  const theme = useTheme();
  const reducedMotion = useReducedMotion();
  const clamped = Math.max(0, Math.min(1, value));
  // Valor animado criado uma vez (useState em vez de useRef: é lido no render).
  const [width] = useState(() => new Animated.Value(0));
  const appeared = useRef(false);

  useEffect(() => {
    if (reducedMotion) {
      width.setValue(clamped);
      return;
    }
    const duration = appeared.current ? theme.motion.hover : theme.motion.progress;
    appeared.current = true;
    const animation = Animated.timing(width, {
      toValue: clamped,
      duration,
      // Largura não roda no driver nativo.
      useNativeDriver: false,
    });
    animation.start();
    return () => animation.stop();
  }, [clamped, reducedMotion, theme.motion.hover, theme.motion.progress, width]);

  const { fill, track } = tones[tone];
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      aria-hidden
      style={{
        height: theme.space[2],
        borderRadius: theme.radius.pill,
        backgroundColor: theme.colors[track],
        overflow: 'hidden',
      }}
    >
      <Animated.View
        testID={testID}
        style={{
          width: width.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }),
          height: '100%',
          borderRadius: theme.radius.pill,
          backgroundColor: theme.colors[fill],
        }}
      />
    </View>
  );
}
