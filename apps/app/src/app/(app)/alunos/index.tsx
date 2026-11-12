import { STUDENT_FILTER_ALL, STUDENT_FILTER_NONE } from '@futfuture/shared';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { FileSpreadsheet, Plus, Users } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Button, Card, EmptyState, FrameHeader, Screen, Skeleton } from '../../../components';
import { useAuth } from '../../../auth/AuthProvider';
import { usePermissions } from '../../../auth/usePermissions';
import { FormMessage } from '../../../auth/FormMessage';
import { listClassGroups, type ClassGroup } from '../../../classGroups/api';
import { listStudents, type StudentListItem } from '../../../students/api';
import { StudentsList } from '../../../students/StudentsList';

type Load =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; students: StudentListItem[]; groups: ClassGroup[] };

export default function StudentsScreen() {
  const router = useRouter();
  const { school } = useAuth();
  const schoolId = school?.id;
  // O coach não lê responsáveis (RLS): a coluna nem aparece para ele.
  const { manageStudents, viewGuardians: showGuardian } = usePermissions();
  // "Ver os alunos da turma" abre a lista já filtrada (?turma=<id>).
  const params = useLocalSearchParams<{ turma?: string }>();
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [filter, setFilter] = useState(params.turma ?? STUDENT_FILTER_ALL);

  const fetchAll = useCallback(async () => {
    if (!schoolId) return;
    const [students, groups] = await Promise.all([
      listStudents(schoolId),
      listClassGroups(schoolId),
    ]);
    if (students.error !== null) {
      setLoad({ status: 'error', message: students.error });
    } else if (groups.error !== null) {
      setLoad({ status: 'error', message: groups.error });
    } else {
      setLoad({ status: 'ready', students: students.data, groups: groups.data });
    }
  }, [schoolId]);

  // Recarrega sempre que a tela volta a aparecer (depois de cadastrar, editar ou inativar).
  useFocusEffect(
    useCallback(() => {
      void fetchAll();
    }, [fetchAll]),
  );

  const open = (id: string) => router.push({ pathname: '/alunos/[id]', params: { id } });

  function retry() {
    setLoad({ status: 'loading' });
    void fetchAll();
  }

  // Com uma turma no filtro, o aluno novo já vem nela.
  const newStudentTurma =
    filter !== STUDENT_FILTER_ALL && filter !== STUDENT_FILTER_NONE ? filter : undefined;

  let content;
  if (load.status === 'loading') {
    content = (
      <Card>
        <Skeleton accessibilityLabel="Carregando os alunos" />
      </Card>
    );
  } else if (load.status === 'error') {
    content = (
      <>
        <FormMessage message={load.message} tone="error" />
        <Button label="Tentar de novo" variant="secondary" onPress={retry} />
      </>
    );
  } else if (load.students.length === 0) {
    content = (
      <EmptyState
        Icon={Users}
        message={
          manageStudents
            ? 'Nenhum aluno ainda. Cadastre o primeiro com o botão Novo aluno.'
            : 'Nenhum aluno ainda. O dono ou um administrador cadastra os alunos.'
        }
      />
    );
  } else {
    content = (
      <StudentsList
        students={load.students}
        groups={load.groups}
        filter={filter}
        onFilterChange={setFilter}
        showGuardian={showGuardian}
        onOpen={open}
      />
    );
  }

  return (
    <Screen
      width="page"
      top={
        <FrameHeader
          back={false}
          title="Alunos"
          actions={
            manageStudents ? (
              <>
                <Button
                  label="Importar planilha"
                  Icon={FileSpreadsheet}
                  variant="ghostOnFrame"
                  onPress={() => router.push('/alunos/importar')}
                />
                <Button
                  label="Novo aluno"
                  Icon={Plus}
                  variant="primaryOnFrame"
                  onPress={() =>
                    router.push(
                      newStudentTurma
                        ? { pathname: '/alunos/novo', params: { turma: newStudentTurma } }
                        : '/alunos/novo',
                    )
                  }
                />
              </>
            ) : undefined
          }
        />
      }
    >
      {/* Sem campo próprio: a busca do topo (Ctrl K na web) acha aluno, turma e responsável. */}
      {content}
    </Screen>
  );
}
