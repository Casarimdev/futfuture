import { guardianPageRequestSchema, isGuardianLinkToken } from '@futfuture/shared';
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import { StoreError } from '../storeError';
import { GuardianPageLimiter } from './rateLimit';
import type { GuardianPageStore } from './store';

/** O corpo é só `{ token }` (43 caracteres): 1 KB sobra. */
export const GUARDIAN_PAGE_BODY_LIMIT = 1024;

export interface GuardianPageDeps {
  store: GuardianPageStore;
  limiter?: GuardianPageLimiter;
}

type Outcome = 'ok' | 'invalid' | 'limited' | 'error';

/**
 * POST /guardian-page, sem login: a página do responsável manda o token no corpo (nunca na URL,
 * que vai para o log de requisições). Respostas:
 *   200 com os dados do responsável do link;
 *   404 `{ error: 'link_invalid' }` para token errado, vencido, desativado ou fora do formato
 *       (o mesmo corpo nos quatro casos: não revela se o link existiu);
 *   429 `{ error: 'too_many_attempts' }` depois de muitos inválidos ou pedidos do mesmo IP.
 *       Token válido só é barrado pelo limite geral.
 * O log leva só o resultado: nunca o token, o IP ou quem é o responsável.
 */
export function guardianPageRoutes(deps: GuardianPageDeps): FastifyPluginAsync {
  const limiter = deps.limiter ?? new GuardianPageLimiter();

  return async (app) => {
    app.addHook('onSend', async (_request, reply, payload) => {
      reply.header('cache-control', 'no-store');
      reply.header('referrer-policy', 'no-referrer');
      return payload;
    });

    app.post('/guardian-page', { bodyLimit: GUARDIAN_PAGE_BODY_LIMIT }, async (request, reply) => {
      const ip = request.ip;
      const done = (outcome: Outcome) => request.log.info({ outcome }, 'guardian_page');

      const limited = () => {
        done('limited');
        return reply
          .code(429)
          .header('retry-after', String(limiter.retryAfterSeconds(ip)))
          .send({ error: 'too_many_attempts' });
      };
      const invalid = () => {
        if (!limiter.invalid(ip)) return limited();
        done('invalid');
        return reply.code(404).send({ error: 'link_invalid' });
      };

      if (!limiter.hit(ip)) return limited();

      const body = guardianPageRequestSchema.safeParse(request.body);
      if (!body.success || !isGuardianLinkToken(body.data.token)) return invalid();

      let page;
      try {
        page = await deps.store.access(body.data.token);
      } catch (error) {
        return failed(request, reply, error, done);
      }
      if (!page) return invalid();
      done('ok');
      return reply.code(200).send(page);
    });
  };
}

function failed(
  request: FastifyRequest,
  reply: FastifyReply,
  error: unknown,
  done: (outcome: Outcome) => void,
) {
  const code = error instanceof StoreError ? error.code : 'unknown';
  request.log.warn({ code }, 'guardian_page_failed');
  done('error');
  return reply.code(500).send({ error: 'unknown' });
}
