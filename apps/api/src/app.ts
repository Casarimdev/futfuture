import Fastify, { type FastifyServerOptions } from 'fastify';
import { requireUser } from './auth/requireUser';
import { createSupabaseUserAuth, type UserAuth } from './auth/userAuth';
import { readSupabaseEnv } from './env';
import { healthRoutes } from './routes/health';
import { meRoutes } from './routes/me';

export interface BuildAppOptions extends FastifyServerOptions {
  /** Validação do token do usuário. Padrão: Supabase com as variáveis do .env. Nos testes, um falso. */
  auth?: UserAuth;
}

export function buildApp({ auth, ...options }: BuildAppOptions = {}) {
  const app = Fastify(options);
  const userAuth = auth ?? createSupabaseUserAuth(readSupabaseEnv());

  app.decorateRequest('user', null);
  app.decorateRequest('supabase', null);

  app.register(healthRoutes);

  // Rotas protegidas: tudo registrado aqui dentro exige o token do usuário.
  app.register(async (protectedRoutes) => {
    protectedRoutes.addHook('preHandler', requireUser(userAuth));
    protectedRoutes.register(meRoutes);
  });

  return app;
}
