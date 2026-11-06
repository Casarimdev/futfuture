import {
  filterStudents,
  sortByName,
  STUDENT_FILTER_ALL,
  STUDENT_FILTER_NONE,
} from '@futfuture/shared';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { ChevronDown, ChevronUp, FileSpreadsheet, Plus, Users } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import {
  Button,
  Card,
  EmptyState,
  FilterChips,
  FrameHeader,
  ListRow,
  Screen,
  Skeleton,
  type FilterChipOption,
} from '../../../components';
import { useAuth } from '../../../auth/AuthProvider';
import { FormMessage } from '../../../auth/FormMessage';
import { listClassGroups, type ClassGroup } from '../../../classGroups/api';
import { listStudents, type StudentListItem } from '../../../students/api';
import { StudentRows } from '../../../students/StudentRows';
import { useTheme } from '../../../theme';

type Load =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; students: StudentListItem[]; groups: ClassGroup[] };

/** Frase da lista vazia: pelo filtro de turma ou com "Todas" (só inativos). */
function emptyMessage(filter: string): string {
  if (filter === STUDENT_FILTER_ALL) return 'Nenhum aluno ativo.';
  if (filter === STUDENT_FILTER_NONE) return 'Nenhum aluno sem turma.';
  return 'Nenhum aluno nesta turma ainda.';
}

export default function StudentsScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { school } = useAuth();
  const schoolId = school?.id;
  // O coach não lê responsáveis (RLS): a coluna nem aparece para ele.
  const showGuardian = school?.role !== 'coach';
  // "Ver os alunos da turma" abre a lista já filtrada (?turma=<id>).
  const params = useLocalSearchParams<{ turma?: string }>();
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [filter, setFilter] = useState(params.turma ?? STUDENT_FILTER_ALL);
  const [inactiveOpen, setInactiveOpen] = useState(false);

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
        message="Nenhum aluno ainda. Cadastre o primeiro com o botão Novo aluno."
      />
    );
  } else {
    const names = new Map(load.groups.map((group) => [group.id, group.name]));
    const activeStudents = load.students.filter((student) => student.active);
    const hasNoClass = activeStudents.some((student) => student.classGroupIds.length === 0);
    const options: FilterChipOption[] = [
      { value: STUDENT_FILTER_ALL, label: 'Todas' },
      ...sortByName(load.groups.filter((group) => group.active)).map((group) => ({
        value: group.id,
        label: group.name,
      })),
      ...(hasNoClass ? [{ value: STUDENT_FILTER_NONE, label: 'Sem turma' }] : []),
    ];
    // O filtro guardado pode ter sumido (turma arquivada, ninguém mais sem turma).
    const current = options.some((option) => option.value === filter) ? filter : STUDENT_FILTER_ALL;

    const active = sortByName(filterStudents(activeStudents, { query: '', filter: current }));
    const inactive =
      current === STUDENT_FILTER_ALL
        ? sortByName(
            filterStudents(
              load.students.filter((student) => !student.active),
              { query: '', filter: STUDENT_FILTER_ALL },
            ),
          )
        : [];
    const Chevron = inactiveOpen ? ChevronUp : ChevronDown;

    content = (
      <>
        <FilterChips
          label="Filtrar por turma"
          options={options}
          value={current}
          onChange={setFilter}
        />
        {active.length > 0 ? (
          <Card>
            <StudentRows
              students={active}
              classGroupNames={names}
              onOpen={open}
              showGuardian={showGuardian}
            />
          </Card>
        ) : (
          <EmptyState Icon={Users} message={emptyMessage(current)} />
        )}
        {inactive.length > 0 ? (
          // Começa fechada para não poluir a lista; um toque abre.
          <Card>
            <ListRow
              title={`Inativos (${inactive.length})`}
              divider={inactiveOpen}
              onPress={() => setInactiveOpen((open) => !open)}
              accessibilityState={{ expanded: inactiveOpen }}
              right={
                <Chevron
                  color={theme.colors.inkMuted}
                  size={theme.size.icon}
                  strokeWidth={theme.line.icon}
                />
              }
            />
            {inactiveOpen ? (
              <StudentRows
                students={inactive}
                classGroupNames={names}
                onOpen={open}
                showGuardian={showGuardian}
              />
            ) : null}
          </Card>
        ) : null}
      </>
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
          }
        />
      }
    >
      {/* Sem campo próprio: a busca do topo (Ctrl K na web) acha aluno, turma e responsável. */}
      {content}
    </Screen>
  );
}
