import { formatSchedule, sortByName } from '@futfuture/shared';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator } from 'react-native';
import { Pencil, Plus, Wallet } from 'lucide-react-native';
import { Button, FrameHeader, Screen, Text } from '../../../../components';
import { useAuth } from '../../../../auth/AuthProvider';
import { usePermissions } from '../../../../auth/usePermissions';
import { FormMessage } from '../../../../auth/FormMessage';
import {
  CLASS_GROUP_NOT_FOUND_MESSAGE,
  listClassGroups,
  type ClassGroup,
} from '../../../../classGroups/api';
import { listStudents, type StudentListItem } from '../../../../students/api';
import { ClassGroupStudents } from '../../../../classGroups/ClassGroupStudents';
import { useTheme } from '../../../../theme';

type Load =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; group: ClassGroup; groups: ClassGroup[]; students: StudentListItem[] };

/** A turma: horário, quantos alunos, quem são e o atalho para cadastrar mais um nela. */
export default function ClassGroupScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { school } = useAuth();
  const { manageClassGroups, manageStudents, viewFinance, viewGuardians } = usePermissions();
  const schoolId = school?.id;
  const { id } = useLocalSearchParams<{ id: string }>();
  const [load, setLoad] = useState<Load>({ status: 'loading' });

  const fetchAll = useCallback(async () => {
    if (!schoolId) return;
    // Todas as turmas: o detalhe de cada aluno mostra também as outras turmas dele.
    const [groups, students] = await Promise.all([
      listClassGroups(schoolId),
      listStudents(schoolId),
    ]);
    if (groups.error !== null) {
      setLoad({ status: 'error', message: groups.error });
    } else if (students.error !== null) {
      setLoad({ status: 'error', message: students.error });
    } else {
      const group = groups.data.find((row) => row.id === id);
      setLoad(
        group
          ? { status: 'ready', group, groups: groups.data, students: students.data }
          : { status: 'error', message: CLASS_GROUP_NOT_FOUND_MESSAGE },
      );
    }
  }, [id, schoolId]);

  // Recarrega quando a tela volta a aparecer (depois de editar, arquivar ou cadastrar aluno).
  useFocusEffect(
    useCallback(() => {
      void fetchAll();
    }, [fetchAll]),
  );

  function retry() {
    setLoad({ status: 'loading' });
    void fetchAll();
  }

  if (load.status !== 'ready') {
    return (
      <Screen top={<FrameHeader eyebrow="Turma" title="Turma" fallbackHref="/turmas" />}>
        {load.status === 'loading' ? (
          <ActivityIndicator color={theme.colors.brand} accessibilityLabel="Carregando a turma" />
        ) : (
          <>
            <FormMessage message={load.message} tone="error" />
            <Button label="Tentar de novo" variant="secondary" onPress={retry} />
          </>
        )}
      </Screen>
    );
  }

  const { group } = load;
  const students = sortByName(
    load.students.filter((student) => student.active && student.classGroupIds.includes(group.id)),
  );
  const names = new Map(load.groups.map((row) => [row.id, row.name]));
  const schedule = formatSchedule(group.weekdays, group.start_time, group.end_time);

  return (
    <Screen
      width="page"
      top={
        <FrameHeader
          eyebrow="Turma"
          title={group.name}
          subtitle={group.category ? `${schedule} · ${group.category}` : schedule}
          fallbackHref="/turmas"
          actions={
            <>
              {manageClassGroups ? (
                <Button
                  label="Editar turma"
                  Icon={Pencil}
                  variant="ghostOnFrame"
                  onPress={() => router.push({ pathname: '/turmas/[id]/editar', params: { id } })}
                />
              ) : null}
              {group.active && viewFinance ? (
                <Button
                  label="Mensalidade da turma"
                  Icon={Wallet}
                  variant="ghostOnFrame"
                  onPress={() =>
                    router.push({ pathname: '/turmas/[id]/mensalidade', params: { id } })
                  }
                />
              ) : null}
              {group.active && manageStudents ? (
                <Button
                  label="Adicionar aluno"
                  Icon={Plus}
                  variant="primaryOnFrame"
                  onPress={() =>
                    router.push({ pathname: '/alunos/novo', params: { turma: group.id } })
                  }
                />
              ) : null}
            </>
          }
        />
      }
    >
      {group.active ? null : (
        <Text color="inkMuted">
          {manageClassGroups
            ? 'Turma arquivada. Para colocar alunos nela de novo, reative a turma em Editar turma.'
            : 'Turma arquivada.'}
        </Text>
      )}
      <ClassGroupStudents
        classGroupId={group.id}
        students={students}
        classGroupNames={names}
        showGuardian={viewGuardians}
        onOpen={(studentId) => router.push({ pathname: '/alunos/[id]', params: { id: studentId } })}
      />
    </Screen>
  );
}
