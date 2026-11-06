import {
  attendanceCodeMessage,
  attendanceStreak,
  attendanceRefusalMessage,
  CANCEL_REASON_MAX,
  countPresent,
  formatHour,
  formatSessionDate,
  formatSessionDateLong,
  isCalendarDate,
  schoolToday,
  noStudentsOnDayMessage,
  sessionDayKind,
  sortByName,
  weekdayOf,
  type AttendanceStatus,
} from '@futfuture/shared';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Button, Card, FrameHeader, Screen, Text, TextField } from '../../../../components';
import { useAuth } from '../../../../auth/AuthProvider';
import { FormMessage } from '../../../../auth/FormMessage';
import { useAttendanceQueue } from '../../../../attendance/AttendanceQueueProvider';
import { AttendanceRow } from '../../../../attendance/AttendanceRow';
import {
  cancelSession,
  earliestCurrentEnrollment,
  getAttendanceHistory,
  getRoster,
  getSession,
  openSession,
  uncancelSession,
  type SessionInfo,
} from '../../../../attendance/api';
import { readCache, updateCache, type CachedClassGroup } from '../../../../attendance/storage';
import { CLASS_GROUP_NOT_FOUND_MESSAGE, getClassGroup } from '../../../../classGroups/api';
import { now } from '../../../../lib/clock';
import { useTheme } from '../../../../theme';

const QUEUED_MESSAGE = 'Chamada guardada no celular. Ela vai ser enviada quando a internet voltar.';
const CLOSED_MESSAGE =
  'Só dá para fazer a chamada dos últimos 7 dias e cancelar treinos dos próximos 30 dias.';
const NOT_TRAINING_DAY_MESSAGE = attendanceCodeMessage('not_training_day');
const OFFLINE_MESSAGE =
  'Sem internet. Lista guardada no celular: a chamada vai ser enviada quando a internet voltar.';
const UNKNOWN_SAVED_MESSAGE =
  'Não deu para conferir se esta chamada já foi feita. Se já foi, salvar agora substitui a anterior.';
const NO_CACHE_MESSAGE =
  'Sem internet, e esta turma ainda não foi aberta neste celular. Conecte-se e tente de novo.';

type Ready = {
  status: 'ready';
  group: CachedClassGroup;
  /** `null`: ainda não existe (dia futuro) ou sem internet para saber. */
  session: SessionInfo | null;
  students: { id: string; name: string }[];
  /** Já tem chamada salva no banco (então não dá para cancelar o treino). */
  hasSavedAttendance: boolean;
  /**
   * Sequência de cada aluno antes deste treino. Vazio sem internet ou se a leitura falhar: a
   * chamada segue sem o número.
   */
  streaks: Record<string, number>;
  /** Lista do dia vazia: a matrícula mais antiga dos alunos atuais (`null`: turma sem alunos). */
  earliestStart: string | null;
  offline: boolean;
  /** Sem internet e sem os status do servidor guardados: não sabemos se já houve chamada. */
  savedUnknown: boolean;
};

type Load = { status: 'loading' } | { status: 'error'; message: string } | Ready;

type Message = { tone: 'error' | 'info'; text: string } | null;

