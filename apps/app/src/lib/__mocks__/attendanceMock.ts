// Treinos e chamada em memória para o mock do Supabase (src/lib/__mocks__/supabase.ts).
// Mesmas regras e hints da migração 20261105180000, simplificadas: matriculado = matrícula
// aberta (o mock não simula datas de início) e sem as janelas de dias (a tela já não oferece).

export interface MockError {
  message: string;
  details: string;
  hint: string;
  code: string;
}

export interface MockResult {
  data: unknown;
  error: MockError | null;
  status: number;
}

/** Treino em memória (tabela sessions). */
export interface SessionRow {
  id: string;
  school_id: string;
  class_group_id: string;
  date: string;
  cancelled: boolean;
  cancel_reason: string | null;
}

/** Presença em memória (tabela attendance). */
export interface AttendanceRow {
  session_id: string;
  student_id: string;
  status: 'present' | 'absent' | 'excused';
}

export type AttendanceFailure = 'network' | 'server' | 'expired' | null;

/** O que o mock do Supabase empresta: alunos matriculados e se a turma existe. */
export interface AttendanceWorld {
  enrolledIn: (classGroupId: string) => { id: string; name: string }[];
  classGroupExists: (classGroupId: string) => boolean;
}

const networkError: MockError = {
  message: 'TypeError: Failed to fetch',
  details: '',
  hint: '',
  code: '',
};

function error(code: string, hint = '', status = 400): MockResult {
  return { data: null, error: { message: '', details: '', hint, code }, status };
}

function ok(data: unknown): MockResult {
  return { data, error: null, status: 200 };
}

const FUNCTIONS = [
  'open_session',
  'attendance_roster',
  'save_attendance',
  'cancel_session',
  'uncancel_session',
];

export function createAttendanceMock(world: AttendanceWorld) {
  let sessions: SessionRow[] = [];
  let attendance: AttendanceRow[] = [];
  let failure: AttendanceFailure = null;
  let nextId = 1;

  function failed(): MockResult | null {
    if (failure === 'network') return { data: null, error: networkError, status: 0 };
    if (failure === 'server') return error('XX000', '', 500);
    if (failure === 'expired') return error('PGRST303', '', 401);
    return null;
  }

  function find(classGroupId: string, date: string): SessionRow | undefined {
    return sessions.find((row) => row.class_group_id === classGroupId && row.date === date);
  }

  function ensure(classGroupId: string, date: string): SessionRow {
    const existing = find(classGroupId, date);
    if (existing) return existing;
    const created: SessionRow = {
      id: `treino-${nextId++}`,
      school_id: 'escola-a',
      class_group_id: classGroupId,
      date,
      cancelled: false,
      cancel_reason: null,
    };
    sessions = [...sessions, created];
    return created;
  }

  function update(id: string, patch: Partial<SessionRow>): SessionRow {
    sessions = sessions.map((row) => (row.id === id ? { ...row, ...patch } : row));
    return sessions.find((row) => row.id === id)!;
  }

  return {
    reset() {
      sessions = [];
      attendance = [];
      failure = null;
      nextId = 1;
    },
    fail(mode: AttendanceFailure) {
      failure = mode;
    },
    setSessions(rows: Partial<SessionRow>[]) {
      sessions = rows.map((row) => ({
        id: `treino-${nextId++}`,
        school_id: 'escola-a',
        class_group_id: '',
        date: '',
        cancelled: false,
        cancel_reason: null,
        ...row,
      }));
    },
    getSessions: () => sessions,
    setAttendance(rows: AttendanceRow[]) {
      attendance = rows;
    },
    getAttendance: () => attendance,

    /** Uma função da chamada, ou `null` se `fn` não é dela. */
    rpc(fn: string, args: Record<string, unknown>): MockResult | null {
      if (!FUNCTIONS.includes(fn)) return null;
      const down = failed();
      if (down) return down;
      const classGroupId = String(args.p_class_group_id);
      const date = String(args.p_date);
      if (!world.classGroupExists(classGroupId)) {
        return error('P0002', 'class_group_not_found', 404);
      }
      switch (fn) {
        case 'open_session':
          return ok(ensure(classGroupId, date));
        case 'attendance_roster': {
          const session = find(classGroupId, date);
          return ok(
            world.enrolledIn(classGroupId).map((student) => ({
              student_id: student.id,
              name: student.name,
              status:
                attendance.find(
                  (row) => row.session_id === session?.id && row.student_id === student.id,
                )?.status ?? null,
            })),
          );
        }
        case 'save_attendance': {
          const session = ensure(classGroupId, date);
          if (session.cancelled) return error('P0001', 'session_cancelled');
          const enrolled = new Set(world.enrolledIn(classGroupId).map((student) => student.id));
          const entries = args.p_entries as {
            student_id: string;
            status: AttendanceRow['status'];
          }[];
          const results = entries.map((entry) => {
            if (!enrolled.has(entry.student_id)) {
              return {
                student_id: entry.student_id,
                status: 'error',
                code: 'student_not_enrolled',
              };
            }
            attendance = [
              ...attendance.filter(
                (row) => !(row.session_id === session.id && row.student_id === entry.student_id),
              ),
              { session_id: session.id, student_id: entry.student_id, status: entry.status },
            ];
            return { student_id: entry.student_id, status: 'saved' };
          });
          return ok({ session_id: session.id, results });
        }
        case 'cancel_session': {
          const reason = String(args.p_reason ?? '').trim();
          if (reason === '') return error('22023', 'cancel_reason_invalid');
          const session = ensure(classGroupId, date);
          if (attendance.some((row) => row.session_id === session.id)) {
            return error('P0001', 'session_has_attendance');
          }
          return ok(update(session.id, { cancelled: true, cancel_reason: reason }));
        }
        default: {
          const session = find(classGroupId, date);
          if (!session?.cancelled) return error('P0001', 'session_not_cancelled');
          return ok(update(session.id, { cancelled: false, cancel_reason: null }));
        }
      }
    },

    /** Consulta à tabela sessions, com o embed attendance(status). */
    select(filters: [string, unknown][], ranges: [string, 'gte' | 'lte', string][]): MockResult {
      const down = failed();
      if (down) return down;
      const rows = sessions.filter(
        (row) =>
          filters.every(([column, value]) => row[column as keyof SessionRow] === value) &&
          ranges.every(([column, op, value]) => {
            const current = String(row[column as keyof SessionRow]);
            return op === 'gte' ? current >= value : current <= value;
          }),
      );
      return ok(
        rows.map((row) => ({
          ...row,
          attendance: attendance
            .filter((item) => item.session_id === row.id)
            .map(({ status }) => ({ status })),
        })),
      );
    },
  };
}
