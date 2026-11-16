import cors from '@fastify/cors';
import Fastify, { type FastifyServerOptions } from 'fastify';
import { supabaseAnnouncementStore } from './announcements/store';
import { requireUser } from './auth/requireUser';
import { createSupabaseUserAuth, type UserAuth } from './auth/userAuth';
import { readCorsOrigins, readSupabaseEnv } from './env';
import { registerErrorHandler } from './errors';
import { createNotificationSender } from './notifications/config';
import type { NotificationSender } from './notifications/sender';
import { announcementRoutes, type AnnouncementRouteDeps } from './routes/announcements';
import { healthRoutes } from './routes/health';
import { importRoutes } from './routes/imports';
import { meRoutes } from './routes/me';
import { tuitionRoutes } from './routes/tuition';
import { paymentWebhookRoutes, type PaymentWebhookDeps } from './system/webhooks/paymentWebhook';

export interface BuildAppOptions extends FastifyServerOptions {
  /** Validação do token do usuário. Padrão: Supabase com as variáveis do .env. Nos testes, um falso. */
  auth?: UserAuth;
  /** Origens do navegador que podem chamar a API. Padrão: API_CORS_ORIGINS do .env. */
  corsOrigins?: string[];
  /**
   * Webhook de pagamento (provedor e registro dos eventos). Sem ele a rota não existe; o
   * server.ts passa o do .env (createPaymentWebhookDeps), os testes passam um falso.
   */
  paymentWebhook?: PaymentWebhookDeps;
  /**
   * Envio das mensagens dos comunicados. Padrão: o do .env (NOTIFICATION_SENDER), lido na
   * primeira vez que precisa. Nos testes, o fake.
   */
  notificationSender?: NotificationSender;
  /** Store dos comunicados com o cliente do usuário. Nos testes, um em memória. */
  announcementStore?: AnnouncementRouteDeps['store'];
  /** Cada envio de comunicado em segundo plano, quando começa. Só os testes usam. */
  onAnnouncementBackground?: AnnouncementRouteDeps['onBackground'];
}

export function buildApp({
  auth,
  corsOrigins,
  paymentWebhook,
  notificationSender,
  announcementStore,
  onAnnouncementBackground,
  ...options
}: BuildAppOptions = {}) {
  const app = Fastify(options);
  const userAuth = auth ?? createSupabaseUserAuth(readSupabaseEnv());
  const origins = corsOrigins ?? readCorsOrigins();
  let sender = notificationSender;
  const announcements: AnnouncementRouteDeps = {
    sender: () => (sender ??= createNotificationSender()),
    store: announcementStore ?? supabaseAnnouncementStore,
    ...(onAnnouncementBackground ? { onBackground: onAnnouncementBackground } : {}),
  };

  registerErrorHandler(app);

  // Só as origens da lista; nenhuma outra recebe os cabeçalhos de CORS.
  app.register(cors, {
    origin: origins.length > 0 ? origins : false,
    methods: ['GET', 'POST', 'PUT'],
    allowedHeaders: ['authorization', 'content-type'],
    maxAge: 600,
  });

  app.decorateRequest('user', null);
  app.decorateRequest('supabase', null);

  app.register(healthRoutes);

  // Sem login: quem chama é o provedor, e a rota valida a assinatura antes de tudo.
  if (paymentWebhook) app.register(paymentWebhookRoutes(paymentWebhook));

  // Rotas protegidas: tudo registrado aqui dentro exige o token do usuário.
  app.register(async (protectedRoutes) => {
    protectedRoutes.addHook('preHandler', requireUser(userAuth));
    protectedRoutes.register(meRoutes);
    protectedRoutes.register(importRoutes);
    protectedRoutes.register(tuitionRoutes);
    protectedRoutes.register(announcementRoutes(announcements));
  });

  return app;
}
