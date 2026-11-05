import {
  joinPtBr,
  missedLabel,
  missingMessage,
  missingStudents,
  whatsAppLink,
  type MissingCandidate,
} from '@futfuture/shared';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Linking, View } from 'react-native';
import { FormMessage } from '../auth/FormMessage';
import type { SchoolSummary } from '../auth/AuthProvider';
import { listClassGroups } from '../classGroups/api';
import { Button, Card, Text } from '../components';
import { getStudentContacts } from '../students/api';
import { useTheme } from '../theme';
import { getAttendanceHistory } from './api';

interface MissingRow {
  id: string;
  name: string;
  classGroupNames: string[];
  missedCount: number;
  /** Link do WhatsApp pronto; `null` para o coach (não lê responsáveis). */
  link: string | null;
}

type Load =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; rows: MissingRow[] };

function MessageButton(props: {
  name: string;
  link: string;
  onOpen: (link: string) => Promise<void>;
}) {
  return (
    <Button
      label="Mandar mensagem"
      accessibilityLabel={`Mandar mensagem para o responsável de ${props.name}`}
      variant="secondary"
      onPress={() => void props.onOpen(props.link)}
    />
  );
}

const OPEN_FAILED_MESSAGE =
  'Não deu para abrir o WhatsApp. Confira se ele está instalado e tente de novo.';

/**
 * "Sumidos dos treinos": alunos ativos que faltaram às 2 últimas chamadas das turmas deles
 * (regras em shared). Owner e admin têm "Mandar mensagem", que abre o WhatsApp do próprio dono
 * com o texto pronto para o responsável. O coach vê a lista sem o botão e sem ler telefones.
 */
export function MissingStudentsCard({ school }: { school: SchoolSummary }) {
  const theme = useTheme();
  const canMessage = school.role === 'owner' || school.role === 'admin';
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [openError, setOpenError] = useState<string | null>(null);

  const fetchMissing = useCallback(async () => {
    const [history, groups] = await Promise.all([
      getAttendanceHistory(school.id),
      listClassGroups(school.id),
    ]);
    if (history.error !== null) {
      setLoad({ status: 'error', message: history.error });
      return;
    }
    if (groups.error !== null) {
      setLoad({ status: 'error', message: groups.error });
      return;
    }
    // Primeiro quem está sumido (sem nome), depois só os nomes (e telefones) desses.
    const candidates: MissingCandidate[] = history.data.map((item) => ({
      id: item.studentId,
      name: '',
      active: true,
      history: item.history,
      recent: item.recent,
    }));
    const ids = missingStudents(candidates).map((item) => item.student.id);
    const contacts = await getStudentContacts(ids, canMessage);
    if (contacts.error !== null) {
      setLoad({ status: 'error', message: contacts.error });
      return;
    }
    const byId = new Map(contacts.data.map((contact) => [contact.id, contact]));
    const named = candidates.flatMap((candidate) => {
      const contact = byId.get(candidate.id);
      return contact ? [{ ...candidate, name: contact.name, active: contact.active, contact }] : [];
    });
    const groupNames = new Map(groups.data.map((group) => [group.id, group.name]));
    setLoad({
      status: 'ready',
      rows: missingStudents(named).map(({ student, classGroupIds, missedCount }) => ({
        id: student.id,
        name: student.name,
        classGroupNames: classGroupIds.flatMap((id) => groupNames.get(id) ?? []),
        missedCount,
        link:
          canMessage && student.contact.guardian
            ? whatsAppLink(
                student.contact.guardian.phone,
                missingMessage({
                  guardianName: student.contact.guardian.name,
                  schoolName: school.name,
                  studentName: student.name,
                }),
              )
            : null,
      })),
    });
  }, [school.id, school.name, canMessage]);

  useFocusEffect(
    useCallback(() => {
      void fetchMissing();
    }, [fetchMissing]),
  );

  async function open(link: string) {
    setOpenError(null);
    try {
      await Linking.openURL(link);
    } catch {
      setOpenError(OPEN_FAILED_MESSAGE);
    }
  }

  let content;
  if (load.status === 'loading') {
    content = (
      <ActivityIndicator color={theme.colors.brand} accessibilityLabel="Carregando os sumidos" />
    );
  } else if (load.status === 'error') {
    content = (
      <>
        <FormMessage message={load.message} tone="error" />
        <Button
          label="Tentar de novo"
          accessibilityLabel="Tentar carregar os sumidos de novo"
          variant="secondary"
          onPress={() => {
            setLoad({ status: 'loading' });
            void fetchMissing();
          }}
        />
      </>
    );
  } else if (load.rows.length === 0) {
    content = <Text color="inkMuted">Ninguém sumido dos treinos.</Text>;
  } else {
    content = (
      <>
        <FormMessage message={openError} tone="error" />
        {load.rows.map((row) => (
          <View key={row.id} testID={`missing-${row.id}`} style={{ gap: theme.space[2] }}>
            <View>
              <Text variant="bodyStrong">{row.name}</Text>
              <Text variant="caption" color="inkMuted">
                {joinPtBr(row.classGroupNames)}
              </Text>
              <Text variant="caption" color="inkMuted">
                {missedLabel(row.missedCount)}
              </Text>
            </View>
            {row.link !== null ? (
              <MessageButton name={row.name} link={row.link} onOpen={open} />
            ) : null}
          </View>
        ))}
      </>
    );
  }

  return (
    <Card>
      <Text variant="heading" accessibilityRole="header">
        Sumidos dos treinos
      </Text>
      {content}
    </Card>
  );
}
