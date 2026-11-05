import {
  attendanceErrorMessage,
  type AttendanceEntry,
  type AttendanceStatus,
  type RecentClassSessions,
} from '@futfuture/shared';
import type { Result } from '../classGroups/api';
import { supabase } from '../lib/supabase';

// Tudo com o token do usuário: o RLS só deixa ver e gravar treinos e chamadas da escola dele.
// O erro vira frase só pelo code e pelo hint.

interface DbError {
  code?: string;
  hint?: string;
}

interface DbResponse {
  data: unknown;
  error: DbError | null;
  status: number;
}

/** Treino como o app usa. */
export interface SessionInfo {
  classGroupId: string;
  date: string;
  cancelled: boolean;
  cancelReason: string | null;
}

interface SessionRow {
  class_group_id: string;
  date: string;
  cancelled: boolean;
  cancel_reason: string | null;
}

function toSession(row: SessionRow): SessionInfo {
  return {
    classGroupId: row.class_group_id,
    date: row.date,
    cancelled: row.cancelled,
    cancelReason: row.cancel_reason,
  };
}

function failure(response: DbResponse): { data: null; error: string } {
  return { data: null, error: attendanceErrorMessage(response.error ?? {}, response.status) };
}

/** Treino com o placar da chamada salva (`present` de `total`; `total` 0 = sem chamada). */
export interface SessionSummary extends SessionInfo {
  present: number;
  total: number;
}

/** Treinos da escola entre duas datas (inclusive), com o placar de cada um. */
export async function listSessions(
  schoolId: string,
  from: string,
  to: string,
): Promise<Result<SessionSummary[]>> {
  const response = await supabase
    .from('sessions')
    .select('class_group_id, date, cancelled, cancel_reason, attendance(status)')
    .eq('school_id', schoolId)
    .gte('date', from)
    .lte('date', to);
  if (response.error) return failure(response);
  const rows = (response.data ?? []) as (SessionRow & {
    attendance: { status: AttendanceStatus }[] | null;
  })[];
  return {
    data: rows.map((row) => ({
      ...toSession(row),
      present: (row.attendance ?? []).filter((a) => a.status === 'present').length,
      total: (row.attendance ?? []).length,
    })),
    error: null,
  };
}

/** Abre (ou lê) o treino da turma no dia. Só de 7 dias atrás até hoje. */
export async function openSession(
  classGroupId: string,
  date: string,
): Promise<Result<SessionInfo> & { status: number }> {
  const response = await supabase.rpc('open_session', {
    p_class_group_id: classGroupId,
    p_date: date,
  });
  if (response.error) return { ...failure(response), status: response.status };
  return { data: toSession(response.data as SessionRow), error: null, status: response.status };
}

/** Lê o treino sem criar (dia futuro: só para cancelar). `null` se ainda não existe. */
export async function getSession(
  classGroupId: string,
  date: string,
): Promise<Result<SessionInfo | null> & { status: number }> {
  const response = await supabase
    .from('sessions')
    .select('class_group_id, date, cancelled, cancel_reason')
    .eq('class_group_id', classGroupId)
    .eq('date', date)
    .maybeSingle();
  if (response.error) return { ...failure(response), status: response.status };
  const row = response.data as SessionRow | null;
  return { data: row ? toSession(row) : null, error: null, status: response.status };
}

export interface RosterStudent {
  id: string;
  name: string;
  /** Status salvo, ou `null` se ainda não houve chamada. */
  status: AttendanceStatus | null;
}

/** Alunos matriculados na turma naquele dia, com o status salvo. Só id e nome. */
export async function getRoster(
  classGroupId: string,
  date: string,
): Promise<Result<RosterStudent[]> & { status: number }> {
  const response = await supabase.rpc('attendance_roster', {
    p_class_group_id: classGroupId,
    p_date: date,
  });
  if (response.error) return { ...failure(response), status: response.status };
  const rows = (response.data ?? []) as {
    student_id: string;
    name: string;
    status: AttendanceStatus | null;
  }[];
  return {
    data: rows.map((row) => ({ id: row.student_id, name: row.name, status: row.status })),
    error: null,
    status: response.status,
  };
}

/**
 * Data da matrícula mais antiga entre os alunos atuais da turma (matrículas abertas), ou `null`
 * se a turma não tem aluno nenhum. Só datas: nada do aluno.
 */
