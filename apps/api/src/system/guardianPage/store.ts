import { guardianInvoicesSchema, guardianPageSchema, type GuardianPage } from '@futfuture/shared';
import type { SupabaseClient } from '@supabase/supabase-js';
import { StoreError, storeError } from '../storeError';

/** Leitura da página pelo token. `null`: o link não vale. */
export interface GuardianPageStore {
  access(token: string): Promise<GuardianPage | null>;
}

const accessSchema = guardianPageSchema.omit({ invoices: true });

/**
 * Com o cliente da service role (createAdminClient). Chama só funções que recebem o token e
 * devolvem os dados daquele responsável (só a service role as executa): guardian_page_access
 * (escola, responsável, filhos) e guardian_page_invoices (cobranças). As duas resolvem o token;
 * se uma disser que o link não vale, a página inteira não vale.
 */
export function supabaseGuardianPageStore(admin: SupabaseClient): GuardianPageStore {
  return {
    async access(token) {
      const [header, invoices] = await Promise.all([
        admin.rpc('guardian_page_access', { p_token: token }),
        admin.rpc('guardian_page_invoices', { p_token: token }),
      ]);
      if (header.error) throw storeError(header.error);
      if (invoices.error) throw storeError(invoices.error);
      if (header.data === null || invoices.data === null) return null;
      const parsedHeader = accessSchema.safeParse(header.data);
      const parsedInvoices = guardianInvoicesSchema.safeParse(invoices.data);
      if (!parsedHeader.success || !parsedInvoices.success) {
        throw new StoreError('unexpected_result');
      }
      return { ...parsedHeader.data, invoices: parsedInvoices.data };
    },
  };
}
