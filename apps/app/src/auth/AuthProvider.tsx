import type { SchoolRole } from '@futfuture/shared';
import type { Session } from '@supabase/supabase-js';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { clearAttendanceStorage } from '../attendance/storage';
import { supabase } from '../lib/supabase';
import { clearPendingHref } from '../lib/pendingHref';

/** Papel do usuário na escola (`school_members.role`). */
export type { SchoolRole };

/** A escola do usuário, o que as telas do dono precisam saber dela por enquanto. */
export interface SchoolSummary {
  id: string;
  name: string;
  /** `schools.timezone`: "hoje" no app é sempre neste fuso, como no banco. */
  timezone: string;
  /** Cidade (opcional no cadastro), para o cartão da escola no menu. */
  city: string | null;
  /**
   * Só para esconder o que o papel não pode fazer (ex.: o coach não vê "Mandar mensagem"). Quem
   * decide de verdade é o RLS.
   */
  role: SchoolRole;
}

/** Fuso padrão de `schools.timezone` no banco. */
export const DEFAULT_SCHOOL_TIMEZONE = 'America/Sao_Paulo';

/** Linha de `schools` (ou parte dela) → o que o app guarda da escola. Quem cria a escola é owner. */
export function toSchoolSummary(
  row: { id: string; name: string; timezone?: string | null; city?: string | null },
  role: SchoolRole = 'owner',
): SchoolSummary {
  return {
    id: row.id,
    name: row.name,
    timezone: row.timezone ?? DEFAULT_SCHOOL_TIMEZONE,
    city: row.city ?? null,
    role,
  };
}

export interface AuthState {
  /** Abrindo o app: lendo a sessão guardada e, se houver, conferindo a escola. */
  initializing: boolean;
  /**
   * Logado, mas ainda sem saber se tem escola: conferindo (logo depois de entrar) ou a
   * checagem falhou. Enquanto for `true`, nem o onboarding nem o início montam.
   */
  schoolPending: boolean;
  /** A checagem da escola falhou (sem internet, servidor fora). Nunca vira "sem escola". */
  schoolCheckFailed: boolean;
  session: Session | null;
  /** A escola de que o usuário é membro, ou `null` → onboarding. */
  school: SchoolSummary | null;
  hasSchool: boolean;
  /** Tenta de novo a checagem que falhou. */
  retrySchoolCheck: () => Promise<void>;
  /**
   * Confere agora, direto no banco, se o usuário já tem escola. Lança erro se não conseguir
   * conferir. Se tiver, o app vai para o início.
   */
  checkSchoolNow: () => Promise<boolean>;
  /** Logo depois do `create_school`: o app vai para o início da escola criada. */
  setSchoolCreated: (school: SchoolSummary) => void;
  /**
   * Em "Esqueci a senha", o código já abre a sessão antes da senha nova ser salva.
   * Enquanto for `true`, o app continua na tela de recuperação em vez de ir para o início.
   */
  recoveringPassword: boolean;
  setRecoveringPassword: (recovering: boolean) => void;
  signOut: () => Promise<void>;
}

/** Resultado da checagem da escola, sempre de um usuário. */
type SchoolCheck =
  | { userId: string; failed: false; school: SchoolSummary | null }
  | { userId: string; failed: true };

/** Exportado só para a tela /dev/telas, que finge uma escola logada com dados fictícios. */
export const AuthContext = createContext<AuthState | null>(null);

interface MemberRow {
  school_id: string;
  role: SchoolRole;
  schools: { id: string; name: string; timezone?: string | null; city?: string | null } | null;
}

/** Com o token do usuário, o RLS só devolve as linhas de school_members dele. */
async function fetchSchool(userId: string): Promise<SchoolSummary | null> {
  const { data, error } = await supabase
    .from('school_members')
    .select('school_id, role, schools(id, name, timezone, city)')
    .eq('user_id', userId)
    .order('created_at')
    .limit(1);
  if (error) throw error;
  // Sem tipos gerados do banco, o cliente não sabe o formato da junção com schools.
  const [row] = data as unknown as MemberRow[];
  return row?.schools ? toSchoolSummary(row.schools, row.role) : null;
}

/** Confere a escola; falha de rede vira `failed`, nunca "sem escola". */
async function runSchoolCheck(userId: string): Promise<SchoolCheck> {
  try {
    return { userId, failed: false, school: await fetchSchool(userId) };
  } catch {
    // Sem internet não quer dizer sem escola: mostrar o onboarding aqui deixaria um dono
    // com escola criar outra.
    return { userId, failed: true };
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [sessionLoaded, setSessionLoaded] = useState(false);
  const [recoveringPassword, setRecoveringPassword] = useState(false);
  // Passa a `true` uma vez, quando a primeira checagem termina; depois não volta.
  const [initialized, setInitialized] = useState(false);
  const [check, setCheck] = useState<SchoolCheck | null>(null);

  useEffect(() => {
    // onAuthStateChange já avisa a sessão guardada (INITIAL_SESSION) logo ao assinar.
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      setSessionLoaded(true);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const userId = session?.user.id ?? null;

  useEffect(() => {
    if (!userId) return;
    let active = true;
    // O resultado guarda o usuário: o de uma sessão anterior não vale para a atual.
    void runSchoolCheck(userId).then((result) => {
      if (active) setCheck(result);
    });
    return () => {
      active = false;
    };
  }, [userId]);

  const retrySchoolCheck = useCallback(async () => {
    if (userId) setCheck(await runSchoolCheck(userId));
  }, [userId]);

  const checkSchoolNow = useCallback(async () => {
    if (!userId) return false;
    const school = await fetchSchool(userId);
    if (school) setCheck({ userId, failed: false, school });
    return school !== null;
  }, [userId]);

  const setSchoolCreated = useCallback(
    (school: SchoolSummary) => {
      if (userId) setCheck({ userId, failed: false, school });
    },
    [userId],
  );

  // A fila da chamada, as listas guardadas no aparelho e a tela pedida são da conta: saem junto.
  const signOut = useCallback(async () => {
    if (userId) await clearAttendanceStorage(userId);
    clearPendingHref();
    await supabase.auth.signOut();
  }, [userId]);

  const current = userId !== null && check?.userId === userId ? check : null;
  const schoolCheckFailed = current?.failed === true;
  const school = current && !current.failed ? current.school : null;
  const schoolPending = userId !== null && (current === null || current.failed);
  if (!initialized && sessionLoaded && (userId === null || current !== null)) {
    // Ajuste de estado durante a renderização (padrão do React), só uma vez.
    setInitialized(true);
  }

  const value = useMemo<AuthState>(
    () => ({
      initializing: !initialized,
      schoolPending,
      schoolCheckFailed,
      session,
      school,
      hasSchool: school !== null,
      retrySchoolCheck,
      checkSchoolNow,
      setSchoolCreated,
      recoveringPassword,
      setRecoveringPassword,
      signOut,
    }),
    [
      initialized,
      schoolPending,
      schoolCheckFailed,
      session,
      school,
      retrySchoolCheck,
      checkSchoolNow,
      setSchoolCreated,
      recoveringPassword,
      signOut,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const auth = useContext(AuthContext);
  if (!auth) {
    throw new Error('useAuth precisa estar dentro do AuthProvider.');
  }
  return auth;
}
