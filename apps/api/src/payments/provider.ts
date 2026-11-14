// Interface única do provedor de pagamento (ver "Pagamentos" em docs/arquitetura.md). Nesta
// tarefa só o que o fluxo usa; createSchoolAccount entra na tarefa 12 e o Pix Automático na 13.
// Nada aqui fala com o banco nem usa a service role.

/** Pix de uma cobrança nossa. Nada de nome, telefone ou CPF aqui. */
export interface PixChargeInput {
  /** Nossa cobrança; vai como chave de idempotência: pedir de novo devolve o mesmo Pix. */
  invoiceId: string;
  /** Conta da escola no provedor (tarefa 12). Nula no fake. */
  schoolAccountId: string | null;
  amountCents: number;
  /** AAAA-MM-DD. */
  dueDate: string;
}

export interface PixCharge {
  chargeId: string;
  qrCode: string;
  copyPaste: string;
  expiresAt: Date;
}

/** Tipo de evento que dá baixa. Os outros só ficam registrados. */
export const CHARGE_PAID = 'charge.paid';

/** Evento já validado e normalizado. */
export interface PaymentWebhookEvent {
  eventId: string;
  type: string;
  chargeId: string | null;
  amountCents: number | null;
  occurredAt: Date | null;
}

/** Assinatura ausente, errada ou vencida: 401, nada é gravado. */
export class WebhookSignatureError extends Error {
  constructor() {
    super('invalid_signature');
    this.name = 'WebhookSignatureError';
  }
}

/** Assinatura certa, corpo num formato que não reconhecemos: 400, nada é gravado. */
export class WebhookPayloadError extends Error {
  constructor() {
    super('invalid_payload');
    this.name = 'WebhookPayloadError';
  }
}

export type WebhookHeaders = Record<string, string | string[] | undefined>;

export interface PaymentProvider {
  /** Vai para invoices.provider e payment_events.provider, e é o :provider do webhook. */
  readonly name: string;
  createPixCharge(input: PixChargeInput): Promise<PixCharge>;
  cancelCharge(chargeId: string): Promise<void>;
  /** Valida a assinatura antes de ler o corpo; lança WebhookSignatureError ou WebhookPayloadError. */
  parseWebhook(headers: WebhookHeaders, rawBody: string): PaymentWebhookEvent;
}