/** Chamada de uma turma num dia: lista, placar, salvar e cancelar o treino. */
export default function AttendanceScreen() {
  const theme = useTheme();
  const { school, session: authSession } = useAuth();
  const userId = authSession?.user.id;
  const { pending, save, flush } = useAttendanceQueue();
  const { classGroupId, date } = useLocalSearchParams<{ classGroupId: string; date: string }>();
  const today = school ? schoolToday(school.timezone, now()) : null;
  const kind = today && isCalendarDate(date) ? sessionDayKind(date, today) : 'closed';

  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [statuses, setStatuses] = useState<Record<string, AttendanceStatus>>({});
  const [message, setMessage] = useState<Message>(null);
  const [saving, setSaving] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  // A fila é lida na hora de carregar; mudar depois (a cada salvar) não recarrega a tela.
  const pendingRef = useRef(pending);
  useEffect(() => {
    pendingRef.current = pending;
  }, [pending]);

  const fetchAll = useCallback(async () => {
    if (!userId) return;
    if (kind === 'closed') {
      setLoad({ status: 'error', message: CLOSED_MESSAGE });
      return;
    }
    const cache = await readCache(userId);
    const [groupResult, sessionResult, rosterResult] = await Promise.all([
      getClassGroup(classGroupId),
      kind === 'attendance' ? openSession(classGroupId, date) : getSession(classGroupId, date),
      kind === 'attendance' ? getRoster(classGroupId, date) : Promise.resolve(null),
    ]);
    const queued = pendingRef.current.find(
      (item) => item.classGroupId === classGroupId && item.date === date,
    );

    const offline =
      sessionResult.status === 0 || (rosterResult !== null && rosterResult.status === 0);
    if (offline) {
      // Sem internet: a lista guardada da última vez que a turma abriu neste celular.
      const roster = cache.rosters[classGroupId];
      const group = cache.classGroups.find((row) => row.id === classGroupId);
      if (!roster || !group || kind !== 'attendance') {
        setLoad({ status: 'error', message: NO_CACHE_MESSAGE });
        return;
      }
      const students = sortByName(roster.students);
      // Os status do servidor guardados para este dia e, por cima, o que está na fila. Nunca
      // "todos presentes" por padrão quando já se sabe o que foi salvo.
      const known = roster.date === date && roster.statuses ? roster.statuses : null;
      setStatuses(
        Object.fromEntries(
          students.map((student) => [
            student.id,
            queued?.entries.find((entry) => entry.studentId === student.id)?.status ??
              known?.[student.id] ??
              'present',
          ]),
        ),
      );
      setLoad({
        status: 'ready',
        group,
        session: null,
        students,
        hasSavedAttendance: known ? Object.values(known).some((status) => status !== null) : false,
        streaks: {},
        earliestStart: null,
        offline: true,
        savedUnknown: known === null,
      });
      return;
    }

    if (groupResult.error !== null) {
      setLoad({ status: 'error', message: groupResult.error });
      return;
    }
    const group = groupResult.data;
    if (!group.weekdays.includes(weekdayOf(date))) {
      setLoad({ status: 'error', message: NOT_TRAINING_DAY_MESSAGE });
      return;
    }
    if (sessionResult.error !== null) {
      setLoad({ status: 'error', message: sessionResult.error });
      return;
    }
    if (rosterResult && rosterResult.error !== null) {
      setLoad({ status: 'error', message: rosterResult.error });
      return;
    }

    const roster = rosterResult?.data ?? [];
    const students = sortByName(roster.map(({ id, name }) => ({ id, name })));
    // A chamada guardada no celular é mais nova que a do banco: vale ela.
    setStatuses(
      Object.fromEntries(
        roster.map((student) => [
          student.id,
          queued?.entries.find((entry) => entry.studentId === student.id)?.status ??
            student.status ??
            'present',
        ]),
      ),
    );
    const cachedGroup: CachedClassGroup = {
      id: group.id,
      name: group.name,
      weekdays: group.weekdays,
      start_time: group.start_time,
      end_time: group.end_time,
    };
    // Sequência de antes deste treino: calculada uma vez, não muda enquanto se marca.
    const streaks: Record<string, number> = {};
    if (school && kind === 'attendance' && roster.length > 0) {
      const history = await getAttendanceHistory(school.id, {
        studentIds: roster.map((student) => student.id),
        before: { classGroupId: group.id, date },
      });
      if (history.error === null) {
        const before = { date, startTime: group.start_time, classGroupId: group.id };
        for (const item of history.data) {
          streaks[item.studentId] = attendanceStreak(item.history, { before }).current;
        }
      }
    }
    // Ninguém matriculado no dia: desde quando estão os alunos atuais (ex.: acabou de importar).
    let earliestStart: string | null = null;
    if (kind === 'attendance' && roster.length === 0) {
      const earliest = await earliestCurrentEnrollment(group.id);
      earliestStart = earliest.error === null ? earliest.data : null;
    }
    // Só a lista de hoje fica guardada: a de um dia passado pode ter menos alunos que a atual.
    if (kind === 'attendance' && date === today) {
      await updateCache(userId, (current) => ({
        classGroups: [
          ...current.classGroups.filter((row) => row.id !== group.id),
          ...(group.active ? [cachedGroup] : []),
        ],
        rosters: {
          ...current.rosters,
          [group.id]: {
            classGroupName: group.name,
            students,
            date,
            statuses: Object.fromEntries(roster.map((student) => [student.id, student.status])),
          },
        },
      }));
    }
    setLoad({
      status: 'ready',
      group: cachedGroup,
      session: sessionResult.data,
      students,
      hasSavedAttendance: roster.some((student) => student.status !== null),
      streaks,
      earliestStart,
      offline: false,
      savedUnknown: false,
    });
  }, [userId, school, kind, classGroupId, date, today]);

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

  if (load.status !== 'ready') {
    return (
      <Screen top={<FrameHeader title="Chamada" fallbackHref="/chamada" />}>
        {load.status === 'error' ? (
          <>
            <FormMessage
              message={
                load.message === CLASS_GROUP_NOT_FOUND_MESSAGE
                  ? attendanceCodeMessage('class_group_not_found')
                  : load.message
              }
              tone="error"
            />
            {load.message !== CLOSED_MESSAGE && load.message !== NOT_TRAINING_DAY_MESSAGE ? (
              <Button label="Tentar de novo" variant="secondary" onPress={retry} />
            ) : null}
          </>
        ) : (
          <ActivityIndicator color={theme.colors.brand} accessibilityLabel="Carregando a chamada" />
        )}
      </Screen>
    );
  }

  const ready = load;
  const { group, students } = ready;
  const cancelled = ready.session?.cancelled === true;
  const present = countPresent(students.map((student) => statuses[student.id] ?? 'present'));
  const schedule = `${formatHour(group.start_time)} às ${formatHour(group.end_time)}`;
  const queuedHere = pending.some((item) => item.classGroupId === group.id && item.date === date);
  const canTakeAttendance = kind === 'attendance' && !cancelled && students.length > 0;
  const canCancel = !cancelled && !ready.hasSavedAttendance && !queuedHere && !ready.offline;

  function mark(studentId: string, status: AttendanceStatus) {
    setStatuses((current) => ({ ...current, [studentId]: status }));
    setMessage(null);
  }

  async function handleSave() {
    if (saving) return;
    setSaving(true);
    setMessage(null);
    try {
      const entries = students.map((student) => ({
        studentId: student.id,
        status: statuses[student.id] ?? ('present' as const),
      }));
      const outcome = await save(group.id, date, entries);
      if (outcome.kind === 'queued') {
        setMessage({ tone: 'info', text: QUEUED_MESSAGE });
      } else if (outcome.kind === 'refused') {
        setMessage({ tone: 'error', text: attendanceCodeMessage(outcome.code) });
      } else if (outcome.refused.length > 0) {
        const names = new Map(students.map((student) => [student.id, student.name]));
        setMessage({
          tone: 'error',
          text: attendanceRefusalMessage({
            classGroupName: group.name,
            date,
            students: outcome.refused.map((refused) => ({
              name: names.get(refused.studentId) ?? 'um aluno',
              code: refused.code,
            })),
          }),
        });
        setLoad({ ...ready, hasSavedAttendance: true });
      } else {
        setMessage({ tone: 'info', text: 'Chamada salva.' });
        setLoad({ ...ready, hasSavedAttendance: true });
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleCancel() {
    const trimmed = reason.trim();
    if (trimmed === '' || trimmed.length > CANCEL_REASON_MAX) {
      setReasonError(attendanceCodeMessage('cancel_reason_invalid'));
      return;
    }
    setBusy(true);
    setMessage(null);
    const result = await cancelSession(group.id, date, trimmed);
    setBusy(false);
    if (result.error !== null) {
      setMessage({ tone: 'error', text: result.error });
      return;
    }
    setCancelOpen(false);
    setReason('');
    setLoad({ ...ready, session: result.data });
    setMessage({ tone: 'info', text: 'Treino cancelado.' });
  }

  async function handleUncancel() {
    setBusy(true);
    setMessage(null);
    const result = await uncancelSession(group.id, date);
    setBusy(false);
    if (result.error !== null) {
      setMessage({ tone: 'error', text: result.error });
      return;
    }
    setLoad({ ...ready, session: result.data });
    setMessage({ tone: 'info', text: 'Treino descancelado.' });
  }

  const title = kind === 'attendance' ? 'Chamada' : 'Treino';

  return (
    <Screen
      top={
        <FrameHeader
          eyebrow={`${title} · ${formatSessionDate(date)}`}
          eyebrowAccessibilityLabel={`${title}, ${formatSessionDateLong(date)}`}
          title={group.name}
          displayTitle
          subtitle={schedule}
          fallbackHref="/chamada"
          score={
            canTakeAttendance
              ? {
                  value: present,
                  total: students.length,
                  accessibilityLabel: `${present} de ${students.length} presentes`,
                }
              : undefined
          }
          note={canTakeAttendance ? 'Todos começam presentes. Toque em quem faltou.' : undefined}
        />
      }
      footer={
        canTakeAttendance ? (
          <Button label="Salvar chamada" loading={saving} onPress={() => void handleSave()} />
        ) : undefined
      }
    >
      {ready.offline ? <FormMessage tone="info" message={OFFLINE_MESSAGE} /> : null}
      {ready.savedUnknown && canTakeAttendance ? (
        <FormMessage tone="error" message={UNKNOWN_SAVED_MESSAGE} />
      ) : null}
      {message ? <FormMessage tone={message.tone} message={message.text} /> : null}

      {cancelled ? (
        <Card>
          <Text variant="heading" accessibilityRole="header">
            Treino cancelado
          </Text>
          <Text>Motivo: {ready.session?.cancelReason}</Text>
          <Text color="inkMuted">Treino cancelado não tem chamada.</Text>
          <Button
            label="Descancelar treino"
            variant="secondary"
            loading={busy}
            onPress={() => void handleUncancel()}
          />
        </Card>
      ) : null}

      {kind === 'future' && !cancelled ? (
        <Text color="inkMuted">
          Este treino ainda não aconteceu. A chamada abre no dia; antes disso, dá para cancelar.
        </Text>
      ) : null}

      {canTakeAttendance ? (
        <View style={{ gap: theme.space[2] }}>
          <Text variant="caption" color="inkMuted">
            Segure o nome para falta justificada.
          </Text>
          {students.map((student) => (
            <AttendanceRow
              key={student.id}
              name={student.name}
              status={statuses[student.id] ?? 'present'}
              streak={ready.streaks[student.id]}
              onChange={(status) => mark(student.id, status)}
            />
          ))}
        </View>
      ) : null}

      {kind === 'attendance' && !cancelled && students.length === 0 ? (
        <Text color="inkMuted">{noStudentsOnDayMessage(date, ready.earliestStart)}</Text>
      ) : null}

      {canCancel ? (
        cancelOpen ? (
          <Card>
            <Text variant="heading" accessibilityRole="header">
              Cancelar o treino?
            </Text>
            <Text>Treino cancelado não tem chamada. Dá para descancelar depois.</Text>
            <TextField
              label="Motivo"
              value={reason}
              onChangeText={(next) => {
                setReason(next);
                setReasonError(undefined);
              }}
              error={reasonError}
              maxLength={CANCEL_REASON_MAX}
            />
            <Button
              label="Cancelar o treino"
              variant="secondary"
              loading={busy}
              onPress={() => void handleCancel()}
            />
            <Button
              label="Voltar sem cancelar"
              variant="secondary"
              onPress={() => {
                setCancelOpen(false);
                setReasonError(undefined);
              }}
            />
          </Card>
        ) : (
          <Button label="Cancelar treino" variant="secondary" onPress={() => setCancelOpen(true)} />
        )
      ) : null}

      {!cancelled && kind === 'attendance' && ready.hasSavedAttendance ? (
        <Text variant="caption" color="inkMuted">
          Este treino já tem chamada. Para corrigir, mude e salve de novo.
        </Text>
      ) : null}
    </Screen>
  );
}
