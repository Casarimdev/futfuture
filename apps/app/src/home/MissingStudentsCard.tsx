import { joinPtBr, missedLabel, missingMessage, MISSING_THRESHOLD } from '@futfuture/shared';
import { Smile, TriangleAlert } from 'lucide-react-native';
import { useRef, useState, type ComponentRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { FormMessage } from '../auth/FormMessage';
import { Button, Card, EmptyState, Skeleton, Text } from '../components';
import { useTheme } from '../theme';
import { WhatsAppPanel, type WhatsAppPanelProps } from './WhatsAppPanel';

export interface MissingRow {
  id: string;
  name: string;
  classGroupNames: string[];
  missedCount: number;
}

type MissingState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; rows: MissingRow[] };

/** "3 alunos faltaram aos 2 últimos treinos." */
function missingSummary(count: number): string {
  return count === 1
    ? `1 aluno faltou a ${MISSING_THRESHOLD} ou mais treinos seguidos.`
    : `${count} alunos faltaram a ${MISSING_THRESHOLD} ou mais treinos seguidos.`;
}

/**
 * "Sumidos dos treinos" (regras da tarefa 23, em shared). Owner e admin têm "Mandar mensagem aos
 * pais", que abre a lista com a mensagem pronta de cada um no WhatsApp do próprio dono. O coach
 * vê a lista sem o botão e sem ler telefones.
 */
export function MissingStudentsCard({
  state,
  schoolName,
  canMessage,
  onRetry,
  loadContacts,
}: {
  state: MissingState;
  schoolName: string;
  canMessage: boolean;
  onRetry: () => void;
  loadContacts?: WhatsAppPanelProps['loadContacts'];
}) {
  const theme = useTheme();
  const anchor = useRef<ComponentRef<typeof View>>(null);
  const [open, setOpen] = useState(false);

  let content;
  if (state.status === 'loading') {
    content = <Skeleton accessibilityLabel="Carregando os sumidos" rows={2} />;
  } else if (state.status === 'error') {
    content = (
      <>
        <FormMessage message={state.message} tone="error" />
        <Button
          label="Tentar de novo"
          accessibilityLabel="Tentar carregar os sumidos de novo"
          variant="secondary"
          onPress={onRetry}
        />
      </>
    );
  } else if (state.rows.length === 0) {
    content = <EmptyState Icon={Smile} message="Ninguém sumido dos treinos." />;
  } else {
    const { rows } = state;
    content = (
      <>
        <Text color="inkMuted">
          {missingSummary(rows.length)} Uma mensagem agora costuma trazer de volta.
        </Text>
        <View>
          {rows.map((row, index) => (
            <View
              key={row.id}
              testID={`missing-${row.id}`}
              accessible
              accessibilityLabel={`${row.name}, ${joinPtBr(row.classGroupNames)}, ${missedLabel(row.missedCount)}`}
              style={[
                styles.row,
                { gap: theme.space[3], paddingVertical: theme.space[2] },
                index < rows.length - 1 && {
                  borderBottomWidth: theme.line.border,
                  borderBottomColor: theme.colors.border,
                },
              ]}
            >
              <View style={styles.fill}>
                <Text variant="bodyStrong">{row.name}</Text>
                <Text variant="caption" color="inkMuted">
                  {missedLabel(row.missedCount)}
                </Text>
              </View>
              <Text variant="caption" color="inkMuted">
                {joinPtBr(row.classGroupNames)}
              </Text>
            </View>
          ))}
        </View>
        {canMessage ? (
          <View ref={anchor} collapsable={false}>
            <Button
              label="Mandar mensagem aos pais"
              variant="secondary"
              onPress={() => setOpen(true)}
            />
          </View>
        ) : null}
        {canMessage ? (
          <WhatsAppPanel
            visible={open}
            onClose={() => setOpen(false)}
            anchorRef={anchor}
            title="Sumidos dos treinos"
            action="Mandar mensagem"
            loadContacts={loadContacts}
            items={rows.map((row) => ({
              id: row.id,
              name: row.name,
              detail: missedLabel(row.missedCount),
              message: (guardianName) =>
                missingMessage({ guardianName, schoolName, studentName: row.name }),
            }))}
          />
        ) : null}
      </>
    );
  }

  return (
    <Card testID="missing-students">
      <View style={[styles.row, { gap: theme.space[3] }]}>
        <View
          style={[
            styles.icon,
            {
              width: theme.size.touch,
              height: theme.size.touch,
              borderRadius: theme.radius.md,
              backgroundColor: theme.colors.warningTint,
            },
          ]}
        >
          <TriangleAlert
            color={theme.colors.warning}
            size={theme.size.icon}
            strokeWidth={theme.line.icon}
          />
        </View>
        <Text variant="heading" accessibilityRole="header" style={styles.fill}>
          Sumidos dos treinos
        </Text>
      </View>
      {content}
    </Card>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  icon: { alignItems: 'center', justifyContent: 'center' },
});
