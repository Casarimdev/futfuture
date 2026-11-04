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

interface AuthState {
  /** Abrindo o app: lendo a sessão guardada e, se houver, conferindo a escola. */
  initializing: boolean;
  /** Logado, mas ainda conferindo se tem escola (logo depois de entrar). */
  schoolPending: boolean;
  session: Session | null;
  /** O usuário é membro de alguma escola. `false` → onboarding (tarefa 5). */
  hasSchool: boolean;
  /** Confere de novo se o usuário tem escola (ex.: logo depois de criar a escola). */
  refreshSchool: () => Promise<void>;
  /**
   * Em "Esqueci a senha", o código já abre a sessão antes da senha nova ser salva.
   * Enquanto for `true`, o app continua na tela de recuperação em vez de ir para o início.
   */
  recoveringPassword: boolean;
  setRecoveringPassword: (recovering: boolean) => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

/** Com o token do usuário, o RLS só devolve as linhas de school_members dele. */
async function userHasSchool(userId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('school_members')
    .select('school_id')
    .eq('user_id', userId)
    .limit(1);
  if (error) throw error;
  return data.length > 0;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [hasSchool, setHasSchool] = useState(false);
  const [sessionLoaded, setSessionLoaded] = useState(false);
  const [recoveringPassword, setRecoveringPassword] = useState(false);
  // Passa a `true` uma vez, quando a primeira checagem termina; depois não volta.
  const [initialized, setInitialized] = useState(false);
  // Id do usuário cuja escola já foi conferida (evita mostrar o onboarding por um instante).
  const [schoolCheckedFor, setSchoolCheckedFor] = useState<string | null>(null);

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
    userHasSchool(userId)
      // Sem internet: segue sem escola; a tela de onboarding mostra o erro ao tentar criar.
      .catch(() => false)
      .then((has) => {
        if (!active) return;
        setHasSchool(has);
        setSchoolCheckedFor(userId);
      });
    return () => {
      active = false;
    };
  }, [userId]);

  const refreshSchool = useCallback(async () => {
    if (!userId) return;
    setHasSchool(await userHasSchool(userId).catch(() => false));
    setSchoolCheckedFor(userId);
  }, [userId]);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
  }, []);

  const schoolPending = userId !== null && schoolCheckedFor !== userId;
  if (!initialized && sessionLoaded && !schoolPending) {
    // Ajuste de estado durante a renderização (padrão do React), só uma vez.
    setInitialized(true);
  }

  const value = useMemo<AuthState>(
    () => ({
      initializing: !initialized,
      schoolPending,
      session,
      hasSchool: userId !== null && hasSchool,
      refreshSchool,
      recoveringPassword,
      setRecoveringPassword,
      signOut,
    }),
    [
      initialized,
      schoolPending,
      userId,
      session,
      hasSchool,
      refreshSchool,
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
