import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { SupabaseEnv } from '../env';

export interface AuthUser {
  id: string;
  email: string | null;
}

export interface UserAuth {
  /** Valida o token do usuário. Devolve `null` se for inválido ou estiver vencido. */
  verifyToken(token: string): Promise<AuthUser | null>;
  /** Cliente do Supabase com o token do usuário: o RLS vale para tudo o que ele fizer. */
  clientFor(token: string): SupabaseClient;
}

const serverAuthOptions = {
  persistSession: false,
  autoRefreshToken: false,
  detectSessionInUrl: false,
} as const;

/** Implementação real: valida com `getClaims` (assinatura conferida pelas chaves JWT do projeto). */
export function createSupabaseUserAuth({
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY,
}: SupabaseEnv): UserAuth {
  // Só para validar tokens; nunca guarda sessão.
  const verifier = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: serverAuthOptions,
  });

  return {
    async verifyToken(token) {
      const { data, error } = await verifier.auth.getClaims(token);
      if (error || !data) return null;
      const { sub, email, role } = data.claims;
      // Só aceita usuário logado (não a publishable key nem tokens de outro papel).
      if (!sub || role !== 'authenticated') return null;
      return { id: sub, email: typeof email === 'string' ? email : null };
    },
    clientFor(token) {
      return createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
        auth: serverAuthOptions,
        global: { headers: { Authorization: `Bearer ${token}` } },
      });
    },
  };
}
