import {
  attendanceRefusalMessage,
  type AttendanceStatus,
  type QueuedAttendance,
} from '@futfuture/shared';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState } from 'react-native';
import { useAuth } from '../auth/AuthProvider';
import { createAttendanceQueue, newQueuedAttendance, type SendOutcome } from './queue';
import {
  readCache,
  readQueue,
  readRefusals,
  updateRefusals,
  type AttendanceCache,
  type StoredRefusal,
} from './storage';

/** De quanto em quanto tempo a fila tenta de novo enquanto houver chamada pendente. */
export const RETRY_INTERVAL_MS = 30_000;

export interface RefusalNotice {
  id: string;
  message: string;
}

interface AttendanceQueueState {
  /** Chamadas guardadas no aparelho, ainda não enviadas. */
  pending: QueuedAttendance[];
  /** Avisos de chamadas da fila recusadas pelo banco, até a pessoa fechar. */
  notices: RefusalNotice[];
  save: (
    classGroupId: string,
    date: string,
    entries: { studentId: string; status: AttendanceStatus }[],
  ) => Promise<SendOutcome>;
  flush: () => Promise<void>;
  dismissNotice: (id: string) => Promise<void>;
}

const AttendanceQueueContext = createContext<AttendanceQueueState | null>(null);

/** Aviso com os nomes da lista guardada (a fila e os avisos só guardam ids). */
function toNotice(refusal: StoredRefusal, cache: AttendanceCache): RefusalNotice {
  const roster = cache.rosters[refusal.classGroupId];
  const names = new Map(roster?.students.map((student) => [student.id, student.name]));
  const classGroupName =
    roster?.classGroupName ??
    cache.classGroups.find((group) => group.id === refusal.classGroupId)?.name ??
    'uma turma';
  return {
    id: refusal.id,
    message: attendanceRefusalMessage({
      classGroupName,
      date: refusal.date,
      code: refusal.code,
      students: refusal.students.map((student) => ({
        name: names.get(student.studentId) ?? 'um aluno',
        code: student.code,
      })),
    }),
  };
}

/**
 * Fila da chamada do usuário logado. Tenta enviar quando monta (o app abriu), quando o app volta
 * para a frente e a cada 30 s enquanto houver pendência; as telas da chamada chamam `flush`
 * quando abrem. Sem biblioteca de rede: quem diz se chegou é a resposta do envio.
 */
export function AttendanceQueueProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const queue = useMemo(() => (userId ? createAttendanceQueue(userId) : null), [userId]);
  const [pending, setPending] = useState<QueuedAttendance[]>([]);
  const [notices, setNotices] = useState<RefusalNotice[]>([]);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const refresh = useCallback(async () => {
    if (!userId) return;
    const [nextPending, refusals, cache] = await Promise.all([
      readQueue(userId),
      readRefusals(userId),
      readCache(userId),
    ]);
    if (!mounted.current) return;
    setPending(nextPending);
    setNotices(refusals.map((refusal) => toNotice(refusal, cache)));
  }, [userId]);

  const flush = useCallback(async () => {
    if (!queue) return;
    await queue.flush();
    await refresh();
  }, [queue, refresh]);

  const save = useCallback<AttendanceQueueState['save']>(
    async (classGroupId, date, entries) => {
      if (!queue) return { kind: 'queued' };
      const outcome = await queue.save(newQueuedAttendance(classGroupId, date, entries));
      await refresh();
      return outcome;
    },
    [queue, refresh],
  );

  const dismissNotice = useCallback(
    async (id: string) => {
      if (!userId) return;
      await updateRefusals(userId, (refusals) => refusals.filter((refusal) => refusal.id !== id));
      await refresh();
    },
    [userId, refresh],
  );

  // Abriu o app (ou entrou na conta): tenta enviar o que ficou.
  useEffect(() => {
    void flush();
  }, [flush]);

  // Voltou para a frente: tenta de novo.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void flush();
    });
    return () => subscription.remove();
  }, [flush]);

  // Enquanto houver pendência, a cada 30 s.
  const hasPending = pending.length > 0;
  useEffect(() => {
    if (!hasPending) return;
    const timer = setInterval(() => void flush(), RETRY_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [hasPending, flush]);

  const value = useMemo<AttendanceQueueState>(
    () => ({ pending, notices, save, flush, dismissNotice }),
    [pending, notices, save, flush, dismissNotice],
  );

  return (
    <AttendanceQueueContext.Provider value={value}>{children}</AttendanceQueueContext.Provider>
  );
}

export function useAttendanceQueue(): AttendanceQueueState {
  const state = useContext(AttendanceQueueContext);
  if (!state) {
    throw new Error('useAttendanceQueue precisa estar dentro do AttendanceQueueProvider.');
  }
  return state;
}
