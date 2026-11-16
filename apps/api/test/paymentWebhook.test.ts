import { Writable } from 'node:stream';
import { createHash } from 'node:crypto';
import Fastify from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { FAKE_SIGNATURE_HEADER, FakePaymentProvider } from '../src/payments/fakeProvider';
import { StoreError } from '../src/system/storeError';
import {
  paymentWebhookRoutes,
  WEBHOOK_BODY_LIMIT,
  type PaymentWebhookDeps,
} from '../src/system/webhooks/paymentWebhook';
import type {
  PaymentEventStore,
  RecordedPaymentEvent,
  RecordResult,
} from '../src/system/webhooks/store';
import { fakeAuth } from './fakeAuth';

const SECRET = 'segredo-de-teste-com-mais-de-32-caracteres';
const INVOICE = '33333333-3333-4333-8333-333333333333';
const SCHOOL = '99999999-9999-4999-8999-999999999999';
const URL = '/webhooks/payments/fake';

// Dados fictícios que um provedor real poderia mandar e que não podem aparecer em log.
const PAYER_NAME = 'Pagadora Fictícia';
const PAYER_DOCUMENT = '12345678909';

const apps: ReturnType<typeof buildApp>[] = [];
afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

/** Imita a trava do banco: o mesmo (provider, evento) só é processado uma vez. */
class MemoryEventStore implements PaymentEventStore {
  calls: RecordedPaymentEvent[] = [];
  seen = new Set<string>();
  fail = false;

  async record(event: RecordedPaymentEvent): Promise<RecordResult> {
    this.calls.push(event);
    if (this.fail) throw new StoreError('57014');
    const key = `${event.provider}:${event.eventId}`;
    if (this.seen.has(key)) return { outcome: 'duplicate', invoiceId: null, schoolId: null };
    this.seen.add(key);
    return { outcome: 'paid', invoiceId: INVOICE, schoolId: SCHOOL };
  }
}

const provider = new FakePaymentProvider(SECRET);

function setup(notifyPaid?: PaymentWebhookDeps['notifyPaid']) {
  const store = new MemoryEventStore();
  const deps: PaymentWebhookDeps = {
    providers: new Map([[provider.name, provider]]),
    store,
    ...(notifyPaid ? { notifyPaid } : {}),
  };
  const logs: string[] = [];
  const stream = new Writable({
    write(chunk, _encoding, done) {
      logs.push(String(chunk));
      done();
    },
  });
  const app = buildApp({
    auth: fakeAuth(),
    corsOrigins: [],
    paymentWebhook: deps,
    logger: { level: 'trace', stream },
  });
  apps.push(app);
  return { app, store, logs };
}

function paidBody(id = 'evt_1', amount = 98765) {
  return JSON.stringify({
    id,
    type: 'charge.paid',
    data: { charge_id: `fake_${INVOICE}`, amount_cents: amount, paid_at: '2026-11-20T14:59:00Z' },
    payer: { name: PAYER_NAME, document: PAYER_DOCUMENT },
  });
}

function send(app: ReturnType<typeof buildApp>, body: string, signature = provider.sign(body)) {
  return app.inject({
    method: 'POST',
    url: URL,
    headers: { 'content-type': 'application/json', [FAKE_SIGNATURE_HEADER]: signature },
    payload: body,
  });
}

describe('aviso de pagamento confirmado (tarefa 14)', () => {
  it('evento que deu baixa chama o aviso uma vez, com a escola e a cobrança', async () => {
    const calls: unknown[] = [];
    const { app } = setup(async (input) => {
      calls.push(input);
      return 'sent';
    });
    expect((await send(app, paidBody('evt_n1'))).statusCode).toBe(200);
    // O mesmo evento de novo: duplicate, sem aviso.
    expect((await send(app, paidBody('evt_n1'))).statusCode).toBe(200);
    expect(calls).toEqual([{ schoolId: SCHOOL, invoiceId: INVOICE }]);
  });

  it('o aviso falhando não muda a resposta e o log leva só ids e código', async () => {
    const { app, logs } = setup(async () => {
      throw new StoreError('57014');
    });
    const response = await send(app, paidBody('evt_n2'));
    expect(response.statusCode).toBe(200);
    const failure = logs
      .map((l) => JSON.parse(l))
      .find((l) => l.msg === 'payment_paid_notice_failed');
    expect(failure).toMatchObject({ school_id: SCHOOL, invoice_id: INVOICE, code: '57014' });
    expect(logs.join(' ')).not.toContain(PAYER_NAME);
  });

  it('erro qualquer no aviso vira "unknown" no log, sem a mensagem', async () => {
    const { app, logs } = setup(async () => {
      throw new Error(`falhou para ${PAYER_NAME}`);
    });
    expect((await send(app, paidBody('evt_n3'))).statusCode).toBe(200);
    expect(logs.join(' ')).toContain('"code":"unknown"');
    expect(logs.join(' ')).not.toContain(PAYER_NAME);
  });
});

