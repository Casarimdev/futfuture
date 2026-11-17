import type { Session } from '@supabase/supabase-js';
import {
  createAttendanceMock,
  type AttendanceFailure,
  type AttendanceRow,
  type SessionRow,
} from './attendanceMock';
import { createTeamMock, type InviteRow, type TeamMemberRow } from './teamMock';

// Mock manual do cliente (jest.mock('../src/lib/supabase')): nada sai para a rede nos testes.
type AuthListener = (event: string, session: Session | null) => void;

let listeners: AuthListener[] = [];
let currentSession: Session | null = null;
type MemberRow = {
  /** Id da linha em school_members. Padrão: "membro-eu". */
  id?: string;
  school_id: string;
  role?: 'owner' | 'admin' | 'coach';
  full_name?: string | null;
  nickname?: string | null;
  schools: { id: string; name: string; city?: string | null } | null;
};

let memberRows: MemberRow[] = [];
let schoolCheckFails = false;

/** Linha de class_groups como o banco devolve (hora com segundos). */
export interface ClassGroupRow {
  id: string;
  school_id: string;
  name: string;
  weekdays: number[];
  start_time: string;
  end_time: string;
  category: string | null;
  capacity: number | null;
  active: boolean;
}

let classGroups: ClassGroupRow[] = [];
let classGroupsFail = false;
let nextClassGroupId = 1;

/** Muda a sessão e avisa quem assina, como o Supabase faz. */
export function mockSetSession(session: Session | null) {
  currentSession = session;
  for (const listener of listeners) listener(session ? 'SIGNED_IN' : 'SIGNED_OUT', session);
}

/** Linhas que a consulta a school_members devolve. */
export function mockSetMemberRows(rows: MemberRow[]) {
  memberRows = rows;
}

/** O usuário é membro desta escola (atalho para mockSetMemberRows), como owner por padrão. */
export function mockSetSchool(
  school: { id: string; name: string; city?: string | null } | null,
  role: 'owner' | 'admin' | 'coach' = 'owner',
) {
  memberRows = school ? [{ school_id: school.id, role, schools: school }] : [];
}

/** `true`: a consulta a school_members falha como sem internet (status 0). */
export function mockFailSchoolCheck(fails = true) {
  schoolCheckFails = fails;
}

/** Turmas que a tabela class_groups tem (o RLS já filtrado: só as da escola do usuário). */
export function mockSetClassGroups(rows: Partial<ClassGroupRow>[]) {
  classGroups = rows.map((row) => classGroupRow(row));
}

/** O que a tabela class_groups tem agora (para conferir o que a tela gravou). */
export function mockGetClassGroups(): ClassGroupRow[] {
  return classGroups;
}

/** `true`: toda consulta a class_groups falha como sem internet (status 0). */
export function mockFailClassGroups(fails = true) {
  classGroupsFail = fails;
}

/** Turma fictícia com os campos obrigatórios; `row` troca o que o teste precisar. */
export function classGroupRow(row: Partial<ClassGroupRow> = {}): ClassGroupRow {
  return {
    id: `turma-${nextClassGroupId++}`,
    school_id: 'escola-a',
    name: 'Sub-9',
    weekdays: [1, 3],
    start_time: '18:00:00',
    end_time: '19:00:00',
    category: null,
    capacity: null,
    active: true,
    ...row,
  };
}

export interface GuardianRow {
  id: string;
  school_id: string;
  name: string;
  phone: string;
  email: string | null;
  document: string | null;
}

export interface StudentRow {
  id: string;
  school_id: string;
  name: string;
  birth_date: string | null;
  document: string | null;
  active: boolean;
  guardian_id: string;
  created_at: string;
}

export interface EnrollmentRow {
  id: string;
  school_id: string;
  student_id: string;
  class_group_id: string;
  /** Início da matrícula. Padrão no mock: bem antes dos dias dos testes. */
  start_date: string;
  end_date: string | null;
}

/** Versão de mensalidade (tuition_plans), como o banco devolve. */
export interface TuitionPlanRow {
  id: string;
  school_id: string;
  student_id: string;
  start_month: string;
  amount_cents: number;
  due_day: number;
  discount_percent: number;
  discount_reason: 'sibling' | 'scholarship' | 'other' | null;
}

/** Cobrança (invoices), como o banco devolve. */
export interface InvoiceRow {
  id: string;
  school_id: string;
  student_id: string;
  /** Padrão: o responsável atual do aluno. */
  guardian_id: string | null;
  reference_month: string;
  due_date: string;
  amount_cents: number;
  status: 'pending' | 'overdue' | 'paid' | 'paid_manual' | 'cancelled';
  method: 'pix_automatic' | 'pix' | 'manual' | null;
  paid_at: string | null;
  paid_amount_cents: number | null;
  cancelled_at: string | null;
}

let tuitionPlans: TuitionPlanRow[] = [];
let invoices: InvoiceRow[] = [];
/** Linhas de notification_failures (tarefa 14), como a função devolve. */
let notificationFailures: Record<string, unknown>[] = [];

/** Painel "quem não recebeu": só dono e admin leem (o coach recebe 42501, como no banco). */
export function mockSetNotificationFailures(rows: Record<string, unknown>[]) {
  notificationFailures = rows;
}

