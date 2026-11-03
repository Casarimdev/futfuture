import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useTheme } from '../theme';

/** `surface-raised`, `radius-lg`, padding `space-4`, sem borda nem sombra. */
export function Card({ children }: { children: ReactNode }) {
  const theme = useTheme();
  return (
    <View
      style={{
        backgroundColor: theme.colors.surfaceRaised,
        borderRadius: theme.radius.lg,
        padding: theme.space[4],
        gap: theme.space[3],
      }}
    >
      {children}
    </View>
  );
}
