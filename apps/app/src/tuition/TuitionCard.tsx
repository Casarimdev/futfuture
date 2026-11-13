import { monthStart, schoolToday } from '@futfuture/shared';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator } from 'react-native';
import { Button, Card, Text } from '../components';
import { useAuth } from '../auth/AuthProvider';
import { now } from '../lib/clock';
import { useTheme } from '../theme';
import { getStudentTuition, type StudentTuition } from './api';
import { TuitionSummary } from './TuitionSummary';

type Load =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; tuition: StudentTuition };

/**
 * Mensalidade na ficha do aluno. Carrega sozinha (se falhar, o resto da ficha continua) e de
 * novo quando a ficha volta a aparecer (depois de mudar a mensalidade). Quem monta é a ficha, só
 * para o dono e o admin: o treinador não lê mensalidades.
 */
export function TuitionCard({
  studentId,
  studentActive,
}: {
  studentId: string;
  studentActive: boolean;
}) {
  const theme = useTheme();
  const router = useRouter();
  const { school } = useAuth();
  const month = school ? monthStart(schoolToday(school.timezone, now())) : null;
  const [load, setLoad] = useState<Load>({ status: 'loading' });

  const fetchTuition = useCallback(async () => {
    if (!month) return;
    const result = await getStudentTuition(studentId, month);
    setLoad(
      result.error !== null
        ? { status: 'error', message: result.error }
        : { status: 'ready', tuition: result.data },
    );
  }, [studentId, month]);

  useFocusEffect(
    useCallback(() => {
      void fetchTuition();
    }, [fetchTuition]),
  );

  if (load.status === 'ready' && month) {
    return (
      <TuitionSummary
        versions={load.tuition.versions}
        month={month}
        studentActive={studentActive}
        onEdit={() =>
          router.push({ pathname: '/alunos/[id]/mensalidade', params: { id: studentId } })
        }
      />
    );
  }
  return (
    <Card>
      <Text variant="heading" accessibilityRole="header">
        Mensalidade
      </Text>
      {load.status === 'error' ? (
        <>
          <Text color="inkMuted">{load.message}</Text>
          <Button
            label="Tentar de novo"
            accessibilityLabel="Tentar carregar a mensalidade de novo"
            variant="secondary"
            onPress={() => {
              setLoad({ status: 'loading' });
              void fetchTuition();
            }}
          />
        </>
      ) : (
        <ActivityIndicator
          color={theme.colors.brand}
          accessibilityLabel="Carregando a mensalidade"
        />
      )}
    </Card>
  );
}