/** Mensalidades da escola. Como no RLS, só o dono e o admin leem; o coach recebe lista vazia. */
export function mockSetTuitionPlans(rows: Partial<TuitionPlanRow>[]) {
  tuitionPlans = rows.map((row, index) => ({
    id: `plano-${index + 1}`,
    school_id: 'escola-a',
    student_id: 'aluno-1',
    start_month: '2026-11-01',
    amount_cents: 15000,
    due_day: 10,
    discount_percent: 0,
    discount_reason: null,
    ...row,
  }));
}

export function mockSetInvoices(rows: Partial<InvoiceRow>[]) {
  invoices = rows.map((row, index) => ({
    id: `cobranca-${index + 1}`,
    school_id: 'escola-a',
    student_id: 'aluno-1',
    guardian_id: null,
    reference_month: '2026-11-01',
    due_date: '2026-11-10',
    amount_cents: 15000,
    status: 'pending' as const,
    method: null,
    paid_at: null,
    paid_amount_cents: null,
    cancelled_at: null,
    ...row,
  }));
}

export function mockGetInvoices(): InvoiceRow[] {
  return invoices;
}

/** O papel do usuário na escola (para imitar o RLS das tabelas de dinheiro). */
function seesFinance(): boolean {
  const role = memberRows[0]?.role ?? 'owner';
  return role === 'owner' || role === 'admin';
}

/** Cor e escudo da escola do usuário (tabela schools). */
let schoolBrand: { brand_color: string | null; logo_path: string | null } = {
  brand_color: null,
  logo_path: null,
};
let guardians: GuardianRow[] = [];
let students: StudentRow[] = [];
let enrollments: EnrollmentRow[] = [];
let guardiansHidden = false;
let studentsFail = false;
let nextStudentId = 1;

interface GuardianSpec {
  name: string;
  phone: string;
  email?: string | null;
  document?: string | null;
}

/** Aluno fictício para mockSetStudents. O responsável é criado (ou reaproveitado) pelo telefone. */
export interface StudentSpec {
  id?: string;
  name: string;
  active?: boolean;
  birth_date?: string | null;
  document?: string | null;
  guardian?: GuardianSpec;
  /** Turmas com matrícula aberta. */
  classGroupIds?: string[];
  /** Quando o aluno foi cadastrado (timestamptz). Padrão: fevereiro, longe do mês dos testes. */
  created_at?: string;
}

function upsertGuardian(schoolId: string, spec: GuardianSpec): GuardianRow {
  const existing = guardians.find((row) => row.school_id === schoolId && row.phone === spec.phone);
  if (existing) return existing;
  const created: GuardianRow = {
    id: 'resp-' + nextStudentId++,
    school_id: schoolId,
    name: spec.name,
    phone: spec.phone,
    email: spec.email ?? null,
    document: spec.document ?? null,
  };
  guardians = [...guardians, created];
  return created;
}

function openEnrollment(studentId: string, classGroupId: string) {
  enrollments = [
    ...enrollments,
    {
      id: 'mat-' + nextStudentId++,
      school_id: 'escola-a',
      student_id: studentId,
      class_group_id: classGroupId,
      start_date: DEFAULT_START_DATE,
      end_date: null,
    },
  ];
}

const TODAY = '2026-11-04';
const DEFAULT_START_DATE = '2026-02-02';

function closeEnrollments(match: (row: EnrollmentRow) => boolean): number {
  let closed = 0;
  enrollments = enrollments.map((row) => {
    if (row.end_date === null && match(row)) {
      closed++;
      return { ...row, end_date: TODAY };
    }
    return row;
  });
  return closed;
}

/** Alunos da escola (com responsáveis e matrículas abertas), como o RLS do owner deixa ver. */
export function mockSetStudents(specs: StudentSpec[]) {
  guardians = [];
  students = [];
  enrollments = [];
  for (const spec of specs) {
    const guardian = upsertGuardian(
      'escola-a',
      spec.guardian ?? {
        name: 'Responsável de ' + spec.name,
        phone: '+551299' + String(nextStudentId).padStart(7, '0'),
      },
    );
    const student: StudentRow = {
      id: spec.id ?? 'aluno-' + nextStudentId++,
      school_id: 'escola-a',
      name: spec.name,
      birth_date: spec.birth_date ?? null,
      document: spec.document ?? null,
      active: spec.active ?? true,
      guardian_id: guardian.id,
      created_at: spec.created_at ?? '2026-02-02T12:00:00Z',
    };
    students = [...students, student];
    for (const classGroupId of spec.classGroupIds ?? []) openEnrollment(student.id, classGroupId);
  }
}

export function mockGetStudents(): StudentRow[] {
  return students;
}

export function mockGetGuardians(): GuardianRow[] {
  return guardians;
}

export function mockGetEnrollments(): EnrollmentRow[] {
  return enrollments;
}

/** Ids das turmas com matrícula aberta do aluno, em ordem. */
export function mockOpenClassGroupIds(studentId: string): string[] {
  return enrollments
    .filter((row) => row.student_id === studentId && row.end_date === null)
    .map((row) => row.class_group_id)
    .sort();
}

/**
 * `true`: o usuário não vê os responsáveis nem os dados pessoais dos alunos (como o coach pelo
 * RLS): o responsável embutido vem `null` e os dados pessoais, lista vazia.
 */
export function mockHideGuardians(hidden = true) {
  guardiansHidden = hidden;
}

/** `true`: toda consulta e função de alunos falha como sem internet (status 0). */
export function mockFailStudents(fails = true) {
  studentsFail = fails;
}

