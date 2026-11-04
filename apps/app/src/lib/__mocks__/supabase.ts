import type { Session } from '@supabase/supabase-js';

// Mock manual do cliente (jest.mock('../src/lib/supabase')): nada sai para a rede nos testes.
type AuthListener = (event: string, session: Session | null) => void;

let listeners: AuthListener[] = [];
let currentSession: Session | null = null;
let memberRows: { school_id: string }[] = [];

/** Muda a sessão e avisa quem assina, como o Supabase faz. */
export function mockSetSession(session: Session | null) {
  currentSession = session;
  for (const listener of listeners) listener(session ? 'SIGNED_IN' : 'SIGNED_OUT', session);
}

/** Linhas que a consulta a school_members devolve. */
export function mockSetMemberRows(rows: { school_id: string }[]) {
  memberRows = rows;
}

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
  for (const fn of Object.values(supabase.auth)) {
    if (jest.isMockFunction(fn)) fn.mockClear();
  }
  supabase.from.mockClear();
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
        limit: async () => ({ data: memberRows, error: null }),
      }),
    }),
  })),
};
