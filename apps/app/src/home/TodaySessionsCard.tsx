import { formatClock, formatHour, formatStudentCount, type TodaySession } from '@futfuture/shared';
import { useRouter } from 'expo-router';
import { Ban, CalendarX } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import type { ClassGroup } from '../classGroups/api';
import { Button, Card, EmptyState, ProgressBar, Tag, Text, TextLink } from '../components';
import { useLayoutMode } from '../frame/useLayoutMode';
import { useTheme } from '../theme';

interface TodaySessionsCardProps {
  sessions: readonly TodaySession<ClassGroup>[];
  today: string;
  /** Alunos com matrícula aberta em cada turma. */
  studentCounts: ReadonlyMap<string, number>;
  /** "Ver semana": leva até os treinos da semana, logo abaixo. */
  onSeeWeek: () => void;
}

/**
 * Treinos de hoje: horário grande, turma e andamento da chamada. O que está acontecendo tem
 * "Agora" (ponto laranja pulsando) e o botão para a chamada.
 */
export function TodaySessionsCard({
  sessions,
  today,
  studentCounts,
  onSeeWeek,
}: TodaySessionsCardProps) {
  const theme = useTheme();
  const router = useRouter();
  const wide = useLayoutMode() === 'wide';

  function open(classGroupId: string) {
    router.push({
      pathname: '/chamada/[classGroupId]/[date]',
      params: { classGroupId, date: today },
    });
  }

  return (
    <Card testID="today-sessions">
      <View style={[styles.row, { gap: theme.space[3] }]}>
        <Text variant="heading" accessibilityRole="header" style={styles.fill}>
          Treinos de hoje
        </Text>
        <TextLink
          label="Ver semana"
          accessibilityLabel="Ver os treinos da semana"
          onPress={onSeeWeek}
        />
      </View>
      {sessions.length === 0 ? (
        <EmptyState
          Icon={CalendarX}
          message="Nenhum treino hoje. A agenda sai dos dias de cada turma."
        />
      ) : (
        sessions.map((session, index) => {
          const { group, timing, cancelled, present, total } = session;
          const done = total > 0;
          const detail = `${formatStudentCount(studentCounts.get(group.id) ?? 0)} · ${formatHour(group.start_time)} às ${formatHour(group.end_time)}`;
          let action;
          if (cancelled) {
            action = <Tag label="Cancelado" Icon={Ban} />;
          } else if (timing === 'now') {
            action = (
              <Button
                label={done ? 'Continuar' : 'Fazer chamada'}
                accessibilityLabel={`${done ? 'Continuar' : 'Fazer'} a chamada do ${group.name}`}
                onPress={() => open(group.id)}
              />
            );
          } else if (done) {
            action = (
              <TextLink
                label="Ver chamada"
                accessibilityLabel={`Ver a chamada do ${group.name}`}
                onPress={() => open(group.id)}
              />
            );
          } else if (timing === 'later') {
            action = <Tag label="Mais tarde" />;
          } else {
            action = (
              <Button
                label="Fazer chamada"
                accessibilityLabel={`Fazer a chamada do ${group.name}`}
                variant="secondary"
                onPress={() => open(group.id)}
              />
            );
          }
          return (
            <View
              key={group.id}
              testID={`today-${group.id}`}
              style={[
                styles.row,
                { gap: theme.space[4], paddingVertical: theme.space[3] },
                !wide && styles.top,
                index < sessions.length - 1 && {
                  borderBottomWidth: theme.line.border,
                  borderBottomColor: theme.colors.border,
                },
              ]}
            >
              <Text variant="displayMd" tabular style={{ minWidth: theme.space[16] }}>
                {formatClock(group.start_time)}
              </Text>
              <View style={[styles.fill, { gap: theme.space[1] }]}>
                <View style={[styles.row, styles.wrap, { gap: theme.space[2] }]}>
                  <Text variant="bodyStrong">{group.name}</Text>
                  {timing === 'now' && !cancelled ? <Tag label="Agora" tone="live" /> : null}
                </View>
                <Text variant="caption" color="inkMuted">
                  {detail}
                </Text>
                {done && !cancelled ? (
                  <View style={{ gap: theme.space[1] }}>
                    <ProgressBar value={present / total} />
                    <Text variant="label">{`Chamada: ${present} de ${total} presentes`}</Text>
                  </View>
                ) : null}
                {/* No celular, a ação vai embaixo: o texto fica com a largura toda. */}
                {wide ? null : <View style={styles.start}>{action}</View>}
              </View>
              {wide ? action : null}
            </View>
          );
        })
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  wrap: { flexWrap: 'wrap' },
  start: { alignSelf: 'flex-start' },
  top: { alignItems: 'flex-start' },
});