export async function earliestCurrentEnrollment(
  classGroupId: string,
): Promise<Result<string | null>> {
  const response = await supabase
    .from('enrollments')
    .select('start_date')
    .eq('class_group_id', classGroupId)
    .is('end_date', null)
    .order('start_date')
    .limit(1);
  if (response.error) return failure(response);
  const dates = ((response.data ?? []) as { start_date: string }[]).map((row) => row.start_date);
  return { data: dates.length > 0 ? dates.reduce((a, b) => (a < b ? a : b)) : null, error: null };
}

/** Resposta crua do `save_attendance`: a fila decide pelo erro e pelo status HTTP. */
export interface SaveResponse {
  data: { results: { student_id: string; status: 'saved' | 'error'; code?: string }[] } | null;
  error: DbError | null;
  status: number;
}

export async function saveAttendance(
  classGroupId: string,
  date: string,
  entries: { studentId: string; status: AttendanceStatus }[],
): Promise<SaveResponse> {
  try {
    const response = await supabase.rpc('save_attendance', {
      p_class_group_id: classGroupId,
      p_date: date,
      p_entries: entries.map((entry) => ({ student_id: entry.studentId, status: entry.status })),
    });
    return {
      data: (response.data as SaveResponse['data']) ?? null,
      error: response.error ? { code: response.error.code, hint: response.error.hint } : null,
      status: response.status,
    };
  } catch {
    // O cliente normalmente devolve o erro de rede no `error`; se lançar, é rede também.
    return { data: null, error: { code: '' }, status: 0 };
  }
}

export async function cancelSession(
  classGroupId: string,
  date: string,
  reason: string,
): Promise<Result<SessionInfo>> {
  const response = await supabase.rpc('cancel_session', {
    p_class_group_id: classGroupId,
    p_date: date,
    p_reason: reason,
  });
  if (response.error) return failure(response);
  return { data: toSession(response.data as SessionRow), error: null };
}

export async function uncancelSession(
  classGroupId: string,
  date: string,
): Promise<Result<SessionInfo>> {
  const response = await supabase.rpc('uncancel_session', {
    p_class_group_id: classGroupId,
    p_date: date,
  });
  if (response.error) return failure(response);
  return { data: toSession(response.data as SessionRow), error: null };
}

// ---------------------------------------------------------------------------
// Sequência de presença e sumidos (tarefa 23)
// ---------------------------------------------------------------------------

interface HistoryRow {
  date: string;
  class_group_id: string;
  start_time: string;
  status: AttendanceStatus;
}

function toEntry(row: HistoryRow): AttendanceEntry {
  return {
    date: row.date,
    classGroupId: row.class_group_id,
    startTime: row.start_time,
    status: row.status,
  };
}

/** Presenças de um aluno como o `attendance_history` devolve (só o necessário para as contas). */
export interface StudentAttendance {
  studentId: string;
  history: AttendanceEntry[];
  /** As 2 últimas chamadas de cada turma aberta (vazio com `before`). */
  recent: RecentClassSessions[];
}

/**
 * Presenças dos alunos (`studentIds`) ou, sem ids, dos alunos ativos com matrícula aberta na
 * escola. `before`: só o que vem antes desse treino. Só ids, datas e status: nada pessoal.
 */
export async function getAttendanceHistory(
  schoolId: string,
  options: { studentIds?: string[]; before?: { classGroupId: string; date: string } } = {},
): Promise<Result<StudentAttendance[]>> {
  const response = await supabase.rpc('attendance_history', {
    p_school_id: schoolId,
    p_student_ids: options.studentIds ?? null,
    p_before_class_group_id: options.before?.classGroupId ?? null,
    p_before_date: options.before?.date ?? null,
  });
  if (response.error) return failure(response);
  const rows = (response.data ?? []) as {
    student_id: string;
    history: HistoryRow[];
    recent: {
      class_group_id: string;
      sessions: { date: string; status: AttendanceStatus | null }[];
    }[];
  }[];
  return {
    data: rows.map((row) => ({
      studentId: row.student_id,
      history: row.history.map(toEntry),
      recent: row.recent.map((item) => ({
        classGroupId: item.class_group_id,
        sessions: item.sessions,
      })),
    })),
    error: null,
  };
}

/** O histórico inteiro de um aluno (para a maior sequência). */
export async function getStudentHistory(studentId: string): Promise<Result<AttendanceEntry[]>> {
  const response = await supabase.rpc('student_attendance_history', {
    p_student_id: studentId,
  });
  if (response.error) return failure(response);
  return { data: ((response.data ?? []) as HistoryRow[]).map(toEntry), error: null };
}