/** Erro que o cliente devolve quando a requisição não chega ao servidor. */
export const networkError = {
  message: 'TypeError: Failed to fetch',
  details: '',
  hint: '',
  code: '',
};

export function mockSession(email = 'dono@escolinha.test'): Session {
  return {
    access_token: 'token-de-teste',
    refresh_token: 'refresh-de-teste',
    expires_in: 3600,
    token_type: 'bearer',
    user: {
      id: '00000000-0000-4000-8000-000000000001',
      email,
      aud: 'authenticated',
      app_metadata: {},
      user_metadata: {},
      created_at: '2026-11-04T12:00:00Z',
    },
  };
}

// Treinos e chamada (tarefa 15): alunos com matrícula aberta na turma.
const attendanceMock = createAttendanceMock({
  // Mesma regra da enrollment_covers: start_date <= dia e (end_date nula ou depois do dia).
  enrolledIn: (classGroupId, date) => {
    const ids = new Set(
      enrollments
        .filter(
          (row) =>
            row.class_group_id === classGroupId &&
            row.start_date <= date &&
            (row.end_date === null || row.end_date > date),
        )
        .map((row) => row.student_id),
    );
    return students.filter((row) => ids.has(row.id));
  },
  classGroupExists: (classGroupId) => classGroupActive(classGroupId) !== null,
});

/**
 * Faz as funções da chamada e a tabela sessions falharem: `network` (status 0, sem internet),
 * `server` (500) ou `expired` (401, sessão expirada). `null` volta ao normal.
 */
export function mockFailAttendance(mode: AttendanceFailure = 'network') {
  attendanceMock.fail(mode);
}

export function mockSetSessions(rows: Partial<SessionRow>[]) {
  attendanceMock.setSessions(rows);
}

export function mockGetSessions(): SessionRow[] {
  return attendanceMock.getSessions();
}

export function mockSetAttendance(rows: AttendanceRow[]) {
  attendanceMock.setAttendance(rows);
}

export function mockGetAttendance(): AttendanceRow[] {
  return attendanceMock.getAttendance();
}

const teamMock = createTeamMock({
  getRole: () => memberRows[0]?.role ?? null,
  getSchoolId: () => memberRows[0]?.school_id ?? null,
  signedIn: () => currentSession !== null,
  onAccept: (school, role, names) => {
    memberRows = [{ id: 'membro-eu', school_id: school.id, role, schools: school, ...names }];
  },
  getSelf: () => {
    const row = memberRows[0];
    if (!row) return null;
    return {
      id: row.id ?? 'membro-eu',
      full_name: row.full_name ?? null,
      nickname: row.nickname ?? null,
    };
  },
  onSelfName: (names) => {
    memberRows = memberRows.map((row, index) => (index === 0 ? { ...row, ...names } : row));
  },
});

/** A linha do próprio usuário em school_members, como "Meus dados" lê. */
export function mockGetSelfMember() {
  return teamMock.getSelf();
}

/** Membros que o list_school_members devolve (só para o owner). */
export function mockSetTeamMembers(rows: TeamMemberRow[]) {
  teamMock.setMembers(rows);
}

export function mockGetTeamMembers(): TeamMemberRow[] {
  return teamMock.getMembers();
}

/** Convites da escola (com o token, só no mock). */
export function mockSetInvites(rows: InviteRow[]) {
  teamMock.setInvites(rows);
}

export function mockGetInvites(): InviteRow[] {
  return teamMock.getInvites();
}

/** `true`: toda leitura e gravação da equipe falha como sem internet (status 0). */
export function mockFailTeam(fails = true) {
  teamMock.fail(fails);
}

export function mockReset() {
  attendanceMock.reset();
  teamMock.reset();
  listeners = [];
  currentSession = null;
  memberRows = [];
  schoolBrand = { brand_color: null, logo_path: null };
  schoolCheckFails = false;
  classGroups = [];
  classGroupsFail = false;
  nextClassGroupId = 1;
  guardians = [];
  students = [];
  enrollments = [];
  guardiansHidden = false;
  studentsFail = false;
  historyFails = false;
  tuitionPlans = [];
  invoices = [];
  notificationFailures = [];
  selects = [];
  nextStudentId = 1;
  for (const fn of Object.values(supabase.auth)) {
    if (jest.isMockFunction(fn)) fn.mockClear();
  }
  supabase.from.mockClear();
  supabase.rpc.mockReset();
  supabase.rpc.mockImplementation(rpcImplementation);
}

const ok = { data: {}, error: null };

interface QueryResult {
  data: unknown;
  error: typeof networkError | null;
  status: number;
  count?: number | null;
}

function studentWithEmbeds(student: StudentRow) {
  const guardian = guardians.find((row) => row.id === student.guardian_id);
  // No banco, data de nascimento e CPF ficam em student_personal_data (só owner e admin leem).
  // FK composta: o PostgREST embute como lista, vazia quando não há linha ou o RLS esconde.
  const { birth_date, document, ...ownColumns } = student;
  const hasPersonal = birth_date !== null || document !== null;
  return {
    ...ownColumns,
    personal: guardiansHidden || !hasPersonal ? [] : [{ birth_date, document }],
    guardian:
      guardiansHidden || !guardian
        ? null
        : {
            ...guardian,
            students: students
              .filter((row) => row.guardian_id === guardian.id)
              .map(({ id, name, active }) => ({ id, name, active })),
          },
    // Embed das mensalidades (importação dos valores): vazio para quem não vê o financeiro.
    plans: seesFinance()
      ? tuitionPlans
          .filter((row) => row.student_id === student.id)
          .map(({ start_month, amount_cents }) => ({ start_month, amount_cents }))
      : [],
    // O app filtra enrollments.end_date = null: só as abertas vêm.
    enrollments: enrollments
      .filter((row) => row.student_id === student.id && row.end_date === null)
      .map(({ class_group_id, end_date }) => ({ class_group_id, end_date })),
  };
}

