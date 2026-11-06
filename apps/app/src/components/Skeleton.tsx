import { useEffect, useState } from 'react';
import { Animated, Platform, View } from 'react-native';
import { useReducedMotion, useTheme } from '../theme';

interface SkeletonProps {
  /** Para o leitor de tela ("Carregando os alunos"). */
  accessibilityLabel: string;
  /** Quantas linhas de lista imitar. Padrão: 3. */
  rows?: number;
  testID?: string;
}

/**
 * Carregamento com esqueleto: blocos em `border` no lugar do conteúdo, pulsando devagar
 * (`motion-pulse`). Com "reduzir movimento", parados.
 */
export function Skeleton({ accessibilityLabel, rows = 3, testID = 'skeleton' }: SkeletonProps) {
  const theme = useTheme();
  const reducedMotion = useReducedMotion();
  const [opacity] = useState(() => new Animated.Value(1));

  useEffect(() => {
    if (reducedMotion) {
      opacity.setValue(1);
      return;
    }
    const half = theme.motion.pulse / 2;
    const native = Platform.OS !== 'web';
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 0.5, duration: half, useNativeDriver: native }),
        Animated.timing(opacity, { toValue: 1, duration: half, useNativeDriver: native }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [opacity, reducedMotion, theme.motion.pulse]);

  const block = (width: `${number}%`, height: number) => ({
    width,
    height,
    borderRadius: theme.radius.sm,
    backgroundColor: theme.colors.border,
  });

  return (
    <Animated.View
      testID={testID}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      style={{ gap: theme.space[4], opacity }}
    >
      {Array.from({ length: rows }, (_, index) => (
        <View
          key={index}
          style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[3] }}
        >
          <View
            style={{
              width: theme.size.touch,
              height: theme.size.touch,
              borderRadius: theme.radius.pill,
              backgroundColor: theme.colors.border,
            }}
          />
          <View style={{ flex: 1, gap: theme.space[2] }}>
            <View style={block(index % 2 === 0 ? '60%' : '45%', theme.space[4])} />
            <View style={block('35%', theme.space[3])} />
          </View>
        </View>
      ))}
    </Animated.View>
  );
}
