import {
  guardianAnnouncementsSchema,
  guardianAttendanceSchema,
  guardianInvoicesSchema,
  guardianConsentResultSchema,
  guardianPageSchema,
  type GuardianConsentResult,
  type GuardianPage,
} from '@futfuture/shared';
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { StoreError, storeError } from '../storeError';

/** Leitura da página e o consentimento pelo token. `null`: o link não vale. */
export interface GuardianPageStore {
  access(token: string): Promise<GuardianPage | null>;
  /**
   * Grava o aceite dos termos (`termsVersion`, a versão que a página mostrou) e a decisão do
   * WhatsApp (guardian_page_consent). `null` em cada campo: não mexe. Versão antiga:
   * StoreError('terms_version_outdated').
   */
  consent(
    token: string,
    input: { termsVersion: string | null; whatsapp: boolean | null },
  ): Promise<GuardianConsentResult | null>;
}

/** O cabeçalho como o banco devolve: com o caminho do escudo, que não vai para a página. */
const accessSchema = guardianPageSchema
  .omit({ invoices: true, attendance: true, announcements: true })
  .extend({
    school: guardianPageSchema.shape.school
      .omit({ logoUrl: true })
      .extend({ logoPath: z.string().nullable() }),
  });

/** Bucket do escudo e por quanto tempo vale o endereço assinado que vai para a página. */
export const SCHOOL_LOGO_BUCKET = 'school-logos';
export const SCHOOL_LOGO_URL_SECONDS = 10 * 60;

/**
 * Com o cliente da service role (createAdminClient). Chama só funções que recebem o token e
 * devolvem os dados daquele responsável (só a service role as executa): guardian_page_access
 * (escola, responsável, filhos), guardian_page_invoices (cobranças), guardian_page_attendance
 * (presença do mês), guardian_page_announcements (comunicados) e guardian_page_consent (o
 * aceite e o WhatsApp). Todas resolvem o token; se uma disser que o link não vale, a página
 * inteira não vale.
 */
export function supabaseGuardianPageStore(
  admin: SupabaseClient,
  onLogoError: (code: string) => void = () => undefined,
): GuardianPageStore {
  /** Caminho do escudo → endereço assinado. Falhou: `null` (a página mostra as iniciais). */
  async function logoUrl(path: string | null): Promise<string | null> {
    if (!path) return null;
    try {
      const { data, error } = await admin.storage
        .from(SCHOOL_LOGO_BUCKET)
        .createSignedUrl(path, SCHOOL_LOGO_URL_SECONDS);
      if (error || !data?.signedUrl) {
        onLogoError(error && 'statusCode' in error ? String(error.statusCode) : 'logo_url_failed');
        return null;
      }
      return data.signedUrl;
    } catch {
      onLogoError('logo_url_failed');
      return null;
    }
  }

  return {
    async access(token) {
      const args = { p_token: token };
      // Primeiro o cabeçalho (escola, quem abriu e o consentimento). Antes do aceite dos termos
      // as outras três leituras nem são chamadas (e no banco devolveriam null).
      const header = await admin.rpc('guardian_page_access', args);
      if (header.error) throw storeError(header.error);
      if (header.data === null) return null;
      const parsedHeader = accessSchema.safeParse(header.data);
      if (!parsedHeader.success) throw new StoreError('unexpected_result');
      const { logoPath, ...school } = parsedHeader.data.school;
      const base = {
        ...parsedHeader.data,
        school: { ...school, logoUrl: await logoUrl(logoPath) },
      };
      if (!parsedHeader.data.consent.termsAccepted) {
        return { ...base, invoices: null, attendance: null, announcements: null };
      }

      const results = await Promise.all([
        admin.rpc('guardian_page_invoices', args),
        admin.rpc('guardian_page_attendance', args),
        admin.rpc('guardian_page_announcements', args),
      ]);
      for (const result of results) if (result.error) throw storeError(result.error);
      if (results.some((result) => result.data === null)) return null;
      const [invoices, attendance, announcements] = results;
      const parsed = {
        invoices: guardianInvoicesSchema.safeParse(invoices.data),
        attendance: guardianAttendanceSchema.safeParse(attendance.data),
        announcements: guardianAnnouncementsSchema.safeParse(announcements.data),
      };
      if (!parsed.invoices.success || !parsed.attendance.success || !parsed.announcements.success) {
        throw new StoreError('unexpected_result');
      }
      return {
        ...base,
        invoices: parsed.invoices.data,
        attendance: parsed.attendance.data,
        announcements: parsed.announcements.data,
      };
    },

    async consent(token, input) {
      const { data, error } = await admin.rpc('guardian_page_consent', {
        p_token: token,
        p_terms_version: input.termsVersion,
        p_whatsapp: input.whatsapp,
      });
      if (error) throw storeError(error);
      if (data === null) return null;
      const parsed = guardianConsentResultSchema.safeParse(data);
      if (!parsed.success) throw new StoreError('unexpected_result');
      return parsed.data;
    },
  };
}
