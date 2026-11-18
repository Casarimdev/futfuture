import {
  ATTENDANCE_SPOKEN,
  guardianAttendanceLine,
  guardianAttendanceSummary,
  guardianAttendanceTitle,
  guardianNoAttendance,
  type GuardianAttendance,
} from '@futfuture/shared';
import { StyleSheet, View } from 'react-native';
import { AttendanceChip, Card, Text } from '../components';
import { useTheme } from '../theme';

/**
 * Presença do mês na página do responsável (tarefa 17, bloco 3): um cartão por filho ativo,
 * com o resumo em texto e uma linha por chamada (dia, turma e o selo com palavra e ícone).
 * Sem a sequência em laranja (ela é das telas do dono e tem regra própria).
 */
export function GuardianAttendanceSection({ attendance }: { attendance: GuardianAttendance }) {
  const theme = useTheme();
  if (attendance.children.length === 0) return null;
  return (
    <View style={{ gap: theme.space[3] }}>
      <Text variant="heading" accessibilityRole="header">
        {guardianAttendanceTitle(attendance.month)}
      </Text>
      {attendance.children.map((child) => (
        <Card
          key={child.id}
          hoverable={false}
          style={{ gap: theme.space[3] }}
          testID={`attendance-${child.id}`}
        >
          <View>
            <Text variant="bodyStrong">{child.firstName}</Text>
            <Text variant="caption" color="inkMuted">
              {child.entries.length > 0
                ? guardianAttendanceSummary(child.entries)
                : guardianNoAttendance(attendance.month)}
            </Text>
          </View>
          {child.entries.map((entry, index) => {
            const line = guardianAttendanceLine(entry);
            return (
              <View
                key={`${entry.date}-${entry.classGroupName}-${index}`}
                accessible
                accessibilityLabel={`${line}: ${ATTENDANCE_SPOKEN[entry.status]}`}
                style={[
                  styles.row,
                  {
                    gap: theme.space[3],
                    paddingTop: theme.space[3],
                    borderTopWidth: theme.line.border,
                    borderColor: theme.colors.border,
                  },
                ]}
              >
                <Text style={styles.grow}>{line}</Text>
                <AttendanceChip status={entry.status} />
              </View>
            );
          })}
        </Card>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  grow: { flex: 1, flexShrink: 1 },
});
