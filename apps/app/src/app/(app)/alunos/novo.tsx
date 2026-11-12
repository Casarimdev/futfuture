import { formatSchedule, sortByName } from '@futfuture/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator } from 'react-native';
import { Button, Screen, Text, FrameHeader, type ChoiceOption } from '../../../components';
import { useAuth } from '../../../auth/AuthProvider';
import { FormMessage } from '../../../auth/FormMessage';
import { useStudentCount } from '../../../frame/StudentCountProvider';
import { listClassGroups } from '../../../classGroups/api';
import { backTo } from '../../../lib/backTo';
import { createStudent } from '../../../students/api';
import { StudentForm } from '../../../students/StudentForm';
import { useTheme } from '../../../theme';
import { RequirePermission } from '../../../auth/RequirePermission';

type Load =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; options: ChoiceOption[] };

function NewStudentScreen() {
  const router = useRouter();
  const { refreshStudentCount } = useStudentCount();
  const theme = useTheme();
  const { school } = useAuth();
  const schoolId = school?.id;
  // Aberto a partir de uma turma (tela da turma ou lista filtrada): ela já vem marcada.
  const params = useLocalSearchParams<{ turma?: string }>();
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!schoolId) return;
    let active = true;
    void listClassGroups(schoolId).then(({ data, error }) => {
      if (!active) return;
      if (error !== null) {
        setLoad({ status: 'error', message: error });
        return;
      }
      // Só turmas ativas, em ordem alfabética.
      const options = sortByName(data.filter((group) => group.active)).map((group) => ({
        value: group.id,
        title: group.name,
        detail: formatSchedule(group.weekdays, group.start_time, group.end_time),
      }));
      setLoad({ status: 'ready', options });
    });
    return () => {
      active = false;
    };
  }, [schoolId, attempt]);

  let content;
  if (load.status === 'loading' || !schoolId) {
    content = (
      <ActivityIndicator color={theme.colors.brand} accessibilityLabel="Carregando as turmas" />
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
  } else if (load.options.length === 0) {
    content = (
      <>
        <Text>Crie uma turma primeiro. Todo aluno começa numa turma.</Text>
        <Button label="Criar turma" onPress={() => router.push('/turmas/nova')} />
      </>
    );
  } else {
    const { options } = load;
    const fromParam = options.find((option) => option.value === params.turma)?.value;
    const onlyOne = options.length === 1 ? options[0]?.value : undefined;
    const initialClassGroupId = fromParam ?? onlyOne ?? null;
    content = (
      <StudentForm
        mode="create"
        schoolId={schoolId}
        classGroupOptions={options}
        initialClassGroupId={initialClassGroupId}
        submitLabel="Cadastrar aluno"
        onSubmit={async (data) => {
          const { error } = await createStudent(schoolId, data);
          if (error) return error;
          refreshStudentCount();
          backTo(router, '/alunos');
          return null;
        }}
      />
    );
  }

  return <Screen top={<FrameHeader title="Novo aluno" fallbackHref="/alunos" />}>{content}</Screen>;
}

/** O coach não chega aqui pelo app; por link direto, vê o aviso no lugar do formulário. */
export default function NewStudentScreenRoute() {
  return (
    <RequirePermission
      permission="manageStudents"
      title="Novo aluno"
      action="cadastrar alunos"
      fallbackHref={'/alunos'}
      fallbackLabel="Alunos"
    >
      <NewStudentScreen />
    </RequirePermission>
  );
}