/** Consultas a students, guardians e enrollments (o que as telas de alunos usam). */
function runStudentTables(
  table: string,
  op: 'select' | 'insert' | 'update',
  payload: Record<string, unknown>,
  filters: [string, unknown][],
  head: boolean,
): QueryResult {
  if (studentsFail) return { data: null, error: networkError, status: 0 };
  // Filtros de embed (ex.: enrollments.end_date) já valem em studentWithEmbeds.
  const own = filters.filter(([column]) => !column.includes('.'));
  const matches = (row: object) =>
    own.every(([column, value]) => {
      const current = (row as Record<string, unknown>)[column];
      return value instanceof InList ? value.values.includes(current) : current === value;
    });
  if (table === 'students') {
    if (op === 'update') {
      students = students.map((row) => {
        if (!matches(row)) return row;
        const next = { ...row, ...payload } as StudentRow;
        if (row.active && !next.active) closeEnrollments((e) => e.student_id === row.id);
        return next;
      });
      return { data: null, error: null, status: 204 };
    }
    if (head)
      return { data: null, count: students.filter(matches).length, error: null, status: 200 };
    return { data: students.filter(matches).map(studentWithEmbeds), error: null, status: 200 };
  }
  if (table === 'guardians') {
    const rows = guardiansHidden ? [] : guardians.filter(matches);
    return {
      data: rows.map((g) => ({
        ...g,
        students: students
          .filter((s) => s.guardian_id === g.id)
          .map(({ id, name }) => ({ id, name })),
      })),
      error: null,
      status: 200,
    };
  }
  const rows = enrollments.filter(matches);
  return head
    ? { data: null, count: rows.length, error: null, status: 200 }
    : { data: rows, error: null, status: 200 };
}

/** Filtro `.in(coluna, valores)`. */
class InList {
  constructor(readonly values: unknown[]) {}
}

/** "18:00" → "18:00:00", como o Postgres devolve uma coluna time. */
function withSeconds(value: unknown): unknown {
  return typeof value === 'string' && /^\d{2}:\d{2}$/.test(value) ? `${value}:00` : value;
}

function normalize(row: Record<string, unknown>): Partial<ClassGroupRow> {
  const next = { ...row };
  if ('start_time' in next) next.start_time = withSeconds(next.start_time);
  if ('end_time' in next) next.end_time = withSeconds(next.end_time);
  return next as Partial<ClassGroupRow>;
}

/**
 * Construtor de consulta falso, com só o que o app usa: select, insert, update, eq, is, in, order,
 * limit, single, maybeSingle e await direto.
 */
