import { formatSchedule, sortByName } from '@futfuture/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator } from 'react-native';
import {
  Button,
  ChoiceList,
  Screen,
  Text,
  FrameHeader,
  type ChoiceOption,
} from '../../../../components';
import { useAuth } from '../../../../auth/AuthProvider';
import { FormMessage } from '../../../../auth/FormMessage';
import { listClassGroups } from '../../../../classGroups/api';
import { backTo } from '../../../../lib/backTo';
import { changeStudentClassGroup, enrollStudent, getStudent } from '../../../../students/api';
import { useTheme } from '../../../../theme';
import { RequirePermission } from '../../../../auth/RequirePermission';

type Load =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; studentName: string; options: ChoiceOption[]; fromName: string | null };

/**
 * Adicionar o aluno a mais uma turma, ou trocar uma turma dele por outra (`?trocar=<id>`).
 * Mostra só as turmas ativas em que ele ainda não está, em ordem alfabética.
 */
function StudentClassGroupScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { school } = useAuth();
  const schoolId = school?.id;
  const { id, trocar } = useLocalSearchParams<{ id: string; trocar?: string }>();
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [choice, setChoice] = useState<string | null>(null);
  const [choiceError, setChoiceError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const changing = Boolean(trocar);

  useEffect(() => {
    if (!schoolId) return;
    let active = true;
    void Promise.all([getStudent(id, false), listClassGroups(schoolId)]).then(
      ([student, groups]) => {
        if (!active) return;
        if (student.error !== null) {
          setLoad({ status: 'error', message: student.error });
          return;
        }
        if (groups.error !== null) {
          setLoad({ status: 'error', message: groups.error });
          return;
        }
        const current = new Set(student.data.classGroupIds);
        const options = sortByName(
          groups.data.filter((group) => group.active && !current.has(group.id)),
        ).map((group) => ({
          value: group.id,
          title: group.name,
          detail: formatSchedule(group.weekdays, group.start_time, group.end_time),
        }));
        const from = groups.data.find((group) => group.id === trocar);
        setLoad({
          status: 'ready',
          studentName: student.data.name,
          options,
          fromName: from?.name ?? null,
        });
      },
    );
    return () => {
      active = false;
    };
  }, [id, schoolId, trocar, attempt]);

  async function save() {
    if (saving) return;
    setFormError(null);
    if (!choice) {
      setChoiceError('Escolha a turma.');
      return;
    }
    setChoiceError(undefined);
    setSaving(true);
    try {
      const { error } = trocar
        ? await changeStudentClassGroup(id, trocar, choice)
        : await enrollStudent(id, choice);
      if (error) {
        setFormError(error);
        return;
      }
      backTo(router, { pathname: '/alunos/[id]', params: { id } });
    } finally {
      setSaving(false);
    }
  }

  const title = changing ? 'Trocar de turma' : 'Adicionar a uma turma';
  let content;
  if (load.status === 'loading') {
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
      <Text color="inkMuted">
        {load.studentName} já está em todas as turmas ativas. Para outra turma, crie a turma antes.
      </Text>
    );
  } else {
    content = (
      <>
        <Text>
          {changing && load.fromName
            ? `${load.studentName} sai de ${load.fromName} e entra na turma escolhida.`
            : `Escolha a turma para ${load.studentName}.`}
        </Text>
        <ChoiceList
          label={changing ? 'Nova turma' : 'Turma'}
          options={load.options}
          value={choice}
          onChange={setChoice}
          error={choiceError}
        />
        <FormMessage message={formError} tone="error" />
        <Button
          label={changing ? 'Trocar de turma' : 'Adicionar à turma'}
          onPress={save}
          loading={saving}
        />
      </>
    );
  }

  return (
    <Screen
      top={
        <FrameHeader title={title} fallbackHref={{ pathname: '/alunos/[id]', params: { id } }} />
      }
    >
      {content}
    </Screen>
  );
}

/** O coach não chega aqui pelo app; por link direto, vê o aviso no lugar do formulário. */
export default function StudentClassGroupScreenRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <RequirePermission
      permission="manageStudents"
      title="Turma do aluno"
      action="mudar a turma de um aluno"
      fallbackHref={{ pathname: '/alunos/[id]', params: { id } }}
      fallbackLabel="o aluno"
    >
      <StudentClassGroupScreen />
    </RequirePermission>
  );
}
