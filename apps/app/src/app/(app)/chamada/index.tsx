import {
  addDays,
  ATTENDANCE_PAST_DAYS,
  CANCEL_FUTURE_DAYS,
  formatHour,
  formatSessionDate,
  formatSessionDateLong,
  schoolToday,
  sortByStartTime,
  sortClassGroups,
  trainingDays,
  weekdayOf,
} from '@futfuture/shared';
import { useFocusEffect, useRouter } from 'expo-router';
import { CalendarX, Layers } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import {
  Button,
  Card,
  EmptyState,
  FilterChips,
  FrameHeader,
  ListRow,
  Screen,
  Skeleton,
  Text,
} from '../../../components';
import { useAuth } from '../../../auth/AuthProvider';
import { FormMessage } from '../../../auth/FormMessage';
import { useAttendanceQueue } from '../../../attendance/AttendanceQueueProvider';
import { listSessions, type SessionSummary } from '../../../attendance/api';
import { readCache, updateCache, type CachedClassGroup } from '../../../attendance/storage';
import { listClassGroups } from '../../../classGroups/api';
import { now } from '../../../lib/clock';
import { useTheme } from '../../../theme';

type Load =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | {
      status: 'ready';
      groups: CachedClassGroup[];
      /** `null` sem internet: não sabemos o que já foi feito. */
      sessions: Map<string, SessionSummary> | null;
    };

const sessionKey = (classGroupId: string, date: string) => `${classGroupId}|${date}`;

