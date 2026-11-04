import type { FastifyInstance } from 'fastify';
import { authedUser } from '../auth/requireUser';

export interface MeResponse {
  userId: string;
}

/** Rota protegida mínima: devolve quem está logado. */
export async function meRoutes(app: FastifyInstance) {
  app.get('/me', async (request): Promise<MeResponse> => ({ userId: authedUser(request).id }));
}
