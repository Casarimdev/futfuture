import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import type { PaymentWebhookEvent } from '../../payments/provider';
import { StoreError, storeError } from '../storeError';

export const PAYMENT_EVENT_OUTCOMES = [
  'paid',
  'already_paid',
  'invoice_closed',
  'amount_mismatch',
  'invoice_not_found',
  'ignored',
  'duplicate',
] as const;

export type PaymentEventOutcome = (typeof PAYMENT_EVENT_OUTCOMES)[number];

export interface RecordedPaymentEvent extends PaymentWebhookEvent {
  provider: string;
  bodySha256: string;
}

export interface RecordResult {
  outcome: PaymentEventOutcome;
  invoiceId: string | null;
  schoolId: string | null;
}

/** Grava o evento e dá baixa numa transação só (record_payment_event, no banco). */
export interface PaymentEventStore {
  record(event: RecordedPaymentEvent): Promise<RecordResult>;
}

const resultSchema = z.object({
  outcome: z.enum(PAYMENT_EVENT_OUTCOMES),
  invoice_id: z.uuid().nullish(),
  school_id: z.uuid().nullish(),
});

/** Com o cliente da service role (createAdminClient). */
export function supabasePaymentEventStore(admin: SupabaseClient): PaymentEventStore {
  return {
    async record(event) {
      const { data, error } = await admin.rpc('record_payment_event', {
        p_provider: event.provider,
        p_provider_event_id: event.eventId,
        p_type: event.type,
        p_provider_charge_id: event.chargeId,
        p_amount_cents: event.amountCents,
        p_occurred_at: event.occurredAt?.toISOString() ?? null,
        p_body_sha256: event.bodySha256,
      });
      if (error) throw storeError(error);
      const parsed = resultSchema.safeParse(data);
      if (!parsed.success) throw new StoreError('unexpected_result');
      return {
        outcome: parsed.data.outcome,
        invoiceId: parsed.data.invoice_id ?? null,
        schoolId: parsed.data.school_id ?? null,
      };
    },
  };
}
