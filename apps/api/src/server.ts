import { buildApp } from './app';
import { readApiHost, readGuardianPageUrl, readTrustProxy } from './env';
import { createNotificationSender } from './notifications/config';
import { createGuardianPageDeps } from './system/guardianPage/deps';
import { createPaymentWebhookDeps } from './system/webhooks/deps';

const port = Number(process.env.API_PORT ?? 3333);
const app = buildApp({
  logger: true,
  // Atrás de proxy (TRUST_PROXY=true), o IP de cada pessoa vem do X-Forwarded-For.
  trustProxy: readTrustProxy(),
  paymentWebhook: createPaymentWebhookDeps(),
  // Lido na subida: .env errado para a API antes de aceitar comunicado.
  notificationSender: createNotificationSender(),
  guardianPage: createGuardianPageDeps(),
  // Lido na subida: sem o endereço da página, a API não sobe e diz o que falta.
  guardianPageUrl: readGuardianPageUrl(),
});

try {
  await app.listen({ port, host: readApiHost() });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
