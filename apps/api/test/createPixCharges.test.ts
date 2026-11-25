import { describe, expect, it } from 'vitest';
import type { JobLogEntry } from '../src/system/jobs/generateMonthlyInvoices';
import { parseJobArgs } from '../src/system/jobs/run';
import { FakePaymentProvider } from '../src/payments/fakeProvider';
import type { PixCharge, PixChargeInput } from '../src/payments/provider';
import { createPixCharges } from '../src/system/payments/createPixCharges';
import {
  paidEventBody,
  parseSimulateArgs,
  readSimulateApiUrl,
} from '../src/system/payments/simulatePayment';
import type { ChargeSchool, ChargeStore, InvoiceWithoutCharge } from '../src/system/payments/store';
import { StoreError } from '../src/system/storeError';

const SECRET = 'segredo-de-teste-com-mais-de-32-caracteres';
const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

interface StoredInvoice extends InvoiceWithoutCharge {
  schoolId: string;
  status: 'pending' | 'overdue' | 'cancelled';
  charge: (PixCharge & { provider: string }) | null;
}

/** Loja em memória com a mesma regra do update: só grava em aberta e sem Pix. */
class MemoryChargeStore implements ChargeStore {
  failAttach = new Set<string>();
  failSchools = new Set<string>();
  /** Simula outra rodada gravando o Pix entre a leitura e a gravação. */
  raceOn = new Set<string>();

  constructor(
    readonly schools: ChargeSchool[],
    readonly invoices: StoredInvoice[],
  ) {}

  async listSchools(ids: readonly string[] | null) {
    return this.schools.filter((s) => ids === null || ids.includes(s.id));
  }

  async listInvoicesWithoutCharge(schoolId: string, limit: number) {
    if (this.failSchools.has(schoolId)) throw new StoreError('57014');
    return this.invoices
      .filter((i) => i.schoolId === schoolId && i.status !== 'cancelled' && i.charge === null)
      .sort((x, y) => x.dueDate.localeCompare(y.dueDate) || x.id.localeCompare(y.id))
      .slice(0, limit)
      .map(({ id, amountCents, dueDate }) => ({ id, amountCents, dueDate }));
  }

  async attachCharge(schoolId: string, invoiceId: string, provider: string, charge: PixCharge) {
    if (this.failAttach.has(invoiceId)) throw new StoreError('invoice_charge_immutable');
    const invoice = this.invoices.find((i) => i.id === invoiceId && i.schoolId === schoolId);
    if (this.raceOn.has(invoiceId) && invoice) invoice.charge = { ...charge, provider };
    if (!invoice || invoice.status === 'cancelled' || invoice.charge) return false;
    invoice.charge = { ...charge, provider };
    return true;
  }
}

function invoice(id: string, schoolId: string, dueDate = '2026-11-10'): StoredInvoice {
  return { id, schoolId, amountCents: 15000, dueDate, status: 'pending', charge: null };
}

function setup() {
  const store = new MemoryChargeStore(
    [
      { id: A, paymentAccountId: null },
      { id: B, paymentAccountId: 'conta-b' },
    ],
    [
      invoice('a1', A, '2026-11-20'),
      invoice('a2', A, '2026-11-05'),
      { ...invoice('a3', A), status: 'cancelled' },
      { ...invoice('a4', A), status: 'overdue' },
      invoice('b1', B),
    ],
  );
  const entries: JobLogEntry[] = [];
  return { store, entries, log: (entry: JobLogEntry) => entries.push(entry) };
}

class SpyProvider extends FakePaymentProvider {
  inputs: PixChargeInput[] = [];
  failFor = new Set<string>();
  override async createPixCharge(input: PixChargeInput) {
    this.inputs.push(input);
    if (this.failFor.has(input.invoiceId)) throw new Error('falha com detalhe do provedor');
    return super.createPixCharge(input);
  }
}

