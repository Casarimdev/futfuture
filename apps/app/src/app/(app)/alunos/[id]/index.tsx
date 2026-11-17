import { formatSchedule, joinPtBr, schoolToday, sortByName } from '@futfuture/shared';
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
  deactivateStudent,
  getStudent,
  listOpenInvoices,
  reactivateStudent,
  removeStudentFromClassGroup,
  updateStudent,
  type OpenInvoice,
  type StudentDetail,
} from '../../../../students/api';
import { GuardianPageCard } from '../../../../students/GuardianPageCard';
import { OpenInvoiceList, openInvoicesMessage } from '../../../../students/OpenInvoiceList';
import { StudentForm } from '../../../../students/StudentForm';
import { useTheme } from '../../../../theme';

type Load =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; student: StudentDetail; groups: ClassGroup[] };

/** Confirmação aberta: inativar (com as cobranças em aberto do aluno), ou tirar da última turma. */
type Confirm =
  | null
  | { kind: 'inactivate'; invoices: OpenInvoice[] }
  | { kind: 'lastClassGroup'; classGroupId: string };

/**
 * Os nomes do texto do link: os mesmos alunos que a página mostra (só os ativos). Aluno inativo
 * sem irmão ativo: o nome dele, para o texto não ficar sem ninguém.
 */
function guardianChildrenNames(
  student: { name: string; active: boolean },
  siblings: readonly { name: string; active: boolean }[],
): string[] {
  const active = [student, ...siblings].filter((child) => child.active).map((child) => child.name);
  return active.length > 0 ? active : [student.name];
}

/** "1 cobrança cancelada", "2 cobranças canceladas". */
function cancelledText(count: number): string {
  return count === 1 ? '1 cobrança cancelada' : `${count} cobranças canceladas`;
}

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
  // Lendo as cobranças em aberto antes de abrir a confirmação de inativar.
  const [checking, setChecking] = useState(false);
  const [done, setDone] = useState<string | null>(null);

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
    setDone(null);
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
  async function reactivate() {
    const result = await reactivateStudent(id);
    if (!result.error) refreshStudentCount();
    return result;
  }

  /**
   * Inativa pela função do banco. `cancelInvoices`: cancela junto as cobranças em aberto
   * (pendentes e atrasadas); `kept`: quantas ficam em aberto quando o dono escolhe manter.
   */
  function inactivate(cancelInvoices: boolean, kept = 0) {
    return run(async () => {
      const result = await deactivateStudent(id, cancelInvoices);
      if (result.error !== null) return result;
      refreshStudentCount();
      const { cancelled } = result.data;
      setDone(
        cancelled > 0
          ? `Aluno inativado. ${cancelledText(cancelled)}.`
          : kept > 0
            ? 'Aluno inativado. As cobranças em aberto continuam no Financeiro.'
            : 'Aluno inativado.',
      );
      return result;
    });
  }

  /**
   * Antes de inativar, lê as cobranças em aberto (só quem vê o financeiro; o RLS também só deixa
   * o dono e o admin). Com cobrança em aberto, a confirmação pede a escolha. `fromLastClassGroup`:
   * o dono já confirmou no cartão da última turma; sem cobrança em aberto, inativa direto.
   */
  async function startInactivate(fromLastClassGroup: boolean) {
    if (busy || checking) return;
    setActionError(null);
    setDone(null);
    let invoices: OpenInvoice[] = [];
    if (viewFinance) {
      setChecking(true);
      const result = await listOpenInvoices(id);
      setChecking(false);
      if (result.error !== null) {
        setActionError(result.error);
        return;
      }
      invoices = result.data;
    }
    if (fromLastClassGroup && invoices.length === 0) {
      await inactivate(false);
      return;
    }
    setConfirm({ kind: 'inactivate', invoices });
  }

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
    const today = schoolToday(school?.timezone ?? 'America/Sao_Paulo');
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
                  {
                    label: 'Inativar aluno',
                    loading: busy || checking,
                    onPress: () => void startInactivate(true),
                  },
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
        {confirm?.kind === 'inactivate' && confirm.invoices.length > 0 ? (
          <ConfirmCard
            title={`Inativar ${student.name}?`}
            message={openInvoicesMessage(confirm.invoices)}
            actions={[
              {
                label: 'Inativar e cancelar as cobranças',
                loading: busy,
                onPress: () => void inactivate(true),
              },
              {
                label: 'Inativar e manter',
                loading: busy,
                onPress: () => void inactivate(false, confirm.invoices.length),
              },
              // "Cancelar" aqui confundiria com cancelar as cobranças.
              { label: 'Não inativar', onPress: () => setConfirm(null) },
            ]}
          >
            <OpenInvoiceList invoices={confirm.invoices} today={today} />
          </ConfirmCard>
        ) : confirm?.kind === 'inactivate' ? (
          <ConfirmCard
            title={`Inativar ${student.name}?`}
            message="O aluno sai de todas as turmas. Para voltar, reative e escolha a turma de novo."
            actions={[
              { label: 'Inativar aluno', loading: busy, onPress: () => void inactivate(false) },
              { label: 'Cancelar', onPress: () => setConfirm(null) },
            ]}
          />
        ) : confirm === null ? (
          // Com outra confirmação aberta (última turma), o cartão já oferece inativar.
          <Button
            label="Inativar aluno"
            variant="secondary"
            loading={checking}
            onPress={() => void startInactivate(false)}
          />
        ) : null}
      </>
    ) : (
      <Button
        label="Reativar aluno"
        variant="secondary"
        loading={busy}
        onPress={() => run(reactivate)}
      />
    );

    const { guardian } = student;
    content = (
      <>
        {done ? (
          // Região viva: o leitor de tela anuncia que o aluno foi inativado (e as cobranças).
          <Text accessibilityLiveRegion="polite" accessibilityRole="alert" testID="action-done">
            {done}
          </Text>
        ) : null}
        {student.active ? null : (
          <Text accessibilityLiveRegion="polite">
            Aluno inativo: não aparece nas turmas nem na chamada.
          </Text>
        )}
        <StudentStreakCard studentId={student.id} />
        {/* O treinador não lê mensalidades: o cartão nem monta (não consulta o banco). */}
        {viewFinance ? <TuitionCard studentId={student.id} studentActive={student.active} /> : null}
        {/* Dono e admin: o link da página do responsável (o treinador nem lê o responsável). */}
        {manageStudents && guardian && school ? (
          <GuardianPageCard
            guardian={guardian}
            childrenNames={guardianChildrenNames(student, guardian.siblings)}
            school={{ name: school.name, timezone: school.timezone }}
          />
        ) : null}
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
