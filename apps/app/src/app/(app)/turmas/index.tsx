import { formatSchedule, formatStudentCount, sortClassGroups } from '@futfuture/shared';
import { useFocusEffect, useRouter } from 'expo-router';
import { ChevronDown, ChevronUp, Layers, Plus } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import {
  Button,
  Card,
  type DataColumn,
  DataHeader,
  DataRow,
  EmptyState,
  FrameHeader,
  ListRow,
  Screen,
  Skeleton,
  visibleColumns,
} from '../../../components';
import { useAuth } from '../../../auth/AuthProvider';
import { usePermissions } from '../../../auth/usePermissions';
import { FormMessage } from '../../../auth/FormMessage';
import { listClassGroups, type ClassGroup } from '../../../classGroups/api';
import { listStudents } from '../../../students/api';
import { useTheme } from '../../../theme';

type Load =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; groups: ClassGroup[]; counts: ReadonlyMap<string, number> };

function detailOf(group: ClassGroup): string {
  const schedule = formatSchedule(group.weekdays, group.start_time, group.end_time);
  return group.category ? `${schedule} · ${group.category}` : schedule;
}

const COLUMNS: readonly DataColumn[] = [
  { key: 'name', label: 'Turma', flex: 3 },
  { key: 'schedule', label: 'Dias e horário', flex: 3 },
  { key: 'category', label: 'Categoria', flex: 2 },
  { key: 'students', label: 'Alunos', flex: 1 },
];

interface GroupRowsProps {
  groups: ClassGroup[];
  counts: ReadonlyMap<string, number>;
  onOpen: (id: string) => void;
}

/** Na web larga, em colunas; no celular, nome e detalhe empilhados. */
function GroupRows({ groups, counts, onOpen }: GroupRowsProps) {
  const rows = groups.map((group) => ({
    group,
    cells: {
      name: group.name,
      schedule: formatSchedule(group.weekdays, group.start_time, group.end_time),
      category: group.category ?? '',
      students: formatStudentCount(counts.get(group.id) ?? 0),
    },
  }));
  // Sem nenhuma turma com categoria, a coluna "Categoria" nem aparece.
  const columns = visibleColumns(
    COLUMNS,
    rows.map((row) => row.cells),
  );
  return (
    <>
      <DataHeader columns={columns} />
      {rows.map(({ group, cells }, index) => (
        <DataRow
          key={group.id}
          columns={columns}
          title={group.name}
          detail={detailOf(group)}
          cells={cells}
          divider={index < groups.length - 1}
          onPress={() => onOpen(group.id)}
        />
      ))}
    </>
  );
}

export default function ClassGroupsScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { school } = useAuth();
  const { manageClassGroups } = usePermissions();
  const schoolId = school?.id;
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [archivedOpen, setArchivedOpen] = useState(false);

  const fetchGroups = useCallback(async () => {
    if (!schoolId) return;
    // Os alunos só para contar quantos ativos cada turma tem (coluna "Alunos" da web larga).
    const [groups, students] = await Promise.all([
      listClassGroups(schoolId),
      listStudents(schoolId),
    ]);
    if (groups.error !== null) {
      setLoad({ status: 'error', message: groups.error });
      return;
    }
    const counts = new Map<string, number>();
    for (const student of students.data ?? []) {
      if (!student.active) continue;
      for (const id of student.classGroupIds) counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    setLoad({ status: 'ready', groups: groups.data, counts });
  }, [schoolId]);

  // Recarrega sempre que a tela volta a aparecer (depois de criar, editar ou arquivar).
  useFocusEffect(
    useCallback(() => {
      void fetchGroups();
    }, [fetchGroups]),
  );

  const open = (id: string) => router.push({ pathname: '/turmas/[id]', params: { id } });

  function retry() {
    setLoad({ status: 'loading' });
    void fetchGroups();
  }

  let content;
  if (load.status === 'loading') {
    content = (
      <Card>
        <Skeleton accessibilityLabel="Carregando as turmas" />
      </Card>
    );
  } else if (load.status === 'error') {
    content = (
      <>
        <FormMessage message={load.message} tone="error" />
        <Button label="Tentar de novo" variant="secondary" onPress={retry} />
      </>
    );
  } else {
    const active = sortClassGroups(load.groups.filter((group) => group.active));
    const archived = sortClassGroups(load.groups.filter((group) => !group.active));
    const Chevron = archivedOpen ? ChevronUp : ChevronDown;
    content = (
      <>
        {active.length > 0 ? (
          <Card>
            <GroupRows groups={active} counts={load.counts} onOpen={open} />
          </Card>
        ) : (
          <EmptyState
            Icon={Layers}
            message={
              manageClassGroups
                ? 'Nenhuma turma ainda. Crie a primeira com o botão Nova turma.'
                : 'Nenhuma turma ainda. O dono ou um administrador cria as turmas.'
            }
          />
        )}
        {archived.length > 0 ? (
          // Começa fechada para não poluir a lista; um toque abre.
          <Card>
            <ListRow
              title={`Arquivadas (${archived.length})`}
              divider={archivedOpen}
              onPress={() => setArchivedOpen((current) => !current)}
              accessibilityState={{ expanded: archivedOpen }}
              right={
                <Chevron
                  color={theme.colors.inkMuted}
                  size={theme.size.icon}
                  strokeWidth={theme.line.icon}
                />
              }
            />
            {archivedOpen ? (
              <GroupRows groups={archived} counts={load.counts} onOpen={open} />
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
          title="Turmas"
          actions={
            manageClassGroups ? (
              <Button
                label="Nova turma"
                Icon={Plus}
                variant="primaryOnFrame"
                onPress={() => router.push('/turmas/nova')}
              />
            ) : undefined
          }
        />
      }
    >
      {content}
    </Screen>
  );
}
