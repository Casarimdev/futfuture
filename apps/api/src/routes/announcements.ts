import {
  announcementRequestSchema,
  type AnnouncementStatus,
  type CreateAnnouncementResponse,
} from '@futfuture/shared';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { AnnouncementLinkFor } from '../announcements/announcementLink';
import {
  claimAnnouncement,
  claimedGuardians,
  errorCode,
  sendClaimed,
  type AnnouncementLog,
  type ClaimedAnnouncement,
} from '../announcements/deliver';
import { StoreError, type AnnouncementStore } from '../announcements/store';
import { authedUser } from '../auth/requireUser';
import type { NotificationSender } from '../notifications/sender';

// Comunicados (tarefa 16). Tudo com o token do usuário: as funções do banco conferem escola e
// papel (só dono e admin). Nada aqui usa a service role. No horário (08:00 às 21:00 no fuso
// da escola) a rota reserva o envio, responde na hora e manda em segundo plano; fora dele fica
// agendado e o job send-announcements manda às 08:00.

export interface AnnouncementRouteDeps {
  /** Envio das mensagens; lido na primeira vez que precisa (o .env errado vira 500). */
  sender: () => NotificationSender;
  /** Store com o cliente do usuário. */
  store: (client: SupabaseClient) => AnnouncementStore;
  /**
   * Link do aviso, criado com o cliente de quem envia (dono ou admin). Sem ele, o aviso sai
   * sem link.
   */
  linkFor?: (client: SupabaseClient, log: AnnouncementLog) => AnnouncementLinkFor;
  /** Cada envio em segundo plano, quando começa (os testes esperam por ele). */
  onBackground?: (task: Promise<void>) => void;
}

const JOB = 'announcement-send';

/** Texto de até 1500 letras com emoji cabe com folga. */
const BODY_LIMIT = 32 * 1024;

const idParams = z.object({ id: z.uuid() });

interface DbError {
  code?: string;
  hint?: string;
}

const RULE_HINTS = new Set([
  'announcement_invalid',
  'announcement_no_recipients',
  'class_group_archived',
  'announcement_not_scheduled',
]);

const NOT_FOUND_HINTS = new Set(['class_group_not_found', 'announcement_not_found']);

/** Só `code` e `hint` (fixos, sem texto digitado). `message` e `details` nunca são lidos. */
function sendDbError(request: FastifyRequest, reply: FastifyReply, error: DbError, op: string) {
  const code = error.code ?? null;
  const hint = error.hint && /^[a-z_]{1,40}$/.test(error.hint) ? error.hint : null;
  request.log.warn({ code, hint }, `${op}_failed`);
  if (code === '42501') return reply.code(403).send({ error: 'forbidden' });
  if (hint && NOT_FOUND_HINTS.has(hint)) return reply.code(404).send({ error: hint });
  if (hint && RULE_HINTS.has(hint)) return reply.code(400).send({ error: hint });
  // Check da tabela (título ou texto fora da regra): o detalhe do banco traz o texto, então só
  // o código fixo sai daqui.
  if (code === '23514' || code === '22023') {
    return reply.code(400).send({ error: 'announcement_invalid' });
  }
  return reply.code(500).send({ error: 'unknown' });
}

/** Só os caminhos dos campos com problema, nunca os valores. */
function sendInvalid(request: FastifyRequest, reply: FastifyReply, error: z.ZodError, op: string) {
  request.log.info(
    { issues: error.issues.slice(0, 5).map((issue) => issue.path.join('.')) },
    `${op}_invalid`,
  );
  return reply.code(400).send({ error: 'invalid_request' });
}

const createdSchema = z.object({
  id: z.uuid(),
  status: z.enum(['scheduled', 'sent', 'cancelled']),
  send_at: z.string(),
  duplicate: z.boolean(),
});

