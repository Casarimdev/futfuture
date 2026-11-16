/** Quem recebe e qual cobrança: o link pessoal do responsável leva para a cobrança. */
export interface PaymentLinkInput {
  schoolId: string;
  guardianId: string;
  invoiceId: string;
}

export type PaymentLinkFor = (input: PaymentLinkInput) => Promise<string | null>;

/**
 * Link de pagamento que vai nas mensagens. Hoje devolve `null` e as mensagens saem na versão sem
 * link: a página do responsável (link pessoal com token seguro e expirável) é da tarefa 17, que
 * liga esta função.
 */
export const paymentLinkFor: PaymentLinkFor = async () => null;
