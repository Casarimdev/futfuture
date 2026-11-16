import type { SupabaseClient } from '@supabase/supabase-js';
import {
  addDays,
  notificationKey,
  type NotificationChannel,
  type NotificationInvoiceStatus,
  type NotificationKind,
} from '@futfuture/shared';
import { z } from 'zod';
import { StoreError, storeError, type DbError } from '../storeError';

export { StoreError };

/** Escola que o job percorre. O nome vai na mensagem. */
export interface NotificationSchool {
  id: string;
  name: string;
  timezone: string;
}

/** Cobrança que pode pedir mensagem hoje, com o que a mensagem precisa. */
export interface NotificationCandidate {
  id: string;
  status: NotificationInvoiceStatus;
  /** "YYYY-MM-DD". */
  dueDate: string;
  amountCents: number;
  paidAmountCents: number | null;
  paidAt: string | null;
  studentName: string;
  guardianId: string;
  guardianName: string;
  /** E.164. */
  guardianPhone: string;
  guardianEmail: string | null;
  /** Envios já no notification_log (`notificationKey`). */
  logged: Set<string>;
}

export interface ClaimItem {
  invoiceId: string;
  kind: NotificationKind;
  channel: NotificationChannel;
}

export interface ClaimedNotification extends ClaimItem {
  /** Linha do notification_log. */
  id: string;
  guardianId: string;
}

export interface ClaimResult {
  claimed: ClaimedNotification[];
  skipped: (ClaimItem & { reason: string })[];
}

/**
 * Acesso a dados do send-reminders. Toda operação recebe a escola e filtra `school_id`: a
 * service role ignora o RLS, então o filtro explícito é o que separa uma escola da outra.
 */
export interface NotificationStore {
  listSchools(schoolIds: readonly string[] | null): Promise<NotificationSchool[]>;
  /**
   * Cobranças em aberto com vencimento a partir de `today − 21` e pagas desde `paidSince`, com
   * aluno, responsável e o que já está no registro. `invoiceIds` restringe (o aviso do webhook).
   */
  loadCandidates(
    schoolId: string,
    options: { today: string; paidSince: Date; invoiceIds?: readonly string[] },
  ): Promise<NotificationCandidate[]>;
  /** Reserva os envios (claim_notifications): só envia o que voltar em `claimed`. */
  claim(schoolId: string, items: readonly ClaimItem[]): Promise<ClaimResult>;
  /** Resultado do envio (finish_notification); `false` se a linha já tinha resultado. */
  finish(schoolId: string, notificationId: string, status: 'sent' | 'failed'): Promise<boolean>;
}

/** Dias depois do vencimento em que ainda pode sair lembrete (`LAST_REMINDER_DAY`). */
const OPEN_WINDOW_DAYS = 21;
const PAGE = 1000;
/** Ids por pedido no `in` (o endereço do pedido tem limite). */
const ID_CHUNK = 200;

async function selectAll<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: DbError | null }>,
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw storeError(error);
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) return rows;
  }
}

async function byChunks<T>(
  ids: readonly string[],
  load: (chunk: string[]) => PromiseLike<{ data: T[] | null; error: DbError | null }>,
): Promise<T[]> {
  const unique = [...new Set(ids)];
  const rows: T[] = [];
  for (let i = 0; i < unique.length; i += ID_CHUNK) {
    const { data, error } = await load(unique.slice(i, i + ID_CHUNK));
    if (error) throw storeError(error);
    rows.push(...(data ?? []));
  }
  return rows;
}

interface InvoiceRow {
  id: string;
  student_id: string;
  guardian_id: string;
  due_date: string;
  amount_cents: number;
  paid_amount_cents: number | null;
  paid_at: string | null;
  status: NotificationInvoiceStatus;
}

const INVOICE_COLUMNS =
  'id, student_id, guardian_id, due_date, amount_cents, paid_amount_cents, paid_at, status';

const claimSchema = z.object({
  claimed: z.array(
    z.object({
      id: z.uuid(),
      invoice_id: z.uuid(),
      guardian_id: z.uuid(),
      kind: z.string(),
      channel: z.string(),
    }),
  ),
  skipped: z.array(
    z.object({
      invoice_id: z.string().nullable(),
      kind: z.string().nullable(),
      channel: z.string().nullable(),
      reason: z.string(),
    }),
  ),
});

