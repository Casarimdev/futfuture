import { buildApp } from './app';
import { readApiHost } from './env';
import { createNotificationSender } from './notifications/config';
import { createPaymentWebhookDeps } from './system/webhooks/deps';

const port = Number(process.env.API_PORT ?? 3333);
const app = buildApp({
  logger: true,
  paymentWebhook: createPaymentWebhookDeps(),
  // Lido na subida: .env errado para a API antes de aceitar comunicado.
  notificationSender: createNotificationSender(),
});

try {
  await app.listen({ port, host: readApiHost() });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