describe('create-pix-charges', () => {
  it('cria o Pix das em aberto sem Pix, só da escola pedida; a segunda rodada não cria nada', async () => {
    const { store, entries, log } = setup();
    const provider = new SpyProvider(SECRET);

    const first = await createPixCharges(store, provider, { schoolIds: [A], log });
    expect(first).toEqual({ schools: 1, schoolsFailed: 0, changed: 3, refused: 0 });
    // Ordem de vencimento; a cancelada fica de fora; nada de dado pessoal na entrada.
    expect(provider.inputs.map((i) => i.invoiceId)).toEqual(['a2', 'a4', 'a1']);
    expect(provider.inputs[0]).toEqual({
      invoiceId: 'a2',
      schoolAccountId: null,
      amountCents: 15000,
      dueDate: '2026-11-05',
    });
    const a1 = store.invoices.find((i) => i.id === 'a1')!;
    expect(a1.charge).toMatchObject({ provider: 'fake', chargeId: 'fake_a1' });
    expect(store.invoices.find((i) => i.id === 'a3')!.charge).toBeNull();
    expect(store.invoices.find((i) => i.id === 'b1')!.charge).toBeNull();

    const second = await createPixCharges(store, provider, { schoolIds: [A], log });
    expect(second.changed).toBe(0);
    expect(provider.inputs).toHaveLength(3);
    expect(entries.filter((e) => e.school_id === A && 'created' in e)).toEqual([
      expect.objectContaining({ created: 3, already_attached: 0, failed: 0, more: 0 }),
      expect.objectContaining({ created: 0, already_attached: 0, failed: 0, more: 0 }),
    ]);
  });

  it('manda a conta da escola no provedor', async () => {
    const { store, log } = setup();
    const provider = new SpyProvider(SECRET);
    await createPixCharges(store, provider, { schoolIds: [B], log });
    expect(provider.inputs.map((i) => i.schoolAccountId)).toEqual(['conta-b']);
  });

  it('erro numa cobrança vai para o log só com id e código e não para as outras', async () => {
    const { store, entries, log } = setup();
    const provider = new SpyProvider(SECRET);
    provider.failFor.add('a2');
    store.failAttach.add('a4');

    const summary = await createPixCharges(store, provider, { schoolIds: [A], log });
    expect(summary).toEqual({ schools: 1, schoolsFailed: 0, changed: 1, refused: 2 });
    expect(entries).toContainEqual({
      job: 'create-pix-charges',
      school_id: A,
      invoice_id: 'a2',
      code: 'provider_error',
    });
    expect(entries).toContainEqual({
      job: 'create-pix-charges',
      school_id: A,
      invoice_id: 'a4',
      code: 'invoice_charge_immutable',
    });
    expect(JSON.stringify(entries)).not.toContain('detalhe do provedor');
  });

  it('outra rodada gravou antes: conta como already_attached', async () => {
    const { store, entries, log } = setup();
    store.raceOn.add('a1');
    const summary = await createPixCharges(store, new SpyProvider(SECRET), {
      schoolIds: [A],
      log,
    });
    expect(summary.changed).toBe(2);
    expect(entries).toContainEqual(expect.objectContaining({ school_id: A, already_attached: 1 }));
  });

  it('limite por rodada: marca more e deixa o resto para a próxima', async () => {
    const { store, entries, log } = setup();
    await createPixCharges(store, new SpyProvider(SECRET), { schoolIds: [A], log, perRun: 2 });
    expect(entries).toContainEqual(expect.objectContaining({ school_id: A, created: 2, more: 1 }));
    await createPixCharges(store, new SpyProvider(SECRET), { schoolIds: [A], log, perRun: 2 });
    expect(store.invoices.filter((i) => i.schoolId === A && i.charge)).toHaveLength(3);
  });

  it('uma escola com erro não impede as outras', async () => {
    const { store, entries, log } = setup();
    store.failSchools.add(A);
    const summary = await createPixCharges(store, new SpyProvider(SECRET), {
      schoolIds: null,
      log,
    });
    expect(summary).toEqual({ schools: 2, schoolsFailed: 1, changed: 1, refused: 0 });
    expect(entries).toContainEqual({ job: 'create-pix-charges', school_id: A, error: '57014' });
  });
});

describe('argumentos', () => {
  it('create-pix-charges segue a regra de --school ou --all', () => {
    expect(parseJobArgs(['create-pix-charges', '--school', A])).toEqual({
      job: 'create-pix-charges',
      schoolIds: [A],
    });
    expect(parseJobArgs(['create-pix-charges'])).toMatch(/^Uso:/);
  });

  it('simulador: cobrança obrigatória; valor, evento e repetição opcionais', () => {
    expect(parseSimulateArgs(['--invoice', A])).toEqual({
      invoiceId: A,
      amountCents: null,
      eventId: null,
      repeat: false,
    });
    expect(
      parseSimulateArgs(['--invoice', A, '--amount', '100', '--event', 'evt_1', '--repeat']),
    ).toEqual({ invoiceId: A, amountCents: 100, eventId: 'evt_1', repeat: true });
    for (const argv of [
      [],
      ['--invoice', 'nao-e-uuid'],
      ['--invoice', A, '--amount', '1.5'],
      ['--invoice', A, '--amount', '0'],
      ['--invoice', A, '--event', 'com espaço'],
      ['--invoice', A, '--outro'],
    ]) {
      expect(parseSimulateArgs(argv)).toMatch(/^Uso:/);
    }
  });

  it('simulador: API local por padrão; outra só com https e só a origem', () => {
    expect(readSimulateApiUrl({})).toBe('http://127.0.0.1:3333');
    expect(readSimulateApiUrl({ API_PORT: '4000', PAYMENT_SIMULATE_API_URL: ' ' })).toBe(
      'http://127.0.0.1:4000',
    );
    expect(
      readSimulateApiUrl({ PAYMENT_SIMULATE_API_URL: 'https://futfuture-demo-api.onrender.com' }),
    ).toBe('https://futfuture-demo-api.onrender.com');
    expect(readSimulateApiUrl({ PAYMENT_SIMULATE_API_URL: 'http://localhost:3333' })).toBe(
      'http://localhost:3333',
    );
    for (const value of [
      'http://futfuture-demo-api.onrender.com',
      'https://futfuture-demo-api.onrender.com/',
      'https://futfuture-demo-api.onrender.com/webhooks',
      'https://futfuture-demo-api.onrender.com?x=1',
      'ftp://exemplo.com',
      'futfuture-demo-api.onrender.com',
    ]) {
      expect(() => readSimulateApiUrl({ PAYMENT_SIMULATE_API_URL: value })).toThrow(
        /PAYMENT_SIMULATE_API_URL/,
      );
    }
  });

  it('o evento do simulador passa pela validação do provedor fake', () => {
    const provider = new FakePaymentProvider(SECRET);
    const body = JSON.stringify(paidEventBody('fake_a1', 15000, 'evt_1', new Date()));
    expect(provider.parseWebhook({ 'x-fake-signature': provider.sign(body) }, body)).toMatchObject({
      eventId: 'evt_1',
      chargeId: 'fake_a1',
      amountCents: 15000,
    });
  });
});
