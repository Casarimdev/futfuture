import type { Session } from '@supabase/supabase-js';

// Mock manual do cliente (jest.mock('../src/lib/supabase')): nada sai para a rede nos testes.
type AuthListener = (event: string, session: Session | null) => void;

let listeners: AuthListener[] = [];
let currentSession: Session | null = null;
type MemberRow = { school_id: string; schools: { id: string; name: string } | null };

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

/** O usuário é membro desta escola (atalho para mockSetMemberRows). */
export function mockSetSchool(school: { id: string; name: string } | null) {
  memberRows = school ? [{ school_id: school.id, schools: school }] : [];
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

export function mockReset() {
  listeners = [];
  currentSession = null;
  memberRows = [];
  schoolCheckFails = false;
  classGroups = [];
  classGroupsFail = false;
  nextClassGroupId = 1;
  for (const fn of Object.values(supabase.auth)) {
    if (jest.isMockFunction(fn)) fn.mockClear();
  }
  supabase.from.mockClear();
  supabase.rpc.mockReset();
}

const ok = { data: {}, error: null };

interface QueryResult {
  data: unknown;
  error: typeof networkError | null;
  status: number;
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
 * Construtor de consulta falso, com só o que o app usa: select, insert, update, eq, order,
 * limit, single, maybeSingle e await direto.
 */
function query(table: string) {
  let op: 'select' | 'insert' | 'update' = 'select';
  let payload: Record<string, unknown> = {};
  const filters: [string, unknown][] = [];

  function run(mode: 'many' | 'single' | 'maybe'): Promise<QueryResult> {
    if (table === 'school_members') {
      return Promise.resolve(
        schoolCheckFails
          ? { data: null, error: networkError, status: 0 }
          : { data: memberRows, error: null, status: 200 },
      );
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
    select: () => builder,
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
    eq: (column: string, value: unknown) => {
      filters.push([column, value]);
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
  // Cada teste define a resposta (ex.: mockResolvedValueOnce).
  rpc: jest.fn<Promise<RpcResult>, [string, Record<string, unknown>]>(),
};

interface RpcResult {
  data: unknown;
  error: { message: string; details: string; hint: string; code: string } | null;
  status: number;
}