function query(table: string) {
  let op: 'select' | 'insert' | 'update' | 'delete' = 'select';
  let payload: Record<string, unknown> = {};
  const filters: [string, unknown][] = [];
  const ranges: [string, 'gte' | 'lte' | 'gt', string][] = [];
  let head = false;

  function run(mode: 'many' | 'single' | 'maybe'): Promise<QueryResult> {
    if (table === 'sessions') {
      // Os treinos só usam gte e lte.
      const dateRanges = ranges.filter(
        (range): range is [string, 'gte' | 'lte', string] => range[1] !== 'gt',
      );
      const result = attendanceMock.select(filters, dateRanges) as QueryResult;
      if (mode === 'many' || !Array.isArray(result.data)) return Promise.resolve(result);
      return Promise.resolve({ ...result, data: result.data[0] ?? null });
    }
    if (
      (table === 'students' || table === 'guardians' || table === 'enrollments') &&
      op !== 'delete'
    ) {
      const result = runStudentTables(table, op, payload, filters, head);
      if (mode === 'many' || !Array.isArray(result.data)) return Promise.resolve(result);
      return Promise.resolve({ ...result, data: result.data[0] ?? null });
    }
    if (table === 'tuition_plans' || table === 'invoices') {
      const source: object[] = table === 'tuition_plans' ? tuitionPlans : invoices;
      const rows = seesFinance()
        ? source
            .filter((row) =>
              filters.every(([column, value]) => {
                const cell = (row as Record<string, unknown>)[column];
                return value instanceof InList ? value.values.includes(cell) : cell === value;
              }),
            )
            .sort((a, b) =>
              String((a as TuitionPlanRow).start_month ?? '').localeCompare(
                String((b as TuitionPlanRow).start_month ?? ''),
              ),
            )
        : [];
      if (head)
        return Promise.resolve({ data: null, count: rows.length, error: null, status: 200 });
      const data = mode === 'many' ? rows : (rows[0] ?? null);
      return Promise.resolve({ data, error: null, status: 200 });
    }
    if (table === 'school_invites') {
      return Promise.resolve(teamMock.selectInvites(filters, ranges) as QueryResult);
    }
    if (table === 'schools') {
      // Cor e escudo da escola (Configurações, tarefa 17): só o owner atualiza (RLS).
      if (op === 'update') {
        if (memberRows[0]?.role !== 'owner') {
          return Promise.resolve({
            data: null,
            error: { ...networkError, code: '42501', message: 'permission denied' },
            status: 403,
          });
        }
        schoolBrand = { ...schoolBrand, ...(payload as Partial<typeof schoolBrand>) };
      }
      const row = { id: memberRows[0]?.school_id ?? 'escola', ...schoolBrand };
      return Promise.resolve({ data: mode === 'many' ? [row] : row, error: null, status: 200 });
    }
    if (table === 'school_members' && (op === 'update' || op === 'delete')) {
      return Promise.resolve(teamMock.writeMember(op, payload, filters) as QueryResult);
    }
    if (table === 'school_members') {
      if (schoolCheckFails) return Promise.resolve({ data: null, error: networkError, status: 0 });
      const rows = memberRows.map((row) => ({
        id: 'membro-eu',
        full_name: null,
        nickname: null,
        ...row,
      }));
      return Promise.resolve({
        data: mode === 'many' ? rows : (rows[0] ?? null),
        error: null,
        status: 200,
      });
    }
    if (classGroupsFail) {
      return Promise.resolve({ data: null, error: networkError, status: 0 });
    }
    const matches = (row: ClassGroupRow) =>
      filters.every(([column, value]) => row[column as keyof ClassGroupRow] === value);
    let rows: ClassGroupRow[];
    if (op === 'insert') {
      const created = classGroupRow(normalize(payload));
      classGroups = [...classGroups, created];
      rows = [created];
    } else if (op === 'update') {
      const patch = normalize(payload);
      classGroups = classGroups.map((row) => (matches(row) ? { ...row, ...patch } : row));
      rows = classGroups.filter(matches);
    } else {
      rows = classGroups.filter(matches);
    }
    const data = mode === 'many' ? rows : (rows[0] ?? null);
    return Promise.resolve({ data, error: null, status: 200 });
  }

  const builder = {
    select: (columns?: string, options?: { head?: boolean }) => {
      selects.push([table, columns ?? '*']);
      head = options?.head ?? false;
      return builder;
    },
    insert: (row: Record<string, unknown>) => {
      op = 'insert';
      payload = row;
      return builder;
    },
    update: (patch: Record<string, unknown>) => {
      op = 'update';
      payload = patch;
      return builder;
    },
    delete: () => {
      op = 'delete';
      return builder;
    },
    eq: (column: string, value: unknown) => {
      filters.push([column, value]);
      return builder;
    },
    is: (column: string, value: unknown) => {
      filters.push([column, value]);
      return builder;
    },
    in: (column: string, values: unknown[]) => {
      filters.push([column, new InList(values)]);
      return builder;
    },
    gte: (column: string, value: string) => {
      ranges.push([column, 'gte', value]);
      return builder;
    },
    lte: (column: string, value: string) => {
      ranges.push([column, 'lte', value]);
      return builder;
    },
    gt: (column: string, value: string) => {
      ranges.push([column, 'gt', value]);
      return builder;
    },
    order: () => builder,
    limit: () => run('many'),
    single: () => run('single'),
    maybeSingle: () => run('maybe'),
    then: <T>(resolve: (result: QueryResult) => T, reject?: (reason: unknown) => T) =>
      run('many').then(resolve, reject),
  };
  return builder;
}

type RpcError = { message: string; details: string; hint: string; code: string };

function rpcError(code: string, hint = ''): RpcResult {
  return { data: null, error: { message: '', details: '', hint, code }, status: 400 };
}

function rpcOk(data: unknown): RpcResult {
  return { data, error: null, status: 200 };
}

function optional(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function classGroupActive(id: string): boolean | null {
  const group = classGroups.find((row) => row.id === id);
  return group ? group.active : null;
}

/** Abre a matrícula com as mesmas regras do banco; devolve o erro, ou `null` se abriu. */
function enroll(studentId: string, classGroupId: string): RpcResult | null {
  const student = students.find((row) => row.id === studentId);
  if (!student) return rpcError('P0002', 'student_not_found');
  if (!student.active) return rpcError('P0001', 'student_inactive');
  const active = classGroupActive(classGroupId);
  if (active === null) return rpcError('23503');
  if (!active) return rpcError('P0001', 'class_group_archived');
  if (mockOpenClassGroupIds(studentId).includes(classGroupId)) {
    return rpcError('P0001', 'already_enrolled');
  }
  openEnrollment(studentId, classGroupId);
  return null;
}

/** Colunas pedidas em cada select (tabela e colunas), para conferir o que a tela lê. */
let selects: [string, string][] = [];

export function mockGetSelects(): [string, string][] {
  return selects;
}

/** `true`: as leituras do histórico de presença falham como sem internet (status 0). */
let historyFails = false;

export function mockFailHistory(fails = true) {
  historyFails = fails;
}

interface HistoryRow {
  date: string;
  class_group_id: string;
  start_time: string;
  status: AttendanceRow['status'];
}

/** Presenças de um aluno em ordem (dia, horário da turma, turma), como o banco devolve. */
function historyOf(studentId: string): HistoryRow[] {
  const sessions = attendanceMock.getSessions();
  return attendanceMock
    .getAttendance()
    .filter((row) => row.student_id === studentId)
    .map((row) => {
      const session = sessions.find((item) => item.id === row.session_id)!;
      const group = classGroups.find((item) => item.id === session.class_group_id);
      return {
        date: session.date,
        class_group_id: session.class_group_id,
        start_time: group?.start_time ?? '00:00:00',
        status: row.status,
      };
    })
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        a.start_time.localeCompare(b.start_time) ||
        a.class_group_id.localeCompare(b.class_group_id),
    );
}

