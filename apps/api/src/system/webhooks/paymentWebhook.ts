import { createHash } from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';
import {
  WebhookPayloadError,
  type PaymentProvider,
  type PaymentWebhookEvent,
} from '../../payments/provider';
import type { JobLog } from '../jobs/generateMonthlyInvoices';
import { StoreError } from '../storeError';
import type { PaymentEventStore } from './store';

/** Corpo maior que isso nem é lido (413). Um evento de Pix tem poucos KB. */
export const WEBHOOK_BODY_LIMIT = 64 * 1024;

export interface PaymentWebhookDeps {
  /** Por nome (`provider.name`), que é o :provider do endereço. */
  providers: ReadonlyMap<string, PaymentProvider>;
  store: PaymentEventStore;
  /**
   * Aviso de pagamento confirmado ao responsável (tarefa 14), só quando o evento deu baixa. Fora
   * do horário de envio fica para o job. Falha aqui só vai para o log: a resposta continua 200.
   */
  notifyPaid?: (input: { schoolId: string; invoiceId: string }, log: JobLog) => Promise<string>;
}

/**
 * POST /webhooks/payments/:provider, sem login (quem chama é o provedor).
 *   1. Valida a assinatura sobre o corpo cru. Falhou: 401, nada é gravado.
 *   2. record_payment_event: grava o evento e dá baixa numa transação; evento repetido não
 *      muda nada (a trava é a unicidade de (provider, provider_event_id) no banco).
 *   3. 200 para todo evento gravado ou repetido. Erro do banco: 500, e o provedor manda de novo.
 *   4. Se deu baixa, avisa o responsável (notifyPaid), sem mudar a resposta.
 * O log leva só ids, códigos e status: nunca o corpo, cabeçalhos, nome, telefone ou CPF.
 */
export function paymentWebhookRoutes(deps: PaymentWebhookDeps): FastifyPluginAsync {
  return async (app) => {
    // Só nesta rota (plugin encapsulado): o corpo chega como texto, sem JSON.parse, porque a
    // assinatura é sobre os bytes exatos.
    app.removeAllContentTypeParsers();
    app.addContentTypeParser(
      'application/json',
      { parseAs: 'string', bodyLimit: WEBHOOK_BODY_LIMIT },
      (_request, body, done) => done(null, body),
    );

    app.post<{ Params: { provider: string } }>(
      '/webhooks/payments/:provider',
      async (request, reply) => {
        const provider = deps.providers.get(request.params.provider);
        if (!provider) return reply.code(404).send({ error: 'not_found' });

        const rawBody = typeof request.body === 'string' ? request.body : '';
        let event: PaymentWebhookEvent;
        try {
          event = provider.parseWebhook(request.headers, rawBody);
        } catch (error) {
          // Qualquer erro que não seja de formato conta como assinatura inválida: nada é gravado.
          const reason =
            error instanceof WebhookPayloadError ? 'invalid_payload' : 'invalid_signature';
          request.log.warn({ provider: provider.name, reason }, 'payment_webhook_refused');
          return reply.code(reason === 'invalid_payload' ? 400 : 401).send({ error: reason });
        }

        const result = await deps.store.record({
          provider: provider.name,
          ...event,
          bodySha256: createHash('sha256').update(rawBody, 'utf8').digest('hex'),
        });
        request.log.info(
          {
            provider: provider.name,
            event_id: event.eventId,
            type: event.type,
            charge_id: event.chargeId,
            outcome: result.outcome,
            invoice_id: result.invoiceId,
            school_id: result.schoolId,
          },
          'payment_webhook',
        );

        if (result.outcome === 'paid' && result.schoolId && result.invoiceId && deps.notifyPaid) {
          const ids = { school_id: result.schoolId, invoice_id: result.invoiceId };
          try {
            const notice = await deps.notifyPaid(
              { schoolId: result.schoolId, invoiceId: result.invoiceId },
              (entry) => request.log.info(entry, 'notification'),
            );
            request.log.info({ ...ids, notice }, 'payment_paid_notice');
          } catch (error) {
            const code = error instanceof StoreError ? error.code : 'unknown';
            request.log.warn({ ...ids, code }, 'payment_paid_notice_failed');
          }
        }
        return reply.code(200).send({ received: true });
      },
    );
  };
}
