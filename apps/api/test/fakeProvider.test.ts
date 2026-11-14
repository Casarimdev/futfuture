import { describe, expect, it } from 'vitest';
import { createPaymentProvider } from '../src/payments/config';
import {
  FAKE_SIGNATURE_HEADER,
  FakePaymentProvider,
  type FakeEventBody,
} from '../src/payments/fakeProvider';
import { WebhookPayloadError, WebhookSignatureError } from '../src/payments/provider';

const SECRET = 'segredo-de-teste-com-mais-de-32-caracteres';
const NOW = new Date('2026-11-20T15:00:00Z');
const INVOICE = '33333333-3333-4333-8333-333333333333';

function provider(secret = SECRET, now = NOW) {
  return new FakePaymentProvider(secret, () => now);
}

const paid: FakeEventBody = {
  id: 'evt_1',
  type: 'charge.paid',
  data: { charge_id: `fake_${INVOICE}`, amount_cents: 15000, paid_at: '2026-11-20T14:59:00Z' },
};

function signed(body: unknown, signer = provider(), at = NOW) {
  const raw = typeof body === 'string' ? body : JSON.stringify(body);
  return { raw, headers: { [FAKE_SIGNATURE_HEADER]: signer.sign(raw, at) } };
}

describe('FakePaymentProvider.parseWebhook', () => {
  it('aceita o evento assinado e devolve o pagamento normalizado', () => {
    const { raw, headers } = signed(paid);
    expect(provider().parseWebhook(headers, raw)).toEqual({
      eventId: 'evt_1',
      type: 'charge.paid',
      chargeId: `fake_${INVOICE}`,
      amountCents: 15000,
      occurredAt: new Date('2026-11-20T14:59:00Z'),
    });
  });

  it('outro tipo de evento vem sem cobrança nem valor', () => {
    const { raw, headers } = signed({ id: 'evt_2', type: 'charge.expired' });
    expect(provider().parseWebhook(headers, raw)).toEqual({
      eventId: 'evt_2',
      type: 'charge.expired',
      chargeId: null,
      amountCents: null,
      occurredAt: null,
    });
  });

  it('assinatura de 6 minutos atrás ou à frente é recusada; dentro de 5, aceita', () => {
    const { raw } = signed(paid);
    const p = provider();
    for (const minutes of [-6, 6]) {
      const at = new Date(NOW.getTime() + minutes * 60_000);
      expect(() => p.parseWebhook({ [FAKE_SIGNATURE_HEADER]: p.sign(raw, at) }, raw)).toThrow(
        WebhookSignatureError,
      );
    }
    const at = new Date(NOW.getTime() - 4 * 60_000);
    expect(p.parseWebhook({ [FAKE_SIGNATURE_HEADER]: p.sign(raw, at) }, raw).eventId).toBe('evt_1');
  });

  const refused: [string, () => { raw: string; headers: Record<string, string | string[]> }][] = [
    ['sem cabeçalho', () => ({ raw: JSON.stringify(paid), headers: {} })],
    [
      'cabeçalho em outro formato',
      () => ({ raw: JSON.stringify(paid), headers: { [FAKE_SIGNATURE_HEADER]: 'abc' } }),
    ],
    [
      'cabeçalho repetido',
      () => {
        const { raw, headers } = signed(paid);
        const value = headers[FAKE_SIGNATURE_HEADER]!;
        return { raw, headers: { [FAKE_SIGNATURE_HEADER]: [value, value] } };
      },
    ],
    ['segredo errado', () => signed(paid, provider('outro-segredo-com-mais-de-32-caracteres!!'))],
    [
      'corpo alterado em um caractere',
      () => {
        const { raw, headers } = signed(paid);
        return { raw: raw.replace('15000', '15001'), headers };
      },
    ],
    [
      'assinatura de outro corpo',
      () => {
        const other = signed({ ...paid, id: 'evt_9' });
        return { raw: JSON.stringify(paid), headers: other.headers };
      },
    ],
  ];

  it.each(refused)('recusa: %s', (_label, make) => {
    const { raw, headers } = make();
    expect(() => provider().parseWebhook(headers, raw)).toThrow(WebhookSignatureError);
  });

  it.each([
    ['JSON quebrado', '{"id": "evt_1",'],
    ['pagamento sem valor', { id: 'evt_1', type: 'charge.paid', data: { charge_id: 'x' } }],
    ['valor com centavo quebrado', { ...paid, data: { ...paid.data, amount_cents: 150.5 } }],
    ['tipo fora do formato', { id: 'evt_1', type: 'Charge Paid!' }],
    ['sem id', { type: 'charge.expired' }],
  ])('assinatura certa e corpo inválido (%s) → erro de formato', (_label, body) => {
    const { raw, headers } = signed(body);
    expect(() => provider().parseWebhook(headers, raw)).toThrow(WebhookPayloadError);
  });

  it('segredo curto não constrói', () => {
    expect(() => new FakePaymentProvider('curto')).toThrow(/32 caracteres/);
  });
});

describe('FakePaymentProvider.createPixCharge', () => {
  it('o mesmo id de cobrança devolve o mesmo Pix fictício', async () => {
    const input = {
      invoiceId: INVOICE,
      schoolAccountId: null,
      amountCents: 15000,
      dueDate: '2026-11-10',
    };
    const first = await provider().createPixCharge(input);
    expect(first).toEqual({
      chargeId: `fake_${INVOICE}`,
      qrCode: `FUTFUTURE-PIX-FICTICIO-${INVOICE}`,
      copyPaste: `FUTFUTURE-PIX-FICTICIO-${INVOICE}`,
      expiresAt: new Date('2026-12-11T02:59:59Z'),
    });
    expect(await provider().createPixCharge(input)).toEqual(first);
  });
});

describe('createPaymentProvider', () => {
  it('fake com segredo: sobe', () => {
    expect(
      createPaymentProvider({ PAYMENT_PROVIDER: 'fake', PAYMENT_WEBHOOK_SECRET: SECRET }).name,
    ).toBe('fake');
  });

  it.each(['', 'asaas', 'FAKE'])('PAYMENT_PROVIDER=%j não sobe', (name) => {
    expect(() =>
      createPaymentProvider({ PAYMENT_PROVIDER: name, PAYMENT_WEBHOOK_SECRET: SECRET }),
    ).toThrow(/PAYMENT_PROVIDER/);
  });

  it('fake em produção não sobe', () => {
    expect(() =>
      createPaymentProvider({
        PAYMENT_PROVIDER: 'fake',
        PAYMENT_WEBHOOK_SECRET: SECRET,
        NODE_ENV: 'production',
      }),
    ).toThrow(/produção/);
  });

  it('sem segredo ou curto diz o que pôr no .env', () => {
    expect(() => createPaymentProvider({ PAYMENT_PROVIDER: 'fake' })).toThrow(
      /PAYMENT_WEBHOOK_SECRET.*\.env/,
    );
    expect(() =>
      createPaymentProvider({ PAYMENT_PROVIDER: 'fake', PAYMENT_WEBHOOK_SECRET: 'x'.repeat(31) }),
    ).toThrow(/PAYMENT_WEBHOOK_SECRET/);
  });
});