/**
 * attendance_history e student_attendance_history (migração 20261105210000), simplificados: o
 * modo lista devolve o histórico inteiro (o corte na última falta é só para pesar menos, e as
 * regras de shared dão o mesmo resultado).
 */
function attendanceHistory(fn: string, args: Record<string, unknown>): RpcResult {
  if (historyFails) return { data: null, error: networkError, status: 0 };
  if (fn === 'student_attendance_history') {
    const studentId = String(args.p_student_id);
    if (!students.some((row) => row.id === studentId)) {
      return rpcError('P0002', 'student_not_found');
    }
    return rpcOk(historyOf(studentId));
  }
  const ids = args.p_student_ids as string[] | null;
  const chosen = ids
    ? students.filter((row) => ids.includes(row.id))
    : students.filter((row) => row.active && mockOpenClassGroupIds(row.id).length > 0);
  const beforeGroup = args.p_before_class_group_id as string | null;
  const beforeDate = args.p_before_date as string | null;
  const beforeStart = classGroups.find((row) => row.id === beforeGroup)?.start_time ?? '';
  const isBefore = (row: HistoryRow) =>
    beforeDate === null ||
    row.date < beforeDate ||
    (row.date === beforeDate &&
      (row.start_time < beforeStart ||
        (row.start_time === beforeStart && row.class_group_id < String(beforeGroup))));
  const sessions = attendanceMock.getSessions();
  const attendance = attendanceMock.getAttendance();
  return rpcOk(
    chosen.map((student) => ({
      student_id: student.id,
      history: historyOf(student.id).filter(isBefore),
      recent:
        beforeDate !== null
          ? []
          : mockOpenClassGroupIds(student.id).map((classGroupId) => ({
              class_group_id: classGroupId,
              sessions: sessions
                .filter(
                  (row) =>
                    row.class_group_id === classGroupId &&
                    attendance.some((item) => item.session_id === row.id),
                )
                .sort((a, b) => a.date.localeCompare(b.date))
                .slice(-2)
                .map((row) => ({
                  date: row.date,
                  status:
                    attendance.find(
                      (item) => item.session_id === row.id && item.student_id === student.id,
                    )?.status ?? null,
                })),
            })),
    })),
  );
}

const STUDENT_FUNCTIONS = [
  'create_student',
  'update_student',
  'enroll_student',
  'change_student_class_group',
  'remove_student_from_class_group',
];

// ---------------------------------------------------------------------------
// Financeiro (tarefa 10): as funções do banco com as mesmas regras que a tela usa
// ---------------------------------------------------------------------------

/** Hoje no fuso das escolas de teste (America/Sao_Paulo). */
export function mockToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
}

function financeRow(invoice: InvoiceRow) {
  const student = students.find((row) => row.id === invoice.student_id);
  const guardianId = invoice.guardian_id ?? student?.guardian_id ?? null;
  const guardian = guardians.find((row) => row.id === guardianId);
  return {
    id: invoice.id,
    student_id: invoice.student_id,
    student_name: student?.name ?? null,
    student_active: student?.active ?? null,
    guardian_name: guardian?.name ?? null,
    guardian_phone: guardian?.phone ?? null,
    class_group_ids: mockOpenClassGroupIds(invoice.student_id),
    reference_month: invoice.reference_month,
    due_date: invoice.due_date,
    amount_cents: invoice.amount_cents,
    status: invoice.status,
    method: invoice.method,
    paid_at: invoice.paid_at,
    paid_amount_cents: invoice.paid_amount_cents,
    cancelled_at: invoice.cancelled_at,
  };
}

/** Linha devolvida pelas funções de baixa, desfazer e cancelamento. */
function updateInvoice(id: string, patch: Partial<InvoiceRow>): InvoiceRow {
  let updated: InvoiceRow | undefined;
  invoices = invoices.map((row) => {
    if (row.id !== id) return row;
    updated = { ...row, ...patch };
    return updated;
  });
  return updated!;
}

function editableInvoice(id: unknown): InvoiceRow | RpcResult {
  const invoice = invoices.find((row) => row.id === id);
  if (!invoice) return rpcError('P0002', 'invoice_not_found');
  if (!seesFinance()) return rpcError('42501');
  return invoice;
}

