import { createPaymentProvider } from '../../payments/config';
import { createAdminClient } from '../supabaseAdmin';
import type { PaymentWebhookDeps } from './paymentWebhook';
import { supabasePaymentEventStore } from './store';

/**
 * Provedor do .env e o registro dos eventos com a service role. Só o server.ts chama isto;
 * sem PAYMENT_WEBHOOK_SECRET ou SUPABASE_SECRET_KEY a API não sobe e diz o que falta.
 */
export function createPaymentWebhookDeps(env: NodeJS.ProcessEnv = process.env): PaymentWebhookDeps {
  const provider = createPaymentProvider(env);
  return {
    providers: new Map([[provider.name, provider]]),
    store: supabasePaymentEventStore(createAdminClient(env)),
  };
}