/** O `NotificationStore` de verdade, com o cliente da service role (`createAdminClient`). */
export function supabaseNotificationStore(admin: SupabaseClient): NotificationStore {
  return {
    async listSchools(schoolIds) {
      return selectAll<NotificationSchool>((from, to) => {
        let query = admin.from('schools').select('id, name, timezone').order('id').range(from, to);
        if (schoolIds) query = query.in('id', [...schoolIds]);
        return query;
      });
    },

    async loadCandidates(schoolId, { today, paidSince, invoiceIds }) {
      const page = (
        statuses: NotificationInvoiceStatus[],
        since: { column: 'due_date' | 'paid_at'; value: string },
      ) =>
        selectAll<InvoiceRow>((from, to) => {
          let query = admin
            .from('invoices')
            .select(INVOICE_COLUMNS)
            .eq('school_id', schoolId)
            .in('status', statuses)
            .gte(since.column, since.value);
          if (invoiceIds) query = query.in('id', [...invoiceIds]);
          return query.order('id').range(from, to);
        });
      const [open, paid] = await Promise.all([
        page(['pending', 'overdue'], {
          column: 'due_date',
          value: addDays(today, -OPEN_WINDOW_DAYS),
        }),
        page(['paid', 'paid_manual'], { column: 'paid_at', value: paidSince.toISOString() }),
      ]);
      const invoices = [...open, ...paid];
      if (invoices.length === 0) return [];

      const [students, guardians, logs] = await Promise.all([
        byChunks<{ id: string; name: string }>(
          invoices.map((i) => i.student_id),
          (chunk) =>
            admin.from('students').select('id, name').eq('school_id', schoolId).in('id', chunk),
        ),
        byChunks<{ id: string; name: string; phone: string; email: string | null }>(
          invoices.map((i) => i.guardian_id),
          (chunk) =>
            admin
              .from('guardians')
              .select('id, name, phone, email')
              .eq('school_id', schoolId)
              .in('id', chunk),
        ),
        byChunks<{ invoice_id: string; kind: NotificationKind; channel: NotificationChannel }>(
          invoices.map((i) => i.id),
          (chunk) =>
            admin
              .from('notification_log')
              .select('invoice_id, kind, channel')
              .eq('school_id', schoolId)
              .in('invoice_id', chunk),
        ),
      ]);
      const studentById = new Map(students.map((s) => [s.id, s]));
      const guardianById = new Map(guardians.map((g) => [g.id, g]));
      const logged = new Map<string, Set<string>>();
      for (const log of logs) {
        const keys = logged.get(log.invoice_id) ?? new Set<string>();
        keys.add(notificationKey(log.kind, log.channel));
        logged.set(log.invoice_id, keys);
      }

      const candidates: NotificationCandidate[] = [];
      for (const invoice of invoices) {
        const student = studentById.get(invoice.student_id);
        const guardian = guardianById.get(invoice.guardian_id);
        if (!student || !guardian) continue;
        candidates.push({
          id: invoice.id,
          status: invoice.status,
          dueDate: invoice.due_date,
          amountCents: invoice.amount_cents,
          paidAmountCents: invoice.paid_amount_cents,
          paidAt: invoice.paid_at,
          studentName: student.name,
          guardianId: guardian.id,
          guardianName: guardian.name,
          guardianPhone: guardian.phone,
          guardianEmail: guardian.email,
          logged: logged.get(invoice.id) ?? new Set(),
        });
      }
      return candidates;
    },

    async claim(schoolId, items) {
      if (items.length === 0) return { claimed: [], skipped: [] };
      const { data, error } = await admin.rpc('claim_notifications', {
        p_school_id: schoolId,
        p_items: items.map((i) => ({ invoice_id: i.invoiceId, kind: i.kind, channel: i.channel })),
      });
      if (error) throw storeError(error);
      const parsed = claimSchema.safeParse(data);
      if (!parsed.success) throw new StoreError('invalid_response');
      return {
        claimed: parsed.data.claimed.map((c) => ({
          id: c.id,
          invoiceId: c.invoice_id,
          guardianId: c.guardian_id,
          kind: c.kind as NotificationKind,
          channel: c.channel as NotificationChannel,
        })),
        skipped: parsed.data.skipped.map((s) => ({
          invoiceId: s.invoice_id ?? '',
          kind: s.kind as NotificationKind,
          channel: s.channel as NotificationChannel,
          reason: s.reason,
        })),
      };
    },

    async finish(schoolId, notificationId, status) {
      const { data, error } = await admin.rpc('finish_notification', {
        p_school_id: schoolId,
        p_id: notificationId,
        p_status: status,
      });
      if (error) throw storeError(error);
      return data === true;
    },
  };
}