export function announcementRoutes(deps: AnnouncementRouteDeps) {
  return async function routes(app: FastifyInstance) {
    // Envios em segundo plano ainda rodando: ao desligar, a API espera eles terminarem.
    const pending = new Set<Promise<void>>();
    app.addHook('onClose', async () => {
      await Promise.allSettled([...pending]);
    });

    /**
     * Manda o que foi reservado depois da resposta. Nenhum erro daqui derruba a API: vai só para
     * o log, com ids e código. Se o processo cair no meio, as linhas que ficaram `queued`
     * aparecem como "não recebeu" depois de 15 minutos (announcement_deliveries).
     */
    function sendInBackground(request: FastifyRequest, reserved: ClaimedAnnouncement) {
      const log = (entry: Record<string, string | number>) =>
        request.log.info(entry, 'announcement_delivery');
      const task = (async () => {
        try {
          await sendClaimed(deps.store(request.supabase!), deps.sender(), reserved, {
            job: JOB,
            log,
            ...(deps.linkFor ? { linkFor: deps.linkFor(request.supabase!, log) } : {}),
          });
        } catch (error) {
          request.log.error(
            { announcement_id: reserved.announcement.id, code: errorCode(error) },
            'announcement_delivery_failed',
          );
        }
      })();
      pending.add(task);
      void task.finally(() => pending.delete(task));
      deps.onBackground?.(task);
    }

    app.post('/announcements', { bodyLimit: BODY_LIMIT }, async (request, reply) => {
      authedUser(request);
      const body = announcementRequestSchema.safeParse(request.body);
      if (!body.success) return sendInvalid(request, reply, body.error, 'create_announcement');
      const input = body.data;

      const { data, error } = await request.supabase!.rpc('create_announcement', {
        p_school_id: input.schoolId,
        p_request_id: input.requestId,
        p_title: input.title,
        p_body: input.body,
        p_class_group_ids: input.classGroupIds,
      });
      if (error) return sendDbError(request, reply, error, 'create_announcement');
      const created = createdSchema.safeParse(data);
      if (!created.success) {
        request.log.error('create_announcement_invalid_response');
        return reply.code(500).send({ error: 'unknown' });
      }

      let status: AnnouncementStatus = created.data.status;
      let reserved: ClaimedAnnouncement | null = null;
      if (status === 'scheduled') {
        // Primeira parte, antes de responder: a reserva. Quem decide se já pode sair é o banco
        // (send_at <= now() dele): o relógio da API pode estar adiantado ou atrasado.
        try {
          reserved = await claimAnnouncement(deps.store(request.supabase!), created.data.id);
          status = reserved.status;
        } catch (claimError) {
          if (!(claimError instanceof StoreError && claimError.code === 'announcement_not_due')) {
            // Gravado e não reservado: o job send-announcements pega o que ficou agendado.
            request.log.error(
              { announcement_id: created.data.id, code: errorCode(claimError) },
              'announcement_claim_failed',
            );
          }
        }
      }

      const response: CreateAnnouncementResponse = {
        id: created.data.id,
        status,
        sendAt: created.data.send_at,
        duplicate: created.data.duplicate,
        recipients: reserved ? claimedGuardians(reserved.claimed) : 0,
      };
      reply.code(created.data.duplicate ? 200 : 201).send(response);

      // Segunda parte, depois da resposta: o envio, no mesmo processo, sem a tela esperar.
      if (reserved && reserved.claimed.length > 0) {
        sendInBackground(request, reserved);
      }
      return reply;
    });

    app.post('/announcements/:id/cancel', async (request, reply) => {
      authedUser(request);
      const params = idParams.safeParse(request.params);
      if (!params.success) return sendInvalid(request, reply, params.error, 'cancel_announcement');
      const { data, error } = await request.supabase!.rpc('cancel_announcement', {
        p_id: params.data.id,
      });
      if (error) return sendDbError(request, reply, error, 'cancel_announcement');
      const parsed = z.object({ id: z.uuid(), status: z.literal('cancelled') }).safeParse(data);
      if (!parsed.success) return reply.code(500).send({ error: 'unknown' });
      return reply.send(parsed.data);
    });
  };
}
