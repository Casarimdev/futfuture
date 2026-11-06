import { streakLabel, type TopStreak } from '@futfuture/shared';
import { Flame } from 'lucide-react-native';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Card, Text } from '../components';
import { useTheme } from '../theme';

/** "Maiores sequências": os 3 alunos com mais treinos seguidos agora (laranja é só da sequência). */
export function TopStreaksCard({ streaks }: { streaks: readonly TopStreak[] | null }) {
  const theme = useTheme();
  return (
    <Card testID="top-streaks">
      <View style={[styles.row, { gap: theme.space[3] }]}>
        <View
          style={[
            styles.icon,
            {
              width: theme.size.touch,
              height: theme.size.touch,
              borderRadius: theme.radius.md,
              backgroundColor: theme.colors.surface,
            },
          ]}
        >
          <Flame
            color={theme.colors.streak}
            fill={theme.colors.streak}
            size={theme.size.icon}
            strokeWidth={theme.line.icon}
          />
        </View>
        <Text variant="heading" accessibilityRole="header" style={styles.fill}>
          Maiores sequências
        </Text>
      </View>
      {streaks === null ? (
        <ActivityIndicator
          color={theme.colors.brand}
          accessibilityLabel="Carregando as sequências"
        />
      ) : streaks.length === 0 ? (
        <Text color="inkMuted">As sequências aparecem depois das primeiras chamadas.</Text>
      ) : (
        streaks.map((item, index) => (
          <View
            key={item.id}
            testID={`streak-${item.id}`}
            accessible
            accessibilityLabel={`${index + 1}º, ${item.name}, ${streakLabel(item.current)}`}
            style={[styles.row, { gap: theme.space[4] }]}
          >
            <Text variant="bodyStrong" color="inkMuted" tabular>
              {index + 1}
            </Text>
            <Text variant="bodyStrong" style={styles.fill}>
              {item.name}
            </Text>
            <Text variant="displayMd" color="streakText" tabular>
              {item.current === 1 ? '1 treino' : `${item.current} treinos`}
            </Text>
          </View>
        ))
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  icon: { alignItems: 'center', justifyContent: 'center' },
});