function financeRpc(fn: string, args: Record<string, unknown>): RpcResult | null {
  switch (fn) {
    case 'notification_failures': {
      if (!seesFinance()) return rpcError('42501');
      return rpcOk({ items: notificationFailures });
    }
    case 'finance_invoices': {
      if (!seesFinance()) return rpcError('42501');
      const today = mockToday();
      const month = String(args.p_month);
      const rows = invoices.filter(
        (row) =>
          row.school_id === args.p_school_id &&
          (row.reference_month === month ||
            row.status === 'overdue' ||
            (row.status === 'pending' && row.due_date < today)),
      );
      return rpcOk({ today, month, invoices: rows.map(financeRow) });
    }
    case 'mark_invoice_paid_manual': {
      const invoice = editableInvoice(args.p_invoice_id);
      if ('error' in invoice) return invoice;
      if (invoice.status !== 'pending' && invoice.status !== 'overdue') {
        return rpcError('P0001', 'invoice_closed');
      }
      const today = mockToday();
      const paidOn = typeof args.p_paid_on === 'string' ? args.p_paid_on : today;
      if (paidOn > today) return rpcError('22023', 'invoice_paid_on_future');
      return rpcOk(
        updateInvoice(invoice.id, {
          status: 'paid_manual',
          method: 'manual',
          paid_at: `${paidOn}T15:00:00Z`,
          paid_amount_cents: invoice.amount_cents,
        }),
      );
    }
    case 'undo_manual_payment': {
      const invoice = editableInvoice(args.p_invoice_id);
      if ('error' in invoice) return invoice;
      if (invoice.status !== 'paid_manual') return rpcError('P0001', 'invoice_not_manual');
      return rpcOk(
        updateInvoice(invoice.id, {
          status: invoice.due_date < mockToday() ? 'overdue' : 'pending',
          method: null,
          paid_at: null,
          paid_amount_cents: null,
        }),
      );
    }
    case 'school_export': {
      // Como a função: só as colunas aprovadas (o document dos alunos e dos responsáveis nunca
      // sai) e a mensalidade que vale neste mês.
      if (!seesFinance()) return rpcError('42501');
      const school = args.p_school_id;
      const today = mockToday();
      const currentMonth = `${today.slice(0, 8)}01`;
      const plan = (studentId: string) =>
        tuitionPlans
          .filter((row) => row.student_id === studentId && row.start_month <= currentMonth)
          .sort((a, b) => b.start_month.localeCompare(a.start_month))[0];
      return rpcOk({
        today,
        students: students
          .filter((row) => row.school_id === school)
          .map((row) => {
            const current = plan(row.id);
            return {
              id: row.id,
              name: row.name,
              guardian_id: row.guardian_id,
              active: row.active,
              created_at: row.created_at,
              birth_date: row.birth_date,
              tuition_amount_cents: current?.amount_cents ?? null,
              tuition_due_day: current?.due_day ?? null,
              tuition_discount_percent: current?.discount_percent ?? null,
              tuition_discount_reason: current?.discount_reason ?? null,
            };
          }),
        guardians: guardians
          .filter((row) => row.school_id === school)
          .map(({ id, name, phone, email }) => ({ id, name, phone, email })),
        class_groups: classGroups.map(
          ({ id, name, weekdays, start_time, end_time, category, capacity, active }) => ({
            id,
            name,
            weekdays,
            start_time,
            end_time,
            category,
            capacity,
            active,
          }),
        ),
        enrollments: enrollments
          .filter((row) => row.end_date === null)
          .map(({ student_id, class_group_id }) => ({ student_id, class_group_id })),
        invoices: invoices
          .filter((row) => row.school_id === school)
          .map((row) => ({
            student_id: row.student_id,
            guardian_id:
              row.guardian_id ??
              students.find((student) => student.id === row.student_id)?.guardian_id,
            reference_month: row.reference_month,
            due_date: row.due_date,
            amount_cents: row.amount_cents,
            status: row.status,
            method: row.method,
            paid_at: row.paid_at,
            paid_amount_cents: row.paid_amount_cents,
            cancelled_at: row.cancelled_at,
          })),
      });
    }
    case 'deactivate_student': {
      const student = students.find((row) => row.id === args.p_student_id);
      if (!student) return rpcError('P0002', 'student_not_found');
      if (!seesFinance()) return rpcError('42501');
      if (student.active) {
        students = students.map((row) => (row.id === student.id ? { ...row, active: false } : row));
        closeEnrollments((e) => e.student_id === student.id);
      }
      let cancelled = 0;
      if (args.p_cancel_open_invoices === true) {
        invoices = invoices.map((row) => {
          if (row.student_id !== student.id) return row;
          if (row.status !== 'pending' && row.status !== 'overdue') return row;
          cancelled++;
          return { ...row, status: 'cancelled', cancelled_at: new Date().toISOString() };
        });
      }
      return rpcOk({ cancelled });
    }
    case 'cancel_invoice': {
      const invoice = editableInvoice(args.p_invoice_id);
      if ('error' in invoice) return invoice;
      if (invoice.status !== 'pending' && invoice.status !== 'overdue') {
        return rpcError('P0001', 'invoice_closed');
      }
      return rpcOk(
        updateInvoice(invoice.id, { status: 'cancelled', cancelled_at: new Date().toISOString() }),
      );
    }
    default:
      return null;
  }
}

/**
 * Versão em memória das funções de alunos e de archive_class_group (migração
 * 20261104180000_students), com os mesmos hints. Um teste ainda pode trocar a resposta de uma
 * chamada com mockResolvedValueOnce (ex.: create_school).
 */
