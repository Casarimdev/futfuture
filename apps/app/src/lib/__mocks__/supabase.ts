import type { Session } from '@supabase/supabase-js';

// Mock manual do cliente (jest.mock('../src/lib/supabase')): nada sai para a rede nos testes.
type AuthListener = (event: string, session: Session | null) => void;

let listeners: AuthListener[] = [];
let currentSession: Session | null = null;
type MemberRow = { school_id: string; schools: { id: string; name: string } | null };

let memberRows: MemberRow[] = [];
let schoolCheckFails = false;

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
  for (const fn of Object.values(supabase.auth)) {
    if (jest.isMockFunction(fn)) fn.mockClear();
  }
  supabase.from.mockClear();
  supabase.rpc.mockReset();
}

const ok = { data: {}, error: null };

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
  from: jest.fn(() => ({
    select: () => ({
      eq: () => ({
        order: () => ({
          limit: async () =>
            schoolCheckFails
              ? { data: null, error: networkError, status: 0 }
              : { data: memberRows, error: null, status: 200 },
        }),
      }),
    }),
  })),
  // Cada teste define a resposta (ex.: mockResolvedValueOnce).
  rpc: jest.fn<Promise<RpcResult>, [string, Record<string, unknown>]>(),
};

interface RpcResult {
  data: unknown;
  error: { message: string; details: string; hint: string; code: string } | null;
  status: number;
}
