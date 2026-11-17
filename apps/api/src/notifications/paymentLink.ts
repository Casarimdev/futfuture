import type { SupabaseClient } from '@supabase/supabase-js';
import { GuardianLinkError, issueGuardianLink } from '../guardianLinks/issue';

/** Quem recebe e qual cobrança: o link pessoal do responsável leva para a cobrança. */
export interface PaymentLinkInput {
  schoolId: string;
  guardianId: string;
  invoiceId: string;
}

export type PaymentLinkFor = (input: PaymentLinkInput) => Promise<string | null>;

/** Sem link: as mensagens saem na versão sem link. Padrão quando ninguém liga o link. */
export const paymentLinkFor: PaymentLinkFor = async () => null;

/**
 * Link de pagamento das mensagens (tarefa 17): um link pessoal novo por mensagem
 * (issue_guardian_link), para a página do responsável, onde estão as cobranças em aberto.
 * `client`: o da service role nos jobs. Se a emissão falhar, devolve `null` (a mensagem sai na
 * versão sem link, o lembrete chega mesmo assim) e `onError` recebe só o código.
 */
export function createPaymentLinkFor(
  client: SupabaseClient,
  pageUrl: string,
  onError: (input: PaymentLinkInput, code: string) => void = () => undefined,
): PaymentLinkFor {
  return async (input) => {
    try {
      return (await issueGuardianLink(client, input.guardianId, pageUrl)).url;
    } catch (error) {
      onError(input, error instanceof GuardianLinkError ? (error.hint ?? error.code) : 'unknown');
      return null;
    }
  };
}
