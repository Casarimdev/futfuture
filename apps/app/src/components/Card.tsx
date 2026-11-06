import { useState, type ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { useReducedMotion, useTheme, webTransition, type Theme } from '../theme';

/** Hover em cartão (web): sobe 3px (docs/design-direcao-a.md, Movimento). */
export const CARD_HOVER_LIFT = 3;

interface CardProps {
  children: ReactNode;
  /** Sobe e ganha sombra maior ao passar o mouse (web). Padrão: sim. */
  hoverable?: boolean;
  /** Largura ou posição definida por quem usa (ex.: coluna da grade do início). */
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function cardStyle(theme: Theme, hovered: boolean, reducedMotion: boolean): ViewStyle {
  return {
    backgroundColor: theme.colors.surfaceRaised,
    borderRadius: theme.radius.lg,
    padding: theme.space[4],
    gap: theme.space[3],
    boxShadow: hovered ? theme.shadow.cardHover : theme.shadow.card,
    // Com "reduzir movimento", só a sombra muda: o cartão não sai do lugar.
    transform: [{ translateY: hovered && !reducedMotion ? -CARD_HOVER_LIFT : 0 }],
    ...webTransition('box-shadow, transform', theme.motion.hover),
  };
}

/** `surface-raised`, `radius-lg`, padding `space-4`, com `shadow-card`. */
export function Card({ children, hoverable = true, style, testID }: CardProps) {
  const theme = useTheme();
  const reducedMotion = useReducedMotion();
  const [hovered, setHovered] = useState(false);
  return (
    <View
      testID={testID}
      onPointerEnter={hoverable ? () => setHovered(true) : undefined}
      onPointerLeave={hoverable ? () => setHovered(false) : undefined}
      style={[cardStyle(theme, hovered, reducedMotion), style]}
    >
      {children}
    </View>
  );
}
