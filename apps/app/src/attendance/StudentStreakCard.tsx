import { attendanceStreak, streakLabel, type Streak } from '@futfuture/shared';
import { useFocusEffect } from 'expo-router';
import { Flame } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Button, Card, Text } from '../components';
import { useTheme } from '../theme';
import { getStudentHistory } from './api';

type Load = { status: 'loading' } | { status: 'error'; message: string } | Streak;

/**
 * Sequência atual e maior sequência do aluno, na tela dele. Carrega sozinho: se falhar, o resto da
 * tela continua. Celebra, nunca culpa: com zero, diz quando a sequência começa.
 */
export function StudentStreakCard({ studentId }: { studentId: string }) {
  const theme = useTheme();
  const [load, setLoad] = useState<Load>({ status: 'loading' });

  const fetchStreak = useCallback(async () => {
    const result = await getStudentHistory(studentId);
    setLoad(
      result.error !== null
        ? { status: 'error', message: result.error }
        : attendanceStreak(result.data),
    );
  }, [studentId]);

  useFocusEffect(
    useCallback(() => {
      void fetchStreak();
    }, [fetchStreak]),
  );

  let content;
  if ('status' in load && load.status === 'loading') {
    content = (
      <ActivityIndicator color={theme.colors.brand} accessibilityLabel="Carregando a sequência" />
    );
  } else if ('status' in load) {
    content = (
      <>
        <Text color="inkMuted">{load.message}</Text>
        <Button
          label="Tentar de novo"
          accessibilityLabel="Tentar carregar a sequência de novo"
          variant="secondary"
          onPress={() => {
            setLoad({ status: 'loading' });
            void fetchStreak();
          }}
        />
      </>
    );
  } else if (load.current === 0 && load.best === 0) {
    content = <Text color="inkMuted">A sequência começa no próximo treino com presença.</Text>;
  } else {
    content = (
      <View style={{ gap: theme.space[2] }}>
        <View
          accessible
          accessibilityLabel={`Sequência atual: ${streakLabel(load.current)}`}
          style={[styles.row, { gap: theme.space[2] }]}
        >
          <Flame
            color={theme.colors.streak}
            fill={theme.colors.streak}
            size={theme.typography.displayLg.style.lineHeight}
            strokeWidth={theme.line.icon}
          />
          <Text variant="displayLg" color="streakText">
            {load.current}
          </Text>
          <Text color="streakText">
            {load.current === 1 ? 'treino seguido' : 'treinos seguidos'}
          </Text>
        </View>
        {load.current === 0 ? (
          <Text color="inkMuted">A sequência recomeça no próximo treino com presença.</Text>
        ) : null}
        <Text accessibilityLabel={`Maior sequência: ${streakLabel(load.best)}`}>
          Maior sequência: {streakLabel(load.best)}
        </Text>
      </View>
    );
  }

  return (
    <Card>
      <Text variant="heading" accessibilityRole="header">
        Sequência de presença
      </Text>
      {content}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
});
