import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import {
  CHARGE_PAID,
  WebhookPayloadError,
  WebhookSignatureError,
  type PaymentProvider,
  type PaymentWebhookEvent,
  type PixCharge,
  type PixChargeInput,
  type WebhookHeaders,
} from './provider';

export const FAKE_PROVIDER = 'fake';
export const FAKE_SIGNATURE_HEADER = 'x-fake-signature';
/** Assinatura vale 5 minutos para os dois lados (relógio adiantado ou atrasado). */
const TOLERANCE_SECONDS = 300;
export const MIN_SECRET_LENGTH = 32;
const DAY_MS = 86_400_000;

const id = z.string().min(1).max(200);
const paidEventSchema = z.object({
  id,
  type: z.literal(CHARGE_PAID),
  data: z.object({
    charge_id: id,
    amount_cents: z.number().int().positive().max(100_000_000),
    paid_at: z.iso.datetime({ offset: true }),
  }),
});
const otherEventSchema = z.object({
  id,
  type: z
    .string()
    .regex(/^[a-z_.]{1,60}$/)
    .refine((type) => type !== CHARGE_PAID),
});
/** Corpo do evento fake (simulador e testes). */
export type FakeEventBody = z.input<typeof paidEventSchema> | z.input<typeof otherEventSchema>;

/**
 * Provedor de mentira: Pix fictício (não paga em banco nenhum) e webhook assinado com
 * HMAC-SHA256 sobre "<timestamp>.<corpo>", cabeçalho "x-fake-signature: t=<s>,v1=<hex>".
 */
export class FakePaymentProvider implements PaymentProvider {
  readonly name = FAKE_PROVIDER;

  constructor(
    private readonly secret: string,
    private readonly now: () => Date = () => new Date(),
  ) {
    if (secret.length < MIN_SECRET_LENGTH) {
      throw new Error(
        `PAYMENT_WEBHOOK_SECRET precisa ter pelo menos ${MIN_SECRET_LENGTH} caracteres.`,
      );
    }
  }

  async createPixCharge(input: PixChargeInput): Promise<PixCharge> {
    // Mesmo id de cobrança → mesmo Pix (idempotente como um provedor com chave de idempotência).
    const copyPaste = `FUTFUTURE-PIX-FICTICIO-${input.invoiceId}`;
    return {
      chargeId: `fake_${input.invoiceId}`,
      qrCode: copyPaste,
      copyPaste,
      // No fake, só para ter uma data: 30 dias depois do vencimento, 23:59:59 em São Paulo.
      expiresAt: new Date(Date.parse(`${input.dueDate}T23:59:59-03:00`) + 30 * DAY_MS),
    };
  }

  async cancelCharge(): Promise<void> {}

  /** Cabeçalho de assinatura para um corpo (simulador e testes). */
  sign(rawBody: string, at: Date = this.now()): string {
    const t = Math.floor(at.getTime() / 1000);
    return `t=${t},v1=${this.mac(t, rawBody)}`;
  }

  parseWebhook(headers: WebhookHeaders, rawBody: string): PaymentWebhookEvent {
    const header = headers[FAKE_SIGNATURE_HEADER];
    const match =
      typeof header === 'string' ? /^t=(\d{1,12}),v1=([0-9a-f]{64})$/.exec(header) : null;
    if (!match) throw new WebhookSignatureError();
    const t = Number(match[1]);
    if (Math.abs(this.now().getTime() / 1000 - t) > TOLERANCE_SECONDS) {
      throw new WebhookSignatureError();
    }
    // Os dois têm 32 bytes (a regex garante 64 hex): timingSafeEqual não lança.
    if (!timingSafeEqual(Buffer.from(this.mac(t, rawBody), 'hex'), Buffer.from(match[2]!, 'hex'))) {
      throw new WebhookSignatureError();
    }

    // Só depois da assinatura o corpo é lido.
    let json: unknown;
    try {
      json = JSON.parse(rawBody);
    } catch {
      throw new WebhookPayloadError();
    }
    const paid = paidEventSchema.safeParse(json);
    if (paid.success) {
      return {
        eventId: paid.data.id,
        type: CHARGE_PAID,
        chargeId: paid.data.data.charge_id,
        amountCents: paid.data.data.amount_cents,
        occurredAt: new Date(paid.data.data.paid_at),
      };
    }
    const other = otherEventSchema.safeParse(json);
    if (!other.success) throw new WebhookPayloadError();
    return {
      eventId: other.data.id,
      type: other.data.type,
      chargeId: null,
      amountCents: null,
      occurredAt: null,
    };
  }

  private mac(t: number, rawBody: string): string {
    return createHmac('sha256', this.secret).update(`${t}.${rawBody}`, 'utf8').digest('hex');
  }
}
