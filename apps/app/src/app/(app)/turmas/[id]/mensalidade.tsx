import {
  addMonths,
  dueDayLabel,
  formatBRL,
  formatStudentCount,
  monthStart,
  schoolToday,
  type ClassGroupTuitionResponse,
  type TuitionPlanFormData,
} from '@futfuture/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Button, ConfirmCard, EmptyState, FrameHeader, Screen, Text } from '../../../../components';
import { Users } from 'lucide-react-native';
import { useAuth } from '../../../../auth/AuthProvider';
import { FormMessage } from '../../../../auth/FormMessage';
import { RequirePermission } from '../../../../auth/RequirePermission';
import { CLASS_GROUP_NOT_FOUND_MESSAGE, listClassGroups } from '../../../../classGroups/api';
import { backTo } from '../../../../lib/backTo';
import { now } from '../../../../lib/clock';
import { listStudents } from '../../../../students/api';
import { saveClassGroupTuition } from '../../../../tuition/api';
import { monthTitle } from '../../../../tuition/labels';
import { TuitionForm } from '../../../../tuition/TuitionForm';
import { useTheme } from '../../../../theme';

type Load =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; name: string; students: number };

/** Onde o dono está: preenchendo, confirmando ou vendo o resultado. */
type Step =
  | { name: 'form' }
  | { name: 'confirm'; data: TuitionPlanFormData; saving: boolean; message: string | null }
  | { name: 'done'; result: ClassGroupTuitionResponse };

/** Mesmo valor e dia de vencimento para todos os alunos ativos da turma. */
function ClassGroupTuitionScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { school } = useAuth();
  const schoolId = school?.id;
  const { id } = useLocalSearchParams<{ id: string }>();
  const today = school ? schoolToday(school.timezone, now()) : null;
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [step, setStep] = useState<Step>({ name: 'form' });

  useEffect(() => {
    if (!schoolId) return;
    let active = true;
    void Promise.all([listClassGroups(schoolId), listStudents(schoolId)]).then(
      ([groups, students]) => {
        if (!active) return;
        if (groups.error !== null) return setLoad({ status: 'error', message: groups.error });
        if (students.error !== null) return setLoad({ status: 'error', message: students.error });
        const group = groups.data.find((row) => row.id === id && row.active);
        if (!group) return setLoad({ status: 'error', message: CLASS_GROUP_NOT_FOUND_MESSAGE });
        setLoad({
          status: 'ready',
          name: group.name,
          students: students.data.filter((s) => s.active && s.classGroupIds.includes(id)).length,
        });
      },
    );
    return () => {
      active = false;
    };
  }, [id, schoolId, attempt]);

  const back = { pathname: '/turmas/[id]', params: { id } } as const;

  async function apply(data: TuitionPlanFormData) {
    setStep({ name: 'confirm', data, saving: true, message: null });
    const { data: result, error } = await saveClassGroupTuition(id, {
      amountCents: data.amountCents,
      dueDay: data.dueDay,
      startMonth: data.startMonth,
    });
    if (error !== null) {
      setStep({ name: 'confirm', data, saving: false, message: error });
      return;
    }
    setStep({ name: 'done', result });
  }

  let content;
  if (load.status === 'loading' || !today) {
    content = (
      <ActivityIndicator color={theme.colors.brand} accessibilityLabel="Carregando a turma" />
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
  } else if (load.students === 0) {
    content = (
      <EmptyState
        Icon={Users}
        message="Esta turma ainda não tem alunos ativos. Coloque alunos nela antes de definir a mensalidade."
      />
    );
  } else if (step.name === 'done') {
    const { result } = step;
    const current = monthTitle(monthStart(today)).toLowerCase();
    const next = monthTitle(addMonths(monthStart(today), 1)).toLowerCase();
    content = (
      <>
        <Text variant="heading" accessibilityRole="header">
          Mensalidade aplicada
        </Text>
        <Text accessibilityLiveRegion="polite">
          {`${formatStudentCount(result.students)} de ${load.name} com a mensalidade nova.`}
        </Text>
        {result.fromCurrentMonth > 0 ? (
          <Text>{`${formatStudentCount(result.fromCurrentMonth)} a partir de ${current}.`}</Text>
        ) : null}
        {result.fromNextMonth > 0 ? (
          <Text>{`${formatStudentCount(result.fromNextMonth)} a partir de ${next}.`}</Text>
        ) : null}
        <Button label="Voltar para a turma" onPress={() => backTo(router, back)} />
      </>
    );
  } else {
    const next = monthTitle(addMonths(monthStart(today), 1)).toLowerCase();
    const form = (
      <TuitionForm
        initial={null}
        rule={{ kind: 'choice', options: [monthStart(today), addMonths(monthStart(today), 1)] }}
        today={today}
        withDiscount={false}
        submitLabel="Aplicar à turma"
        startNote={`Quem já recebeu a cobrança de ${monthTitle(monthStart(today)).toLowerCase()} muda só a partir de ${next}. O desconto de cada aluno continua.`}
        onSubmit={async (data) => {
          setStep({ name: 'confirm', data, saving: false, message: null });
          return null;
        }}
      />
    );
    content = (
      <>
        <Text>{`O valor vale para ${formatStudentCount(load.students)} ativos de ${load.name}.`}</Text>
        {step.name === 'confirm' ? (
          <View style={{ gap: theme.space[3] }}>
            <ConfirmCard
              title={`Aplicar ${formatBRL(step.data.amountCents)} a ${formatStudentCount(load.students)}?`}
              message={`${dueDayLabel(step.data.dueDay)}. O desconto de cada aluno continua.`}
              actions={[
                {
                  label: 'Aplicar à turma',
                  loading: step.saving,
                  onPress: () => void apply(step.data),
                },
                { label: 'Voltar e mudar', onPress: () => setStep({ name: 'form' }) },
              ]}
            />
            <FormMessage message={step.message} tone="error" />
          </View>
        ) : (
          form
        )}
      </>
    );
  }

  return (
    <Screen
      width="form"
      top={
        <FrameHeader
          eyebrow="Turma"
          title="Mensalidade da turma"
          subtitle={load.status === 'ready' ? load.name : undefined}
          fallbackHref={back}
        />
      }
    >
      {content}
    </Screen>
  );
}

/** O treinador não chega aqui pelo app; por link direto, vê o aviso no lugar do formulário. */
export default function ClassGroupTuitionScreenRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <RequirePermission
      permission="viewFinance"
      title="Mensalidade da turma"
      action="mexer nas mensalidades"
      fallbackHref={{ pathname: '/turmas/[id]', params: { id } }}
      fallbackLabel="a turma"
    >
      <ClassGroupTuitionScreen />
    </RequirePermission>
  );
}
