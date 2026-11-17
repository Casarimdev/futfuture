import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { authedUser } from '../auth/requireUser';
import { GuardianLinkError, issueGuardianLink } from '../guardianLinks/issue';

// Botões do dono na ficha do aluno (tarefa 17): "Enviar link da página" e "Desativar links da
// página". Com o token do usuário: as funções do banco conferem escola e papel.

export interface GuardianLinkRouteDeps {
  /** Endereço da página (GUARDIAN_PAGE_URL), lido quando a rota precisa. */
  pageUrl: () => string;
}

const idParams = z.object({ id: z.uuid() });

function sendError(
  request: FastifyRequest,
  reply: FastifyReply,
  error: { code?: string | null; hint?: string | null },
  op: string,
) {
  const code = error.code ?? null;
  const hint = error.hint && /^[a-z_]{1,40}$/.test(error.hint) ? error.hint : null;
  request.log.warn({ code, hint }, `${op}_failed`);
  if (code === '42501') return reply.code(403).send({ error: 'forbidden' });
  if (hint === 'guardian_not_found') return reply.code(404).send({ error: hint });
  return reply.code(500).send({ error: 'unknown' });
}

export function guardianLinkRoutes(deps: GuardianLinkRouteDeps) {
  return async (app: FastifyInstance) => {
    app.post('/guardians/:id/page-link', async (request, reply) => {
      authedUser(request);
      const params = idParams.safeParse(request.params);
      if (!params.success) return reply.code(400).send({ error: 'invalid_request' });
      // Lido antes do banco: .env sem o endereço não gasta um link.
      const pageUrl = deps.pageUrl();
      try {
        const link = await issueGuardianLink(request.supabase!, params.data.id, pageUrl);
        reply.header('cache-control', 'no-store');
        return link;
      } catch (error) {
        if (error instanceof GuardianLinkError) {
          return sendError(request, reply, error, 'issue_guardian_link');
        }
        throw error;
      }
    });

    app.post('/guardians/:id/page-link/revoke', async (request, reply) => {
      authedUser(request);
      const params = idParams.safeParse(request.params);
      if (!params.success) return reply.code(400).send({ error: 'invalid_request' });
      const { data, error } = await request.supabase!.rpc('revoke_guardian_links', {
        p_guardian_id: params.data.id,
      });
      if (error) return sendError(request, reply, error, 'revoke_guardian_links');
      return { revoked: typeof data === 'number' ? data : 0 };
    });
  };
}
