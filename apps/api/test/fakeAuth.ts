import type { SupabaseClient } from '@supabase/supabase-js';
import type { AuthUser, UserAuth } from '../src/auth/userAuth';

export const VALID_TOKEN = 'token-valido-de-teste';
export const TEST_USER: AuthUser = {
  id: '00000000-0000-4000-8000-000000000001',
  email: 'dono@escolinha.test',
};

/**
 * Validação falsa: só o `VALID_TOKEN` é aceito. Não fala com o Supabase. `client` é o cliente
 * que as rotas recebem (nos testes, um objeto só com o que a rota usa).
 */
export function fakeAuth(
  client: Partial<SupabaseClient> = {},
): UserAuth & { clientTokens: string[] } {
  const clientTokens: string[] = [];
  return {
    clientTokens,
    async verifyToken(token) {
      return token === VALID_TOKEN ? TEST_USER : null;
    },
    clientFor(token) {
      clientTokens.push(token);
      return client as SupabaseClient;
    },
  };
}
