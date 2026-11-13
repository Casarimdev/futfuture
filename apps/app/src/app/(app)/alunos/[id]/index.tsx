import { formatSchedule, joinPtBr, sortByName } from '@futfuture/shared';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Button, Card, ConfirmCard, Screen, Text, FrameHeader } from '../../../../components';
import { StudentStreakCard } from '../../../../attendance/StudentStreakCard';
import { TuitionCard } from '../../../../tuition/TuitionCard';
import { useAuth } from '../../../../auth/AuthProvider';
import { usePermissions } from '../../../../auth/usePermissions';
import { useStudentCount } from '../../../../frame/StudentCountProvider';
import { FormMessage } from '../../../../auth/FormMessage';
import { listClassGroups, type ClassGroup } from '../../../../classGroups/api';
import { backTo } from '../../../../lib/backTo';
import {
  getStudent,
  removeStudentFromClassGroup,
  setStudentActive,
  updateStudent,
  type StudentDetail,
} from '../../../../students/api';
import { StudentForm } from '../../../../students/StudentForm';
import { useTheme } from '../../../../theme';

type Load =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; student: StudentDetail; groups: ClassGroup[] };

/** Confirmação aberta: inativar, ou tirar da última turma. */
type Confirm = null | { kind: 'inactivate' } | { kind: 'lastClassGroup'; classGroupId: string };

