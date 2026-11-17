import { guardianPageSchema, type GuardianPage } from '@futfuture/shared';
import type { SupabaseClient } from '@supabase/supabase-js';
import { StoreError, storeError } from '../storeError';

/** Leitura da página pelo token (guardian_page_access). `null`: o link não vale. */
export interface GuardianPageStore {
  access(token: string): Promise<GuardianPage | null>;
}

/**
 * Com o cliente da service role (createAdminClient). Chama só a guardian_page_access, que recebe
 * o token e devolve os dados daquele responsável (a função só a service role executa).
 */
export function supabaseGuardianPageStore(admin: SupabaseClient): GuardianPageStore {
  return {
    async access(token) {
      const { data, error } = await admin.rpc('guardian_page_access', { p_token: token });
      if (error) throw storeError(error);
      if (data === null) return null;
      const parsed = guardianPageSchema.safeParse(data);
      if (!parsed.success) throw new StoreError('unexpected_result');
      return parsed.data;
    },
  };
}
