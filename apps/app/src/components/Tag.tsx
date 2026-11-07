import type { LucideIcon } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Animated, Platform, StyleSheet, View } from 'react-native';
import { useReducedMotion, useTheme, type ColorName } from '../theme';
import { Text } from './Text';

/**
 * `success`, `warning` e `danger` só para status (pago, pendente, atrasado), sempre com palavra e
 * ícone. `neutral` para o resto ("Mais tarde", "Demonstração"). `live`: "Agora", com o ponto
 * laranja pulsando (docs/design-direcao-a.md, Movimento).
 */
export type TagTone = 'success' | 'warning' | 'danger' | 'neutral' | 'live';

const tones: Record<TagTone, { color: ColorName; background: ColorName; border?: ColorName }> = {
  success: { color: 'success', background: 'successTint' },
  warning: { color: 'warning', background: 'warningTint' },
  danger: { color: 'danger', background: 'dangerTint' },
  neutral: { color: 'inkMuted', background: 'surface', border: 'border' },
  live: { color: 'streakText', background: 'surface', border: 'border' },
};

interface TagProps {
  label: string;
  tone?: TagTone;
  /** Ícone antes da palavra. Obrigatório nos tons de status. */
  Icon?: LucideIcon;
  testID?: string;
}

/** Selo pequeno em pílula: palavra e ícone (ou o ponto pulsando, no tom `live`). */
export function Tag({ label, tone = 'neutral', Icon, testID }: TagProps) {
  const theme = useTheme();
  const { color, background, border } = tones[tone];
  const iconSize = theme.typography.label.style.lineHeight;
  return (
    <View
      testID={testID}
      style={[
        styles.tag,
        {
          backgroundColor: theme.colors[background],
          borderRadius: theme.radius.pill,
          paddingHorizontal: theme.space[2],
          paddingVertical: theme.space[1] / 2,
          gap: theme.space[1],
        },
        border && { borderWidth: theme.line.border, borderColor: theme.colors[border] },
      ]}
    >
      {tone === 'live' ? <PulseDot /> : null}
      {Icon ? (
        <Icon color={theme.colors[color]} size={iconSize} strokeWidth={theme.line.icon} />
      ) : null}
      <Text variant="label" color={color} style={styles.label}>
        {label}
      </Text>
    </View>
  );
}

/** Ponto laranja de "acontecendo agora": pulsa em 1,6 s; com "reduzir movimento", fica parado. */
/** `still`: ponto parado (ex.: landing no celular, para não ter loop num Android simples). */
export function PulseDot({ still = false }: { still?: boolean } = {}) {
  const theme = useTheme();
  const reducedMotion = useReducedMotion();
  const [opacity] = useState(() => new Animated.Value(1));

  useEffect(() => {
    if (reducedMotion || still) {
      opacity.setValue(1);
      return;
    }
    const half = theme.motion.pulse / 2;
    const native = Platform.OS !== 'web';
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 0.35, duration: half, useNativeDriver: native }),
        Animated.timing(opacity, { toValue: 1, duration: half, useNativeDriver: native }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [opacity, reducedMotion, still, theme.motion.pulse]);

  const size = theme.space[2];
  return (
    <Animated.View
      testID="pulse-dot"
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      aria-hidden
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: theme.colors.streak,
        opacity,
      }}
    />
  );
}

const styles = StyleSheet.create({
  // Nunca vaza do cartão: no máximo a largura dele, e o texto encolhe (quebra) dentro.
  tag: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', maxWidth: '100%' },
  label: { flexShrink: 1 },
});
