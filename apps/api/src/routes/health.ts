import type { FastifyInstance } from 'fastify';
import type { HealthResponse } from '@futfuture/shared';

export async function healthRoutes(app: FastifyInstance) {
  app.get('/health', async (): Promise<HealthResponse> => ({ status: 'ok' }));
}
