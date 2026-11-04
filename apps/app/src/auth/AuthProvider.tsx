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
import { supabase } from '../lib/supabase';

/** A escola do usuário, o que as telas do dono precisam saber dela por enquanto. */
export interface SchoolSummary {
  id: string;
  name: string;
}

interface AuthState {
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

const AuthContext = createContext<AuthState | null>(null);

interface MemberRow {
  school_id: string;
  schools: SchoolSummary | null;
}

/** Com o token do usuário, o RLS só devolve as linhas de school_members dele. */
async function fetchSchool(userId: string): Promise<SchoolSummary | null> {
  const { data, error } = await supabase
    .from('school_members')
    .select('school_id, schools(id, name)')
    .eq('user_id', userId)
    .order('created_at')
    .limit(1);
  if (error) throw error;
  // Sem tipos gerados do banco, o cliente não sabe o formato da junção com schools.
  const [row] = data as unknown as MemberRow[];
  return row?.schools ?? null;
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

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
  }, []);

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
