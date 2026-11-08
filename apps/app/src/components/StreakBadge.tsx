import { streakLabel } from '@futfuture/shared';
import { Flame } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { useTheme } from '../theme';
import { Text } from './Text';

/**
 * Sequência de presença: foguinho preenchido em `streak` (o único ícone preenchido) e "N treinos
 * seguidos" em `streakText`. O laranja é só da sequência. Não aparece com zero: a sequência
 * celebra, nunca culpa.
 */
export function StreakBadge({ count }: { count: number }) {
  const theme = useTheme();
  if (count < 1) return null;
  const label = streakLabel(count);
  return (
    <View
      testID="streak-badge"
      accessible
      accessibilityLabel={label}
      style={[styles.row, { gap: theme.space[1] }]}
    >
      <Flame
        aria-hidden
        testID="streak-icon"
        color={theme.colors.streak}
        fill={theme.colors.streak}
        size={theme.typography.label.style.lineHeight}
        strokeWidth={theme.line.icon}
      />
      <Text variant="label" color="streakText">
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
});
