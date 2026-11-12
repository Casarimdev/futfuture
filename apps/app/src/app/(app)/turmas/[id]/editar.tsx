import { archiveWarningMessage } from '@futfuture/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator } from 'react-native';
import { Button, ConfirmCard, FrameHeader, Screen } from '../../../../components';
import { FormMessage } from '../../../../auth/FormMessage';
import {
  archiveClassGroup,
  countActiveStudents,
  getClassGroup,
  reactivateClassGroup,
  updateClassGroup,
  type ClassGroup,
} from '../../../../classGroups/api';
import { ClassGroupForm } from '../../../../classGroups/ClassGroupForm';
import { backTo } from '../../../../lib/backTo';
import { useTheme } from '../../../../theme';
import { RequirePermission } from '../../../../auth/RequirePermission';

type Load =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; group: ClassGroup };

function EditClassGroupScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [busy, setBusy] = useState(false);
  const [archiveError, setArchiveError] = useState<string | null>(null);
  // Turma com alunos: quantos são, para o cartão de aviso. `null`: sem cartão.
  const [warnCount, setWarnCount] = useState<number | null>(null);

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

  const backToGroup = () => backTo(router, { pathname: '/turmas/[id]', params: { id } });

  /** Faz `action` mostrando o carregando; erro fica na tela, sucesso volta para a turma. */
  async function run(action: () => Promise<{ error: string | null }>) {
    if (busy) return;
    setArchiveError(null);
    setBusy(true);
    try {
      const { error } = await action();
      if (error) {
        setArchiveError(error);
        return;
      }
      backToGroup();
    } finally {
      setBusy(false);
    }
  }

  async function startArchive() {
    if (busy) return;
    setArchiveError(null);
    setBusy(true);
    const { data: count, error } = await countActiveStudents(id);
    setBusy(false);
    if (error !== null) {
      setArchiveError(error);
      return;
    }
    // Sem alunos, arquiva direto (dá para reativar depois).
    if (count === 0) {
      await run(() => archiveClassGroup(id));
    } else {
      setWarnCount(count);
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
    let archive;
    if (!group.active) {
      archive = (
        <Button
          label="Reativar turma"
          variant="secondary"
          loading={busy}
          onPress={() => run(() => reactivateClassGroup(group.id))}
        />
      );
    } else if (warnCount !== null) {
      archive = (
        <ConfirmCard
          title="Arquivar a turma?"
          message={archiveWarningMessage(warnCount)}
          actions={[
            {
              label: 'Ver os alunos da turma',
              onPress: () => router.push({ pathname: '/alunos', params: { turma: group.id } }),
            },
            {
              label: 'Arquivar mesmo assim',
              loading: busy,
              onPress: () => run(() => archiveClassGroup(group.id)),
            },
            { label: 'Cancelar', onPress: () => setWarnCount(null) },
          ]}
        />
      );
    } else {
      archive = (
        <Button label="Arquivar turma" variant="secondary" loading={busy} onPress={startArchive} />
      );
    }
    content = (
      <ClassGroupForm
        initial={group}
        submitLabel="Salvar turma"
        onSubmit={async (data) => {
          const { error } = await updateClassGroup(group.id, data);
          if (error) return error;
          backToGroup();
          return null;
        }}
      >
        <FormMessage message={archiveError} tone="error" />
        {archive}
      </ClassGroupForm>
    );
  }

  return (
    <Screen
      top={
        <FrameHeader
          title="Editar turma"
          fallbackHref={{ pathname: '/turmas/[id]', params: { id } }}
        />
      }
    >
      {content}
    </Screen>
  );
}

/** O coach não chega aqui pelo app; por link direto, vê o aviso no lugar do formulário. */
export default function EditClassGroupScreenRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <RequirePermission
      permission="manageClassGroups"
      title="Editar turma"
      action="editar ou arquivar turmas"
      fallbackHref={{ pathname: '/turmas/[id]', params: { id } }}
      fallbackLabel="a turma"
    >
      <EditClassGroupScreen />
    </RequirePermission>
  );
}
