import { formatSchedule, sortClassGroups } from '@futfuture/shared';
import { useFocusEffect, useRouter } from 'expo-router';
import { ChevronDown, ChevronUp } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { ActivityIndicator } from 'react-native';
import { Button, Card, ListRow, Screen, Text, TopBar } from '../../../components';
import { useAuth } from '../../../auth/AuthProvider';
import { FormMessage } from '../../../auth/FormMessage';
import { listClassGroups, type ClassGroup } from '../../../classGroups/api';
import { useTheme } from '../../../theme';

type Load =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; groups: ClassGroup[] };

function detailOf(group: ClassGroup): string {
  const schedule = formatSchedule(group.weekdays, group.start_time, group.end_time);
  return group.category ? `${schedule} · ${group.category}` : schedule;
}

function GroupRows({ groups, onOpen }: { groups: ClassGroup[]; onOpen: (id: string) => void }) {
  return groups.map((group, index) => (
    <ListRow
      key={group.id}
      title={group.name}
      detail={detailOf(group)}
      divider={index < groups.length - 1}
      onPress={() => onOpen(group.id)}
    />
  ));
}

export default function ClassGroupsScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { school } = useAuth();
  const schoolId = school?.id;
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [archivedOpen, setArchivedOpen] = useState(false);

  const fetchGroups = useCallback(async () => {
    if (!schoolId) return;
    const { data, error } = await listClassGroups(schoolId);
    setLoad(
      error === null ? { status: 'ready', groups: data } : { status: 'error', message: error },
    );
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
      <ActivityIndicator color={theme.colors.brand} accessibilityLabel="Carregando as turmas" />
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
            <GroupRows groups={active} onOpen={open} />
          </Card>
        ) : (
          <Text color="inkMuted">Nenhuma turma ainda. Crie a primeira com o botão Nova turma.</Text>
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
            {archivedOpen ? <GroupRows groups={archived} onOpen={open} /> : null}
          </Card>
        ) : null}
      </>
    );
  }

  return (
    <Screen header={<TopBar title="Turmas" />}>
      <Button label="Nova turma" onPress={() => router.push('/turmas/nova')} />
      {content}
    </Screen>
  );
}
