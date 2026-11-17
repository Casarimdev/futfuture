import {
  guardianAnnouncementsSchema,
  guardianAttendanceSchema,
  guardianInvoicesSchema,
  guardianPageSchema,
  type GuardianPage,
} from '@futfuture/shared';
import type { SupabaseClient } from '@supabase/supabase-js';
import { StoreError, storeError } from '../storeError';

/** Leitura da página pelo token. `null`: o link não vale. */
export interface GuardianPageStore {
  access(token: string): Promise<GuardianPage | null>;
}

const accessSchema = guardianPageSchema.omit({
  invoices: true,
  attendance: true,
  announcements: true,
});

/**
 * Com o cliente da service role (createAdminClient). Chama só funções que recebem o token e
 * devolvem os dados daquele responsável (só a service role as executa): guardian_page_access
 * (escola, responsável, filhos), guardian_page_invoices (cobranças), guardian_page_attendance
 * (presença do mês) e guardian_page_announcements (comunicados). Todas resolvem o token; se
 * uma disser que o link não vale, a página inteira não vale.
 */
export function supabaseGuardianPageStore(admin: SupabaseClient): GuardianPageStore {
  return {
    async access(token) {
      const args = { p_token: token };
      const results = await Promise.all([
        admin.rpc('guardian_page_access', args),
        admin.rpc('guardian_page_invoices', args),
        admin.rpc('guardian_page_attendance', args),
        admin.rpc('guardian_page_announcements', args),
      ]);
      for (const result of results) if (result.error) throw storeError(result.error);
      if (results.some((result) => result.data === null)) return null;
      const [header, invoices, attendance, announcements] = results;
      const parsed = {
        header: accessSchema.safeParse(header.data),
        invoices: guardianInvoicesSchema.safeParse(invoices.data),
        attendance: guardianAttendanceSchema.safeParse(attendance.data),
        announcements: guardianAnnouncementsSchema.safeParse(announcements.data),
      };
      if (
        !parsed.header.success ||
        !parsed.invoices.success ||
        !parsed.attendance.success ||
        !parsed.announcements.success
      ) {
        throw new StoreError('unexpected_result');
      }
      return {
        ...parsed.header.data,
        invoices: parsed.invoices.data,
        attendance: parsed.attendance.data,
        announcements: parsed.announcements.data,
      };
    },
  };
}
