import type { SupabaseClient } from '@supabase/supabase-js';
import type { PixCharge } from '../../payments/provider';
import { storeError } from '../storeError';

/** Escola com a conta no provedor (nula até a tarefa 12). */
export interface ChargeSchool {
  id: string;
  paymentAccountId: string | null;
}

/** Cobrança em aberto ainda sem Pix no provedor. Só o que o provedor precisa. */
export interface InvoiceWithoutCharge {
  id: string;
  amountCents: number;
  dueDate: string;
}

/**
 * Acesso a dados do passo create-pix-charges. Toda operação recebe a escola e filtra
 * `school_id`: a service role ignora o RLS.
 */
export interface ChargeStore {
  listSchools(schoolIds: readonly string[] | null): Promise<ChargeSchool[]>;
  /** Pendentes e atrasadas sem Pix, por vencimento e id, até `limit`. */
  listInvoicesWithoutCharge(schoolId: string, limit: number): Promise<InvoiceWithoutCharge[]>;
  /**
   * Grava o Pix se a cobrança ainda está em aberto e sem Pix. `false`: outra rodada gravou
   * antes, ou a cobrança foi encerrada no meio.
   */
  attachCharge(
    schoolId: string,
    invoiceId: string,
    provider: string,
    charge: PixCharge,
  ): Promise<boolean>;
}

const PAGE = 1000;

/** O `ChargeStore` de verdade, com o cliente da service role (`createAdminClient`). */
export function supabaseChargeStore(admin: SupabaseClient): ChargeStore {
  return {
    async listSchools(schoolIds) {
      const schools: ChargeSchool[] = [];
      for (let from = 0; ; from += PAGE) {
        let query = admin
          .from('schools')
          .select('id, payment_account_id')
          .order('id')
          .range(from, from + PAGE - 1);
        if (schoolIds) query = query.in('id', [...schoolIds]);
        const { data, error } = await query;
        if (error) throw storeError(error);
        const rows = (data ?? []) as { id: string; payment_account_id: string | null }[];
        schools.push(...rows.map((r) => ({ id: r.id, paymentAccountId: r.payment_account_id })));
        if (rows.length < PAGE) return schools;
      }
    },

    async listInvoicesWithoutCharge(schoolId, limit) {
      const { data, error } = await admin
        .from('invoices')
        .select('id, amount_cents, due_date')
        .eq('school_id', schoolId)
        .in('status', ['pending', 'overdue'])
        .is('provider_charge_id', null)
        .order('due_date')
        .order('id')
        .limit(limit);
      if (error) throw storeError(error);
      return ((data ?? []) as { id: string; amount_cents: number; due_date: string }[]).map(
        (r) => ({ id: r.id, amountCents: r.amount_cents, dueDate: r.due_date }),
      );
    },

    async attachCharge(schoolId, invoiceId, provider, charge) {
      const { count, error } = await admin
        .from('invoices')
        .update(
          {
            provider,
            provider_charge_id: charge.chargeId,
            pix_copy_paste: charge.copyPaste,
            pix_expires_at: charge.expiresAt.toISOString(),
          },
          { count: 'exact' },
        )
        .eq('id', invoiceId)
        .eq('school_id', schoolId)
        .in('status', ['pending', 'overdue'])
        .is('provider_charge_id', null);
      if (error) throw storeError(error);
      return (count ?? 0) > 0;
    },
  };
}
