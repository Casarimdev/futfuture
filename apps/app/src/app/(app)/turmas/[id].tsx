import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator } from 'react-native';
import { Button, Screen, TopBar } from '../../../components';
import { FormMessage } from '../../../auth/FormMessage';
import {
  getClassGroup,
  setClassGroupActive,
  updateClassGroup,
  type ClassGroup,
} from '../../../classGroups/api';
import { backToList } from '../../../classGroups/backToList';
import { ClassGroupForm } from '../../../classGroups/ClassGroupForm';
import { useTheme } from '../../../theme';

type Load =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; group: ClassGroup };

export default function EditClassGroupScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [archiving, setArchiving] = useState(false);
  const [archiveError, setArchiveError] = useState<string | null>(null);

  // Muda a cada "Tentar de novo" para o efeito buscar outra vez.
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    void getClassGroup(id).then(({ data, error }) => {
      if (!active) return;
      setLoad(
        error === null ? { status: 'ready', group: data } : { status: 'error', message: error },
      );
    });
    return () => {
      active = false;
    };
  }, [id, attempt]);

  function retry() {
    setLoad({ status: 'loading' });
    setAttempt((current) => current + 1);
  }

  async function toggleActive(group: ClassGroup) {
    if (archiving) return;
    setArchiveError(null);
    setArchiving(true);
    try {
      // Arquivar não pede confirmação: dá para reativar depois.
      const { error } = await setClassGroupActive(group.id, !group.active);
      if (error) {
        setArchiveError(error);
        return;
      }
      backToList(router);
    } finally {
      setArchiving(false);
    }
  }

  let content;
  if (load.status === 'loading') {
    content = (
      <ActivityIndicator color={theme.colors.brand} accessibilityLabel="Carregando a turma" />
    );
  } else if (load.status === 'error') {
    content = (
      <>
        <FormMessage message={load.message} tone="error" />
        <Button label="Tentar de novo" variant="secondary" onPress={retry} />
      </>
    );
  } else {
    const { group } = load;
    content = (
      <ClassGroupForm
        initial={group}
        submitLabel="Salvar turma"
        onSubmit={async (data) => {
          const { error } = await updateClassGroup(group.id, data);
          if (error) return error;
          backToList(router);
          return null;
        }}
      >
        <FormMessage message={archiveError} tone="error" />
        <Button
          label={group.active ? 'Arquivar turma' : 'Reativar turma'}
          variant="secondary"
          loading={archiving}
          onPress={() => toggleActive(group)}
        />
      </ClassGroupForm>
    );
  }

  return <Screen header={<TopBar title="Editar turma" fallbackHref="/turmas" />}>{content}</Screen>;
}