describe('POST /webhooks/payments/:provider', () => {
  it('evento assinado: 200, e o store recebe o evento normalizado e o sha256 do corpo', async () => {
    const { app, store } = setup();
    const body = paidBody();
    const response = await send(app, body);

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ received: true });
    expect(store.calls).toEqual([
      {
        provider: 'fake',
        eventId: 'evt_1',
        type: 'charge.paid',
        chargeId: `fake_${INVOICE}`,
        amountCents: 98765,
        occurredAt: new Date('2026-11-20T14:59:00Z'),
        bodySha256: createHash('sha256').update(body, 'utf8').digest('hex'),
      },
    ]);
  });

  it('assinatura inválida: 401 e nada chega ao store', async () => {
    const { app, store } = setup();
    const body = paidBody();
    const wrong = new FakePaymentProvider('outro-segredo-com-mais-de-32-caracteres!!');

    expect((await send(app, body, wrong.sign(body))).statusCode).toBe(401);
    expect((await send(app, body, 't=1,v1=abc')).statusCode).toBe(401);
    const noHeader = await app.inject({
      method: 'POST',
      url: URL,
      headers: { 'content-type': 'application/json' },
      payload: body,
    });
    expect(noHeader.statusCode).toBe(401);
    expect(noHeader.json()).toEqual({ error: 'invalid_signature' });
    expect(store.calls).toEqual([]);
  });

  it('assinatura certa e corpo inválido: 400 e nada chega ao store', async () => {
    const { app, store } = setup();
    const body = JSON.stringify({ id: 'evt_1', type: 'charge.paid', data: {} });
    const response = await send(app, body);
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'invalid_payload' });
    expect(store.calls).toEqual([]);
  });

  it('o mesmo evento duas vezes: 200 nas duas, a segunda não processa', async () => {
    const { app, store, logs } = setup();
    const body = paidBody();
    expect((await send(app, body)).statusCode).toBe(200);
    expect((await send(app, body)).statusCode).toBe(200);
    const outcomes = logs
      .map((line) => JSON.parse(line) as { msg?: string; outcome?: string })
      .filter((entry) => entry.msg === 'payment_webhook')
      .map((entry) => entry.outcome);
    expect(outcomes).toEqual(['paid', 'duplicate']);
    expect(store.calls).toHaveLength(2);
  });

  it('provedor desconhecido: 404', async () => {
    const { app, store } = setup();
    const body = paidBody();
    const response = await app.inject({
      method: 'POST',
      url: '/webhooks/payments/asaas',
      headers: { 'content-type': 'application/json', [FAKE_SIGNATURE_HEADER]: provider.sign(body) },
      payload: body,
    });
    expect(response.statusCode).toBe(404);
    expect(store.calls).toEqual([]);
  });

  it('corpo acima do limite: 413; outro content-type: 415', async () => {
    const { app, store } = setup();
    const big = JSON.stringify({
      id: 'evt_1',
      type: 'charge.other',
      pad: 'x'.repeat(WEBHOOK_BODY_LIMIT),
    });
    expect((await send(app, big)).statusCode).toBe(413);

    const body = paidBody();
    const form = await app.inject({
      method: 'POST',
      url: URL,
      headers: { 'content-type': 'text/plain', [FAKE_SIGNATURE_HEADER]: provider.sign(body) },
      payload: body,
    });
    expect(form.statusCode).toBe(415);
    expect(store.calls).toEqual([]);
  });

  it('erro do banco: 500 (o provedor manda de novo)', async () => {
    const { app, store } = setup();
    store.fail = true;
    const response = await send(app, paidBody());
    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({ error: 'unknown' });
  });

  it('o log não leva corpo, assinatura nem dado do pagador', async () => {
    const { app, logs } = setup();
    const body = paidBody();
    const signature = provider.sign(body);
    await send(app, body, signature);
    await send(app, body, 't=1,v1=abc');
    await send(app, JSON.stringify({ id: 'x', payer: PAYER_NAME }));

    const all = logs.join('\n');
    expect(all).toContain('payment_webhook');
    expect(all).toContain('payment_webhook_refused');
    for (const secret of [PAYER_NAME, PAYER_DOCUMENT, signature, SECRET, '98765']) {
      expect(all).not.toContain(secret);
    }
  });

  it('sem paymentWebhook a rota não existe', async () => {
    const app = buildApp({ auth: fakeAuth(), corsOrigins: [], logger: false });
    apps.push(app);
    const body = paidBody();
    const response = await send(app, body);
    expect(response.statusCode).toBe(404);
  });

  it('o corpo como texto vale só no webhook: as outras rotas continuam lendo JSON', async () => {
    const app = Fastify();
    apps.push(app as unknown as ReturnType<typeof buildApp>);
    app.register(paymentWebhookRoutes({ providers: new Map(), store: new MemoryEventStore() }));
    app.post('/outra', async (request) => ({ type: typeof request.body }));
    const response = await app.inject({
      method: 'POST',
      url: '/outra',
      headers: { 'content-type': 'application/json' },
      payload: '{"a":1}',
    });
    expect(response.json()).toEqual({ type: 'object' });
  });
});
