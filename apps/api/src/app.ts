import cors from '@fastify/cors';
import Fastify, { type FastifyServerOptions } from 'fastify';
import { announcementLinkFor, createAnnouncementLinkFor } from './announcements/announcementLink';
import { supabaseAnnouncementStore } from './announcements/store';
import { requireUser } from './auth/requireUser';
import { createSupabaseUserAuth, type UserAuth } from './auth/userAuth';
import { readCorsOrigins, readGuardianPageUrl, readSupabaseEnv } from './env';
import { registerErrorHandler } from './errors';
import { createNotificationSender } from './notifications/config';
import type { NotificationSender } from './notifications/sender';
import { announcementRoutes, type AnnouncementRouteDeps } from './routes/announcements';
import { guardianLinkRoutes } from './routes/guardianLinks';
import { healthRoutes } from './routes/health';
import { importRoutes } from './routes/imports';
import { meRoutes } from './routes/me';
import { tuitionRoutes } from './routes/tuition';
import { guardianPageRoutes, type GuardianPageDeps } from './system/guardianPage/route';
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
  /**
   * Página do responsável (leitura pelo token, com a service role). Sem ela a rota não existe;
   * o server.ts passa a do .env (createGuardianPageDeps), os testes passam uma falsa.
   */
  guardianPage?: GuardianPageDeps;
  /** Endereço da página do responsável. Padrão: GUARDIAN_PAGE_URL do .env, lido quando precisa. */
  guardianPageUrl?: string;
}

/**
 * Log de cada requisição só com método e caminho: sem IP, porta nem cabeçalhos (o IP é dado
 * pessoal e ninguém precisa dele no log).
 */
const requestSerializers = {
  req: (request: { method: string; url: string }) => ({
    method: request.method,
    url: request.url.split('?')[0],
  }),
};

function withSerializers(logger: FastifyServerOptions['logger']): FastifyServerOptions['logger'] {
  if (logger === true) return { serializers: requestSerializers };
  if (logger && typeof logger === 'object') {
    return { ...logger, serializers: { ...logger.serializers, ...requestSerializers } };
  }
  return logger;
}

/**
 * O endereço da página para o aviso do comunicado: o passado (o server.ts lê e exige na
 * subida) ou o do .env. Sem nenhum (testes da rota sem a página), o aviso sai sem link.
 */
function guardianPageUrlOrNull(given: string | undefined): string | null {
  if (given) return given;
  try {
    return readGuardianPageUrl();
  } catch {
    return null;
  }
}

export function buildApp({
  auth,
  corsOrigins,
  paymentWebhook,
  notificationSender,
  announcementStore,
  onAnnouncementBackground,
  guardianPage,
  guardianPageUrl,
  ...options
}: BuildAppOptions = {}) {
  const app = Fastify({ ...options, logger: withSerializers(options.logger) });
  const userAuth = auth ?? createSupabaseUserAuth(readSupabaseEnv());
  const origins = corsOrigins ?? readCorsOrigins();
  let sender = notificationSender;
  const announcements: AnnouncementRouteDeps = {
    sender: () => (sender ??= createNotificationSender()),
    store: announcementStore ?? supabaseAnnouncementStore,
    // Tarefa 17: o aviso leva o link da página, criado com o cliente de quem envia. Falha na
    // criação: o aviso sai sem link e o log leva só ids e o código.
    linkFor: (client, log) => {
      const pageUrl = guardianPageUrlOrNull(guardianPageUrl);
      if (!pageUrl) return announcementLinkFor;
      return createAnnouncementLinkFor(client, pageUrl, (input, code) =>
        log({
          school_id: input.schoolId,
          announcement_id: input.announcementId,
          code: 'announcement_link_failed',
          reason: code,
        }),
      );
    },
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

  // Sem login: quem chama é a página do responsável, com o token no corpo e limite de tentativas.
  if (guardianPage) app.register(guardianPageRoutes(guardianPage));

  // Rotas protegidas: tudo registrado aqui dentro exige o token do usuário.
  app.register(async (protectedRoutes) => {
    protectedRoutes.addHook('preHandler', requireUser(userAuth));
    protectedRoutes.register(meRoutes);
    protectedRoutes.register(importRoutes);
    protectedRoutes.register(tuitionRoutes);
    protectedRoutes.register(announcementRoutes(announcements));
    protectedRoutes.register(
      guardianLinkRoutes({ pageUrl: () => guardianPageUrl ?? readGuardianPageUrl() }),
    );
  });

  return app;
}