/** Chamada: os treinos de hoje e, para outro dia, a turma e um dos últimos 7 dias. */
export default function AttendanceHomeScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { school, session } = useAuth();
  const userId = session?.user.id;
  const { pending, notices, flush, dismissNotice } = useAttendanceQueue();
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [selected, setSelected] = useState<string | null>(null);
  // "Hoje" no fuso da escola, como no banco.
  const today = school ? schoolToday(school.timezone, now()) : null;

  const fetchAll = useCallback(async () => {
    if (!school || !userId || !today) return;
    const [groups, sessions] = await Promise.all([
      listClassGroups(school.id),
      listSessions(
        school.id,
        addDays(today, -ATTENDANCE_PAST_DAYS),
        addDays(today, CANCEL_FUTURE_DAYS),
      ),
    ]);
    if (groups.error === null) {
      const active: CachedClassGroup[] = groups.data
        .filter((group) => group.active)
        .map(({ id, name, weekdays, start_time, end_time }) => ({
          id,
          name,
          weekdays,
          start_time,
          end_time,
        }));
      await updateCache(userId, (cache) => ({ ...cache, classGroups: active }));
      setLoad({
        status: 'ready',
        groups: active,
        sessions:
          sessions.error === null
            ? new Map(sessions.data.map((row) => [sessionKey(row.classGroupId, row.date), row]))
            : null,
      });
      return;
    }
    // Sem internet: as turmas guardadas no aparelho da última vez.
    const cache = await readCache(userId);
    setLoad(
      cache.classGroups.length > 0
        ? { status: 'ready', groups: cache.classGroups, sessions: null }
        : { status: 'error', message: groups.error },
    );
  }, [school, userId, today]);

  useFocusEffect(
    useCallback(() => {
      void fetchAll();
      void flush();
    }, [fetchAll, flush]),
  );

  function retry() {
    setLoad({ status: 'loading' });
    void fetchAll();
  }

  const header = <FrameHeader back={false} title="Chamada" />;

  if (load.status !== 'ready' || !today) {
    return (
      <Screen width="page" top={header}>
        {load.status === 'error' ? (
          <>
            <FormMessage message={load.message} tone="error" />
            <Button label="Tentar de novo" variant="secondary" onPress={retry} />
          </>
        ) : (
          <Card>
            <Skeleton accessibilityLabel="Carregando os treinos" />
          </Card>
        )}
      </Screen>
    );
  }

  const { groups, sessions } = load;
  const pendingKeys = new Set(pending.map((item) => sessionKey(item.classGroupId, item.date)));

  /** O que já aconteceu com o treino, em palavras (nunca só cor). */
  function status(classGroupId: string, date: string): string {
    if (pendingKeys.has(sessionKey(classGroupId, date))) return 'Guardada no celular';
    if (!sessions) return date > today! ? 'Próximo treino' : 'Sem internet para conferir';
    const row = sessions.get(sessionKey(classGroupId, date));
    if (row?.cancelled) return `Cancelado: ${row.cancelReason ?? ''}`;
    if (date > today!) return 'Próximo treino';
    if (row && row.total > 0) return `Feita · ${row.present}/${row.total} presentes`;
    return 'A fazer';
  }

  function open(classGroupId: string, date: string) {
    router.push({ pathname: '/chamada/[classGroupId]/[date]', params: { classGroupId, date } });
  }

  const todayGroups = sortByStartTime(
    groups.filter((group) => group.weekdays.includes(weekdayOf(today))),
  );
  const sortedGroups = sortClassGroups(groups);
  const chosen = sortedGroups.find((group) => group.id === selected) ?? sortedGroups[0];
  const days = chosen ? trainingDays(chosen.weekdays, today) : { past: [], upcoming: [] };
  const pastDays = days.past.filter((date) => date !== today);

  function dayRows(dates: string[], classGroupId: string) {
    return dates.map((date, index) => {
      const detail = status(classGroupId, date);
      return (
        <ListRow
          key={date}
          title={formatSessionDate(date)}
          detail={detail}
          accessibilityLabel={`${formatSessionDateLong(date)}, ${detail}`}
          divider={index < dates.length - 1}
          onPress={() => open(classGroupId, date)}
        />
      );
    });
  }

  return (
    <Screen width="page" top={header}>
      {notices.map((notice) => (
        <Card key={notice.id}>
          <Text color="danger" accessibilityRole="alert">
            {notice.message}
          </Text>
          <Button
            label="Fechar aviso"
            variant="secondary"
            onPress={() => void dismissNotice(notice.id)}
          />
        </Card>
      ))}
      {pending.length > 0 ? (
        <FormMessage
          tone="info"
          message={
            pending.length === 1
              ? 'Uma chamada está guardada no celular. Ela vai ser enviada quando a internet voltar.'
              : `${pending.length} chamadas estão guardadas no celular. Elas vão ser enviadas quando a internet voltar.`
          }
        />
      ) : null}
      {sessions === null ? (
        <FormMessage
          tone="info"
          message="Sem internet. Mostrando as turmas guardadas no celular."
        />
      ) : null}

      {groups.length === 0 ? (
        <EmptyState
          Icon={Layers}
          message="Nenhuma turma ainda. Crie a primeira em Turmas para fazer a chamada."
        />
      ) : (
        <>
          <View style={{ gap: theme.space[3] }}>
            <Text variant="heading" accessibilityRole="header">
              Treinos de hoje · {formatSessionDate(today)}
            </Text>
            {todayGroups.length === 0 ? (
              <EmptyState Icon={CalendarX} message="Nenhum treino hoje." />
            ) : (
              <Card>
                {todayGroups.map((group, index) => {
                  const detail = `${formatHour(group.start_time)} às ${formatHour(group.end_time)} · ${status(group.id, today)}`;
                  return (
                    <ListRow
                      key={group.id}
                      title={group.name}
                      detail={detail}
                      divider={index < todayGroups.length - 1}
                      onPress={() => open(group.id, today)}
                    />
                  );
                })}
              </Card>
            )}
          </View>

          <View style={{ gap: theme.space[3] }}>
            <Text variant="heading" accessibilityRole="header">
              Outro dia
            </Text>
            <FilterChips
              label="Escolher a turma"
              options={sortedGroups.map((group) => ({ value: group.id, label: group.name }))}
              value={chosen?.id ?? ''}
              onChange={setSelected}
            />
            <Text variant="label" color="inkMuted">
              Últimos 7 dias
            </Text>
            {chosen && pastDays.length > 0 ? (
              <Card>{dayRows(pastDays, chosen.id)}</Card>
            ) : (
              <Text color="inkMuted">Nenhum treino desta turma nos últimos 7 dias.</Text>
            )}
            <Text variant="label" color="inkMuted">
              Próximos treinos (para cancelar)
            </Text>
            {chosen && days.upcoming.length > 0 ? (
              <Card>{dayRows(days.upcoming, chosen.id)}</Card>
            ) : (
              <Text color="inkMuted">Nenhum treino desta turma nos próximos 30 dias.</Text>
            )}
          </View>
        </>
      )}
    </Screen>
  );
}