async function rpcImplementation(fn: string, args: Record<string, unknown>): Promise<RpcResult> {
  if (studentsFail && STUDENT_FUNCTIONS.includes(fn)) {
    return { data: null, error: networkError, status: 0 };
  }
  const teamResult = teamMock.rpc(fn, args);
  if (teamResult) return teamResult;
  const attendanceResult = attendanceMock.rpc(fn, args);
  if (attendanceResult) return attendanceResult;
  const financeResult = financeRpc(fn, args);
  if (financeResult) return financeResult;
  if (fn === 'attendance_history' || fn === 'student_attendance_history') {
    return attendanceHistory(fn, args);
  }
  const studentId = String(args.p_student_id ?? '');
  switch (fn) {
    case 'create_student': {
      const classGroupId = String(args.p_class_group_id);
      const active = classGroupActive(classGroupId);
      if (active === null) return rpcError('23503');
      if (!active) return rpcError('P0001', 'class_group_archived');
      const schoolId = String(args.p_school_id);
      const guardian = upsertGuardian(schoolId, {
        name: String(args.p_guardian_name),
        phone: String(args.p_guardian_phone),
        email: optional(args.p_guardian_email),
        document: optional(args.p_guardian_document),
      });
      const student: StudentRow = {
        id: 'aluno-' + nextStudentId++,
        school_id: schoolId,
        name: String(args.p_name),
        birth_date: optional(args.p_birth_date),
        document: optional(args.p_document),
        active: true,
        guardian_id: guardian.id,
        created_at: new Date().toISOString(),
      };
      students = [...students, student];
      openEnrollment(student.id, classGroupId);
      return rpcOk(student);
    }
    case 'update_student': {
      const student = students.find((row) => row.id === studentId);
      if (!student) return rpcError('P0002', 'student_not_found');
      const phone = String(args.p_guardian_phone);
      if (guardians.some((g) => g.phone === phone && g.id !== student.guardian_id)) {
        return rpcError('P0001', 'guardian_phone_taken');
      }
      const updated: StudentRow = {
        ...student,
        name: String(args.p_name),
        birth_date: optional(args.p_birth_date),
        document: optional(args.p_document),
      };
      students = students.map((row) => (row.id === studentId ? updated : row));
      guardians = guardians.map((g) =>
        g.id === student.guardian_id
          ? {
              ...g,
              name: String(args.p_guardian_name),
              phone,
              email: optional(args.p_guardian_email),
              document: optional(args.p_guardian_document),
            }
          : g,
      );
      return rpcOk(updated);
    }
    case 'enroll_student':
      return enroll(studentId, String(args.p_class_group_id)) ?? rpcOk(null);
    case 'remove_student_from_class_group': {
      const classGroupId = String(args.p_class_group_id);
      const closed = closeEnrollments(
        (e) => e.student_id === studentId && e.class_group_id === classGroupId,
      );
      return closed === 0 ? rpcError('P0001', 'not_enrolled') : rpcOk(null);
    }
    case 'change_student_class_group': {
      const from = String(args.p_from_class_group_id);
      const to = String(args.p_to_class_group_id);
      if (!mockOpenClassGroupIds(studentId).includes(from)) {
        return rpcError('P0001', 'not_enrolled');
      }
      // Transação: se não der para abrir a nova, a antiga continua aberta.
      const snapshot = enrollments;
      closeEnrollments((e) => e.student_id === studentId && e.class_group_id === from);
      const failed = enroll(studentId, to);
      if (failed) {
        enrollments = snapshot;
        return failed;
      }
      return rpcOk(null);
    }
    case 'archive_class_group': {
      if (classGroupsFail) return { data: null, error: networkError, status: 0 };
      const id = String(args.p_class_group_id);
      const group = classGroups.find((row) => row.id === id);
      if (!group) return rpcError('P0002', 'class_group_not_found');
      classGroups = classGroups.map((row) => (row.id === id ? { ...row, active: false } : row));
      closeEnrollments((e) => e.class_group_id === id);
      return rpcOk({ ...group, active: false });
    }
    default:
      return rpcOk(null);
  }
}

export const supabase = {
  auth: {
    onAuthStateChange: jest.fn((listener: AuthListener) => {
      listeners.push(listener);
      listener('INITIAL_SESSION', currentSession);
      return {
        data: {
          subscription: {
            unsubscribe: () => {
              listeners = listeners.filter((l) => l !== listener);
            },
          },
        },
      };
    }),
    getSession: jest.fn(async () => ({ data: { session: currentSession }, error: null })),
    signInWithPassword: jest.fn(async () => ok),
    signUp: jest.fn(async () => ok),
    signOut: jest.fn(async () => {
      mockSetSession(null);
      return { error: null };
    }),
    resend: jest.fn(async () => ok),
    verifyOtp: jest.fn(async () => ok),
    resetPasswordForEmail: jest.fn(async () => ok),
    updateUser: jest.fn(async () => ok),
    startAutoRefresh: jest.fn(),
    stopAutoRefresh: jest.fn(),
  },
  from: jest.fn((table: string) => query(table)),
  // Storage (escudo da escola, tarefa 17): endereço assinado fictício; gravar e apagar dão certo.
  storage: {
    from: jest.fn((bucket: string) => ({
      createSignedUrl: jest.fn(async (path: string) => ({
        data: { signedUrl: `https://storage.test/${bucket}/${path}?token=fake` },
        error: null,
      })),
      upload: jest.fn(async (path: string) => ({ data: { path }, error: null })),
      remove: jest.fn(async (paths: string[]) => ({ data: paths, error: null })),
    })),
  },
  // Cada teste define a resposta (ex.: mockResolvedValueOnce).
  rpc: jest.fn<Promise<RpcResult>, [string, Record<string, unknown>]>(rpcImplementation),
};

interface RpcResult {
  data: unknown;
  error: RpcError | null;
  status: number;
}
