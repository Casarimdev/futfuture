import { createNotificationSender } from '../../notifications/config';
import { createPaymentProvider } from '../../payments/config';
import { notifyPaid } from '../notifications/sendReminders';
import { supabaseNotificationStore } from '../notifications/store';
import { createAdminClient } from '../supabaseAdmin';
import type { PaymentWebhookDeps } from './paymentWebhook';
import { supabasePaymentEventStore } from './store';

/**
 * Provedor do .env e o registro dos eventos com a service role. Só o server.ts chama isto;
 * sem PAYMENT_WEBHOOK_SECRET, NOTIFICATION_SENDER ou SUPABASE_SECRET_KEY a API não sobe e diz o
 * que falta. O aviso de pago usa o envio de mensagens do .env (tarefa 14).
 */
export function createPaymentWebhookDeps(env: NodeJS.ProcessEnv = process.env): PaymentWebhookDeps {
  const provider = createPaymentProvider(env);
  const sender = createNotificationSender(env);
  const admin = createAdminClient(env);
  const notificationStore = supabaseNotificationStore(admin);
  return {
    providers: new Map([[provider.name, provider]]),
    store: supabasePaymentEventStore(admin),
    notifyPaid: (input, log) => notifyPaid(notificationStore, sender, { ...input, log }),
  };
}