export default function StudentScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { school } = useAuth();
  const schoolId = school?.id;
  const { manageStudents, viewFinance } = usePermissions();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Confirm>(null);

  const fetchAll = useCallback(async () => {
    if (!schoolId) return;
    const [student, groups] = await Promise.all([
      getStudent(id, manageStudents),
      listClassGroups(schoolId),
    ]);
    if (student.error !== null) {
      setLoad({ status: 'error', message: student.error });
    } else if (groups.error !== null) {
      setLoad({ status: 'error', message: groups.error });
    } else {
      setLoad({ status: 'ready', student: student.data, groups: groups.data });
    }
  }, [id, manageStudents, schoolId]);

  // Recarrega quando a tela volta a aparecer (depois de adicionar ou trocar de turma).
  useFocusEffect(
    useCallback(() => {
      void fetchAll();
    }, [fetchAll]),
  );

  function retry() {
    setLoad({ status: 'loading' });
    void fetchAll();
  }

  const { refreshStudentCount } = useStudentCount();

  /** Faz `action` e recarrega o aluno; o erro fica na tela. */
  async function run(action: () => Promise<{ error: string | null }>) {
    if (busy) return;
    setActionError(null);
    setBusy(true);
    try {
      const { error } = await action();
      if (error) {
        setActionError(error);
        return;
      }
      setConfirm(null);
      await fetchAll();
    } finally {
      setBusy(false);
    }
  }

  const changeClassGroup = (from: string) =>
    router.push({ pathname: '/alunos/[id]/turma', params: { id, trocar: from } });
  const addClassGroup = () => router.push({ pathname: '/alunos/[id]/turma', params: { id } });
  // Inativar e reativar mudam o número de alunos do cartão da escola.
  async function setActive(active: boolean) {
    const result = await setStudentActive(id, active);
    if (!result.error) refreshStudentCount();
    return result;
  }
  const inactivate = () => run(() => setActive(false));

  let content;
  if (load.status === 'loading') {
    content = (
      <ActivityIndicator color={theme.colors.brand} accessibilityLabel="Carregando o aluno" />
    );
  } else if (load.status === 'error') {
    content = (
      <>
        <FormMessage message={load.message} tone="error" />
        <Button label="Tentar de novo" variant="secondary" onPress={retry} />
      </>
    );
  } else {
    const { student } = load;
    const groups = sortByName(
      load.groups.filter((group) => student.classGroupIds.includes(group.id)),
    );

    const classGroupsCard = (
      <Card>
        <Text variant="heading" accessibilityRole="header">
          Turmas
        </Text>
        {groups.length === 0 ? <Text color="inkMuted">Sem turma no momento.</Text> : null}
        {groups.map((group) => (
          <View key={group.id} style={{ gap: theme.space[2] }}>
            <View>
              <Text variant="bodyStrong">{group.name}</Text>
              <Text variant="caption" color="inkMuted">
                {formatSchedule(group.weekdays, group.start_time, group.end_time)}
              </Text>
            </View>
            {confirm?.kind === 'lastClassGroup' && confirm.classGroupId === group.id ? (
              <ConfirmCard
                title="Tirar da última turma?"
                message={`${student.name} vai ficar sem turma. Troque de turma ou, se saiu da escola, inative o aluno.`}
                actions={[
                  { label: 'Trocar de turma', onPress: () => changeClassGroup(group.id) },
                  { label: 'Inativar aluno', loading: busy, onPress: inactivate },
                  { label: 'Cancelar', onPress: () => setConfirm(null) },
                ]}
              />
            ) : (
              <>
                <Button
                  label="Trocar de turma"
                  accessibilityLabel={`Trocar ${group.name} por outra turma`}
                  variant="secondary"
                  onPress={() => changeClassGroup(group.id)}
                />
                <Button
                  label="Tirar da turma"
                  accessibilityLabel={`Tirar da turma ${group.name}`}
                  variant="secondary"
                  loading={busy}
                  onPress={() =>
                    groups.length === 1
                      ? setConfirm({ kind: 'lastClassGroup', classGroupId: group.id })
                      : run(() => removeStudentFromClassGroup(id, group.id))
                  }
                />
              </>
            )}
          </View>
        ))}
        <Button
          label={groups.length === 0 ? 'Adicionar a uma turma' : 'Adicionar a outra turma'}
          variant="secondary"
          onPress={addClassGroup}
        />
      </Card>
    );

    const activeActions = student.active ? (
      <>
        {classGroupsCard}
        {confirm?.kind === 'inactivate' ? (
          <ConfirmCard
            title={`Inativar ${student.name}?`}
            message="O aluno sai de todas as turmas. Para voltar, reative e escolha a turma de novo."
            actions={[
              { label: 'Inativar aluno', loading: busy, onPress: inactivate },
              { label: 'Cancelar', onPress: () => setConfirm(null) },
            ]}
          />
        ) : confirm === null ? (
          // Com outra confirmação aberta (última turma), o cartão já oferece inativar.
          <Button
            label="Inativar aluno"
            variant="secondary"
            onPress={() => setConfirm({ kind: 'inactivate' })}
          />
        ) : null}
      </>
    ) : (
      <Button
        label="Reativar aluno"
        variant="secondary"
        loading={busy}
        onPress={() => run(() => setActive(true))}
      />
    );

    const { guardian } = student;
    content = (
      <>
        {student.active ? null : (
          <Text accessibilityLiveRegion="polite">
            Aluno inativo: não aparece nas turmas nem na chamada.
          </Text>
        )}
        <StudentStreakCard studentId={student.id} />
        {/* O treinador não lê mensalidades: o cartão nem monta (não consulta o banco). */}
        {viewFinance ? <TuitionCard studentId={student.id} studentActive={student.active} /> : null}
        {manageStudents && guardian ? (
          <StudentForm
            key={student.id}
            mode="edit"
            initial={{ ...student, guardian }}
            submitLabel="Salvar aluno"
            onSubmit={async (data) => {
              const { error } = await updateStudent(id, data);
              if (error) return error;
              backTo(router, '/alunos');
              return null;
            }}
          >
            <FormMessage message={actionError} tone="error" />
            {activeActions}
          </StudentForm>
        ) : (
          // Coach (não edita aluno nem lê o responsável): só o nome e as turmas.
          <>
            <Text variant="title">{student.name}</Text>
            <Text color="inkMuted">
              {groups.length > 0 ? joinPtBr(groups.map((group) => group.name)) : 'Sem turma'}
            </Text>
            <Text color="inkMuted">
              Os dados do responsável aparecem só para o dono e os administradores.
            </Text>
          </>
        )}
      </>
    );
  }

  return (
    <Screen top={<FrameHeader eyebrow="Alunos" title="Aluno" fallbackHref="/alunos" />}>
      {content}
    </Screen>
  );
}
