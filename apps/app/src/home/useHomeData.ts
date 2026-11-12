import { addDays, rolePermissions, weekStart } from '@futfuture/shared';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  getAttendanceHistory,
  listSessions,
  type SessionSummary,
  type StudentAttendance,
} from '../attendance/api';
import type { SchoolSummary } from '../auth/AuthProvider';
import { listClassGroups, type ClassGroup } from '../classGroups/api';
import { financeSource, type FinanceSummary } from '../finance/financeSummary';
import { listActiveStudents, type ActiveStudent } from '../students/api';

export type Section<T> =
  { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; data: T };

/** O que o início precisa para os cartões e os treinos de hoje. Nada de telefone aqui. */
export interface HomeCore {
  /** Turmas ativas. */
  groups: ClassGroup[];
  /** A escola já criou alguma turma (mesmo arquivada): primeiro passo feito. */
  hasAnyClassGroup: boolean;
  students: ActiveStudent[];
  /** Treinos de segunda a domingo da semana de hoje, com o placar da chamada. */
  weekSessions: SessionSummary[];
}

export interface HomeData {
  core: Section<HomeCore>;
  /** Presenças (sumidos e sequências): carrega e falha à parte, para não segurar o resto. */
  history: Section<StudentAttendance[]>;
  /** `null`: sem financeiro (coach, ou sem modo demonstração e sem a tarefa 10). */
  finance: FinanceSummary | null;
  retryCore: () => void;
  retryHistory: () => void;
}

/**
 * Lê tudo o que o início mostra, com o token do usuário. Recarrega quando a tela volta a
 * aparecer, sem apagar o que já está na tela enquanto lê de novo.
 */
export function useHomeData(school: SchoolSummary | null, today: string): HomeData {
  const [core, setCore] = useState<Section<HomeCore>>({ status: 'loading' });
  const [history, setHistory] = useState<Section<StudentAttendance[]>>({ status: 'loading' });
  const [finance, setFinance] = useState<FinanceSummary | null>(null);
  const schoolId = school?.id;
  // O coach não vê financeiro (docs/arquitetura.md, papéis).
  const seesFinance = school !== null && rolePermissions(school.role).viewFinance;

  const fetchCore = useCallback(async () => {
    if (!schoolId) return;
    const monday = weekStart(today);
    const [groups, students, sessions] = await Promise.all([
      listClassGroups(schoolId),
      listActiveStudents(schoolId),
      listSessions(schoolId, monday, addDays(monday, 6)),
    ]);
    const error = groups.error ?? students.error ?? sessions.error;
    if (groups.data === null || students.data === null || sessions.data === null) {
      setCore({ status: 'error', message: error ?? '' });
      return;
    }
    setCore({
      status: 'ready',
      data: {
        groups: groups.data.filter((group) => group.active),
        hasAnyClassGroup: groups.data.length > 0,
        students: students.data,
        weekSessions: sessions.data,
      },
    });
    if (!seesFinance) {
      setFinance(null);
      return;
    }
    try {
      setFinance(
        await financeSource()({
          schoolId,
          today,
          activeStudents: students.data.map(({ id, name }) => ({ id, name })),
        }),
      );
    } catch {
      // Financeiro fora do ar não derruba o início: os cartões de dinheiro só não aparecem.
      setFinance(null);
    }
  }, [schoolId, today, seesFinance]);

  const fetchHistory = useCallback(async () => {
    if (!schoolId) return;
    const result = await getAttendanceHistory(schoolId);
    setHistory(
      result.error === null
        ? { status: 'ready', data: result.data }
        : { status: 'error', message: result.error },
    );
  }, [schoolId]);

  useFocusEffect(
    useCallback(() => {
      void fetchCore();
      void fetchHistory();
    }, [fetchCore, fetchHistory]),
  );

  return {
    core,
    history,
    finance,
    retryCore: () => {
      setCore({ status: 'loading' });
      void fetchCore();
    },
    retryHistory: () => {
      setHistory({ status: 'loading' });
      void fetchHistory();
    },
  };
}
