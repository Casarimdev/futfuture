import { latestPlan, monthStart, schoolToday, tuitionStartRule } from '@futfuture/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator } from 'react-native';
import { Button, FrameHeader, Screen, Text } from '../../../../components';
import { useAuth } from '../../../../auth/AuthProvider';
import { FormMessage } from '../../../../auth/FormMessage';
import { RequirePermission } from '../../../../auth/RequirePermission';
import { backTo } from '../../../../lib/backTo';
import { now } from '../../../../lib/clock';
import { getStudent } from '../../../../students/api';
import {
  getStudentTuition,
  saveStudentTuition,
  type StudentTuition,
} from '../../../../tuition/api';
import { TuitionForm } from '../../../../tuition/TuitionForm';
import { useTheme } from '../../../../theme';

type Load =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; name: string; active: boolean; tuition: StudentTuition };

/** Definir ou mudar a mensalidade de um aluno. */
function StudentTuitionScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { school } = useAuth();
  const { id } = useLocalSearchParams<{ id: string }>();
  const today = school ? schoolToday(school.timezone, now()) : null;
  const month = today ? monthStart(today) : null;
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!month) return;
    let active = true;
    void Promise.all([getStudent(id, false), getStudentTuition(id, month)]).then(
      ([student, tuition]) => {
        if (!active) return;
        if (student.error !== null) setLoad({ status: 'error', message: student.error });
        else if (tuition.error !== null) setLoad({ status: 'error', message: tuition.error });
        else {
          setLoad({
            status: 'ready',
            name: student.data.name,
            active: student.data.active,
            tuition: tuition.data,
          });
        }
      },
    );
    return () => {
      active = false;
    };
  }, [id, month, attempt]);

  const back = { pathname: '/alunos/[id]', params: { id } } as const;
  let content;
  if (load.status === 'loading' || !today) {
    content = (
      <ActivityIndicator color={theme.colors.brand} accessibilityLabel="Carregando a mensalidade" />
    );
  } else if (load.status === 'error') {
    content = (
      <>
        <FormMessage message={load.message} tone="error" />
        <Button
          label="Tentar de novo"
          variant="secondary"
          onPress={() => {
            setLoad({ status: 'loading' });
            setAttempt((current) => current + 1);
          }}
        />
      </>
    );
  } else if (!load.active) {
    content = (
      <Text>Aluno inativo: não recebe cobrança. Reative o aluno para definir a mensalidade.</Text>
    );
  } else {
    const { versions, invoicedThisMonth } = load.tuition;
    content = (
      <>
        <Text variant="title">{load.name}</Text>
        <TuitionForm
          initial={latestPlan(versions)}
          rule={tuitionStartRule({ today, versions, invoicedThisMonth })}
          today={today}
          withDiscount
          submitLabel="Salvar mensalidade"
          onSubmit={async (data) => {
            const { error } = await saveStudentTuition(id, data);
            if (error) return error;
            backTo(router, back);
            return null;
          }}
        />
      </>
    );
  }

  return (
    <Screen
      width="form"
      top={<FrameHeader eyebrow="Aluno" title="Mensalidade" fallbackHref={back} />}
    >
      {content}
    </Screen>
  );
}

/** O treinador não chega aqui pelo app; por link direto, vê o aviso no lugar do formulário. */
export default function StudentTuitionScreenRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <RequirePermission
      permission="viewFinance"
      title="Mensalidade"
      action="mexer nas mensalidades"
      fallbackHref={{ pathname: '/alunos/[id]', params: { id } }}
      fallbackLabel="o aluno"
    >
      <StudentTuitionScreen />
    </RequirePermission>
  );
}
