import type { LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTheme } from '../theme';
import { Text } from './Text';

interface EmptyStateProps {
  Icon: LucideIcon;
  /** O que fazer ("Nenhum aluno ainda. Cadastre o primeiro com o botão Novo aluno."). */
  message: string;
  /** Ação opcional embaixo da frase. */
  children?: ReactNode;
  testID?: string;
}

/** Lista vazia: ícone num círculo `surface` e a frase do que fazer, em `ink-muted`. */
export function EmptyState({ Icon, message, children, testID = 'empty-state' }: EmptyStateProps) {
  const theme = useTheme();
  return (
    <View testID={testID} style={[styles.row, { gap: theme.space[3] }]}>
      <View
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
        aria-hidden
        style={[
          styles.icon,
          {
            width: theme.size.touch,
            height: theme.size.touch,
            borderRadius: theme.radius.pill,
            backgroundColor: theme.colors.surface,
            borderWidth: theme.line.border,
            borderColor: theme.colors.border,
          },
        ]}
      >
        <Icon color={theme.colors.inkMuted} size={theme.size.icon} strokeWidth={theme.line.icon} />
      </View>
      <View style={[styles.fill, { gap: theme.space[2] }]}>
        <Text color="inkMuted">{message}</Text>
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  icon: { alignItems: 'center', justifyContent: 'center' },
  fill: { flex: 1 },
});
