import { randomUUID, createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../apps/api/src/app';
import {
  FAKE_SIGNATURE_HEADER,
  FakePaymentProvider,
} from '../../apps/api/src/payments/fakeProvider';
import { generateMonthlyInvoices } from '../../apps/api/src/system/jobs/generateMonthlyInvoices';
import { supabaseJobStore } from '../../apps/api/src/system/jobs/store';
import { createPixCharges } from '../../apps/api/src/system/payments/createPixCharges';
import { paidEventBody } from '../../apps/api/src/system/payments/simulatePayment';
import { supabaseChargeStore } from '../../apps/api/src/system/payments/store';
import {
  supabasePaymentEventStore,
  type RecordResult,
} from '../../apps/api/src/system/webhooks/store';
import { fakeAuth } from '../../apps/api/test/fakeAuth';
import {
  CHECK_VIOLATION,
  PERMISSION_DENIED,
  addMember,
  addMonths,
  admin,
  anonClient,
  adminGetInvoice,
  adminInsertInvoice,
  adminInsertPlan,
  cleanup,
  createClassGroup,
  createSchool,
  createStudent,
  createTestUser,
  currentMonth,
  invoiceRow,
  lastDayOf,
  setTuitionPlan,
  type ClassGroup,
  type Invoice,
  type School,
  type TestUser,
} from './helpers';

// Tarefa 11: Pix no provedor fake, registro dos webhooks (payment_events) e baixa pelo
// provedor (record_payment_event), contra o banco de dev.
// A: owner da escola A. B: owner da escola B. C: coach da escola A. E: admin da escola A.
// Eventos de cobrança não achada (ou de tipo que não dá baixa) ficam sem school_id e não são
// apagados pelo cleanup (ninguém apaga payment_events); só têm ids fictícios.

const SECRET = 'segredo-dos-testes-de-banco-com-mais-de-32';
const provider = new FakePaymentProvider(SECRET);
const eventStore = supabasePaymentEventStore(admin);
const chargeStore = supabaseChargeStore(admin);

let userA: TestUser;
let userB: TestUser;
let userC: TestUser;
let userE: TestUser;
let schoolA: School;
let schoolB: School;
let groupA: ClassGroup;
let groupB: ClassGroup;
let invoiceB: ChargedInvoice;
const schoolIds: string[] = [];

const month = currentMonth();
const lastMonth = addMonths(month, -1);

interface PaymentEventRow {
  id: string;
  provider: string;
  provider_event_id: string;
  type: string;
  provider_charge_id: string | null;
  amount_cents: number | null;
  occurred_at: string | null;
  body_sha256: string;
  school_id: string | null;
  invoice_id: string | null;
  outcome: string;
  processed_at: string;
}

interface ChargedInvoice extends Invoice {
  provider: string | null;
  provider_charge_id: string | null;
  pix_copy_paste: string | null;
  pix_expires_at: string | null;
}

async function getInvoice(id: string): Promise<ChargedInvoice> {
  return (await adminGetInvoice(id)) as ChargedInvoice;
}

/**
 * Cobrança nova na escola com Pix fake. `past` = do mês passado (vencida); senão deste mês,
 * vencendo no último dia.
 */
async function chargedInvoice(
  options: { owner?: TestUser; school?: School; group?: ClassGroup; past?: boolean } = {},
): Promise<ChargedInvoice> {
  const owner = options.owner ?? userA;
  const school = options.school ?? schoolA;
  const group = options.group ?? groupA;
  const student = await createStudent(owner, school.id, group.id, {
    p_name: 'Aluno pagamento (teste)',
  });
  const plan = await adminInsertPlan(student, {
    start_month: lastMonth,
    amount_cents: 15000,
    due_day: 28,
  });
  const invoice = await adminInsertInvoice(
    invoiceRow(student, plan, {
      reference_month: options.past ? lastMonth : month,
      due_date: options.past ? `${lastMonth.slice(0, 8)}10` : lastDayOf(month),
    }),
  );
  const charge = await provider.createPixCharge({
    invoiceId: invoice.id,
    schoolAccountId: null,
    amountCents: invoice.amount_cents,
    dueDate: invoice.due_date,
  });
  expect(await chargeStore.attachCharge(school.id, invoice.id, provider.name, charge)).toBe(true);
  return getInvoice(invoice.id);
}

function paid(invoice: ChargedInvoice, overrides: { eventId?: string; amountCents?: number } = {}) {
  return {
    provider: 'fake',
    eventId: overrides.eventId ?? `evt_${randomUUID()}`,
    type: 'charge.paid',
    chargeId: invoice.provider_charge_id,
    amountCents: overrides.amountCents ?? invoice.amount_cents,
    occurredAt: new Date(),
    bodySha256: createHash('sha256').update(randomUUID()).digest('hex'),
  };
}

async function eventsOf(eventId: string): Promise<PaymentEventRow[]> {
  const { data, error } = await admin
    .from('payment_events')
    .select('*')
    .eq('provider', 'fake')
    .eq('provider_event_id', eventId);
  if (error) throw error;
  return data as PaymentEventRow[];
}

function outcomes(results: RecordResult[]) {
  return results.map((r) => r.outcome).sort();
}

beforeAll(async () => {
  [userA, userB, userC, userE] = await Promise.all([
    createTestUser('pay-a'),
    createTestUser('pay-b'),
    createTestUser('pay-c'),
    createTestUser('pay-e'),
  ]);
  schoolA = await createSchool(userA, 'Escola pagamentos A (teste)');
  schoolIds.push(schoolA.id);
  schoolB = await createSchool(userB, 'Escola pagamentos B (teste)');
  schoolIds.push(schoolB.id);
  await addMember(userA, schoolA.id, userC, 'coach');
  await addMember(userA, schoolA.id, userE, 'admin');
  groupA = await createClassGroup(userA, schoolA.id, { name: 'Sub-11 pagamentos (teste)' });
  groupB = await createClassGroup(userB, schoolB.id, { name: 'Sub-11 pagamentos B (teste)' });
  invoiceB = await chargedInvoice({ owner: userB, school: schoolB, group: groupB });
});

afterAll(async () => {
  await cleanup(schoolIds);
});

describe('isolamento: ninguém do app lê ou escreve payment_events nem o Pix da cobrança', () => {
  let eventB: PaymentEventRow;

  beforeAll(async () => {
    const event = paid(invoiceB);
    await eventStore.record(event);
    const [row] = await eventsOf(event.eventId);
    if (!row) throw new Error('o evento da escola B não foi gravado');
    eventB = row;
  });

  const who = () =>
    [
      ['owner da própria escola', userB],
      ['owner de outra escola', userA],
      ['admin de outra escola', userE],
      ['coach de outra escola', userC],
    ] as const;

  it('não lê, não insere, não altera e não apaga payment_events', async () => {
    for (const [, user] of who()) {
      const read = await user.client.from('payment_events').select('id');
      expect(read.error?.code).toBe(PERMISSION_DENIED);

      const insert = await user.client.from('payment_events').insert({
        provider: 'fake',
        provider_event_id: `evt_${randomUUID()}`,
        type: 'charge.paid',
        body_sha256: '0'.repeat(64),
        outcome: 'paid',
      });
      expect(insert.error?.code).toBe(PERMISSION_DENIED);

      const update = await user.client
        .from('payment_events')
        .update({ outcome: 'ignored' })
        .eq('id', eventB.id);
      expect(update.error?.code).toBe(PERMISSION_DENIED);

      const remove = await user.client.from('payment_events').delete().eq('id', eventB.id);
      expect(remove.error?.code).toBe(PERMISSION_DENIED);
    }
    const anon = await anonClient().from('payment_events').select('id');
    expect(anon.error?.code).toBe(PERMISSION_DENIED);
    expect((await eventsOf(eventB.provider_event_id))[0]).toEqual(eventB);
  });

  it('não chama o record_payment_event', async () => {
    const before = await getInvoice(invoiceB.id);
    for (const [, user] of who()) {
      const { error } = await user.client.rpc('record_payment_event', {
        p_provider: 'fake',
        p_provider_event_id: `evt_${randomUUID()}`,
        p_type: 'charge.paid',
        p_provider_charge_id: invoiceB.provider_charge_id,
        p_amount_cents: invoiceB.amount_cents,
        p_occurred_at: new Date().toISOString(),
        p_body_sha256: '0'.repeat(64),
      });
      expect(error?.code).toBe(PERMISSION_DENIED);
    }
    expect(await getInvoice(invoiceB.id)).toEqual(before);
  });

  it('não grava o Pix nem dá baixa na cobrança, nem da própria escola nem da outra', async () => {
    const own = await chargedInvoice();
    for (const target of [own, invoiceB]) {
      for (const user of [userA, userB, userE]) {
        const { error } = await user.client
          .from('invoices')
          .update({ provider_charge_id: 'outro', pix_copy_paste: 'outro' })
          .eq('id', target.id);
        expect(error?.code).toBe(PERMISSION_DENIED);
        const pay = await user.client
          .from('invoices')
          .update({ status: 'paid', method: 'pix' })
          .eq('id', target.id);
        expect(pay.error?.code).toBe(PERMISSION_DENIED);
      }
    }
    expect((await getInvoice(own.id)).provider_charge_id).toBe(own.provider_charge_id);
  });

  it('o owner lê o Pix da própria cobrança pelo RLS de invoices; o coach e a outra escola não', async () => {
    const own = await chargedInvoice();
    const mine = await userA.client
      .from('invoices')
      .select('pix_copy_paste')
      .eq('id', own.id)
      .single();
    expect(mine.data?.pix_copy_paste).toBe(own.pix_copy_paste);
    for (const user of [userC, userB]) {
      const { data } = await user.client.from('invoices').select('id').eq('id', own.id);
      expect(data ?? []).toEqual([]);
    }
  });
});

describe('baixa pelo provedor', () => {
  it('pendente vira paga, por Pix, com o valor exato e a data do evento', async () => {
    const invoice = await chargedInvoice();
    const event = paid(invoice);
    // 1 hora atrás: no passado para o banco mesmo com o relógio local adiantado (no dev chegou a
    // 149 s à frente).
    event.occurredAt = new Date(Date.now() - 3_600_000);

    const result = await eventStore.record(event);
    expect(result).toEqual({ outcome: 'paid', invoiceId: invoice.id, schoolId: schoolA.id });

    const after = await getInvoice(invoice.id);
    expect(after).toMatchObject({
      status: 'paid',
      method: 'pix',
      paid_amount_cents: invoice.amount_cents,
      closed_by: null,
    });
    expect(new Date(after.paid_at!).getTime()).toBe(event.occurredAt.getTime());
    expect(await eventsOf(event.eventId)).toEqual([
      expect.objectContaining({
        type: 'charge.paid',
        provider_charge_id: invoice.provider_charge_id,
        amount_cents: invoice.amount_cents,
        body_sha256: event.bodySha256,
        school_id: schoolA.id,
        invoice_id: invoice.id,
        outcome: 'paid',
      }),
    ]);
  });

  it('atrasada também vira paga; finance_invoices mostra paga', async () => {
    const invoice = await chargedInvoice({ past: true });
    const { error } = await admin
      .from('invoices')
      .update({ status: 'overdue' })
      .eq('id', invoice.id);
    expect(error).toBeNull();

    expect((await eventStore.record(paid(invoice))).outcome).toBe('paid');
    const { data } = await userA.client.rpc('finance_invoices', {
      p_school_id: schoolA.id,
      p_month: lastMonth,
    });
    const row = (
      data as { invoices: { id: string; status: string; method: string }[] }
    ).invoices.find((i) => i.id === invoice.id);
    expect(row).toMatchObject({ status: 'paid', method: 'pix' });
  });

  it('data do pagamento no futuro vira agora', async () => {
    const invoice = await chargedInvoice();
    const event = paid(invoice);
    event.occurredAt = new Date(Date.now() + 86_400_000);
    await eventStore.record(event);
    // Margem de horas, sem depender do relógio local bater com o do banco: gravou o now() do
    // banco, não o dia seguinte.
    const paidAt = new Date((await getInvoice(invoice.id)).paid_at!).getTime();
    expect(paidAt).toBeLessThan(event.occurredAt.getTime() - 12 * 3_600_000);
  });

  it('o mesmo evento duas vezes: paid e duplicate, uma linha, a cobrança paga uma vez', async () => {
    const invoice = await chargedInvoice();
    const event = paid(invoice);
    expect((await eventStore.record(event)).outcome).toBe('paid');
    const afterFirst = await getInvoice(invoice.id);

    expect(await eventStore.record({ ...event, occurredAt: new Date() })).toEqual({
      outcome: 'duplicate',
      invoiceId: null,
      schoolId: null,
    });
    expect(await getInvoice(invoice.id)).toEqual(afterFirst);
    expect(await eventsOf(event.eventId)).toHaveLength(1);
  });

  it('o mesmo evento 5 vezes ao mesmo tempo: um paid, quatro duplicate, uma linha', async () => {
    const invoice = await chargedInvoice();
    const event = paid(invoice);
    const results = await Promise.all(Array.from({ length: 5 }, () => eventStore.record(event)));
    expect(outcomes(results)).toEqual(['duplicate', 'duplicate', 'duplicate', 'duplicate', 'paid']);
    expect(await eventsOf(event.eventId)).toHaveLength(1);
    expect(await getInvoice(invoice.id)).toMatchObject({
      status: 'paid',
      paid_amount_cents: invoice.amount_cents,
    });
  });

  it('dois eventos diferentes do mesmo pagamento ao mesmo tempo: um paid, um already_paid', async () => {
    const invoice = await chargedInvoice();
    const results = await Promise.all([
      eventStore.record(paid(invoice)),
      eventStore.record(paid(invoice)),
    ]);
    expect(outcomes(results)).toEqual(['already_paid', 'paid']);
    expect((await getInvoice(invoice.id)).status).toBe('paid');
  });

  it('webhook e "pago por fora" ao mesmo tempo: um ganha e o outro não muda nada', async () => {
    const invoice = await chargedInvoice();
    const [webhook, manual] = await Promise.all([
      eventStore.record(paid(invoice)),
      userA.client.rpc('mark_invoice_paid_manual', { p_invoice_id: invoice.id }),
    ]);
    const after = await getInvoice(invoice.id);
    if (webhook.outcome === 'paid') {
      expect(manual.error?.hint).toBe('invoice_closed');
      expect(after).toMatchObject({ status: 'paid', method: 'pix' });
    } else {
      expect(webhook.outcome).toBe('invoice_closed');
      expect(manual.error).toBeNull();
      expect(after).toMatchObject({ status: 'paid_manual', method: 'manual' });
    }
  });

  it.each([
    ['menor', -1],
    ['maior', 1],
  ])(
    'valor %s que a cobrança: não muda, evento amount_mismatch com o valor recebido',
    async (_l, delta) => {
      const invoice = await chargedInvoice();
      const event = paid(invoice, { amountCents: invoice.amount_cents + delta });
      expect(await eventStore.record(event)).toEqual({
        outcome: 'amount_mismatch',
        invoiceId: invoice.id,
        schoolId: schoolA.id,
      });
      expect(await getInvoice(invoice.id)).toEqual(invoice);
      expect((await eventsOf(event.eventId))[0]).toMatchObject({
        outcome: 'amount_mismatch',
        amount_cents: invoice.amount_cents + delta,
        invoice_id: invoice.id,
      });
      // Depois, o pagamento certo ainda dá baixa.
      expect((await eventStore.record(paid(invoice))).outcome).toBe('paid');
    },
  );

  it('cobrança cancelada ou paga por fora: invoice_closed e nada muda', async () => {
    const cancelled = await chargedInvoice();
    expect(
      (await userA.client.rpc('cancel_invoice', { p_invoice_id: cancelled.id })).error,
    ).toBeNull();
    const manual = await chargedInvoice();
    expect(
      (await userA.client.rpc('mark_invoice_paid_manual', { p_invoice_id: manual.id })).error,
    ).toBeNull();

    for (const invoice of [cancelled, manual]) {
      const before = await getInvoice(invoice.id);
      const event = paid(invoice);
      expect(await eventStore.record(event)).toEqual({
        outcome: 'invoice_closed',
        invoiceId: invoice.id,
        schoolId: schoolA.id,
      });
      expect(await getInvoice(invoice.id)).toEqual(before);
    }
  });

  it('cobrança que não existe, ou de outro provedor: invoice_not_found, sem escola', async () => {
    const invoice = await chargedInvoice();
    const unknown = { ...paid(invoice), chargeId: `fake_${randomUUID()}` };
    expect(await eventStore.record(unknown)).toEqual({
      outcome: 'invoice_not_found',
      invoiceId: null,
      schoolId: null,
    });
    const otherProvider = { ...paid(invoice), provider: 'outro_teste' };
    expect((await eventStore.record(otherProvider)).outcome).toBe('invoice_not_found');
    const [row] = await eventsOf(unknown.eventId);
    expect(row).toMatchObject({ school_id: null, invoice_id: null, outcome: 'invoice_not_found' });
    expect((await getInvoice(invoice.id)).status).toBe('pending');
  });

  it('tipo que não é pagamento: ignored, e a cobrança não muda', async () => {
    const invoice = await chargedInvoice();
    const event = { ...paid(invoice), type: 'charge.expired' };
    expect((await eventStore.record(event)).outcome).toBe('ignored');
    expect((await eventsOf(event.eventId))[0]).toMatchObject({
      outcome: 'ignored',
      school_id: null,
    });
    expect((await getInvoice(invoice.id)).status).toBe('pending');
  });
});

describe('gatilho e checks da cobrança no provedor', () => {
  it('o Pix é gravado uma vez só: trocar ou apagar é recusado', async () => {
    const invoice = await chargedInvoice();
    for (const change of [
      { provider_charge_id: 'fake_outro' },
      { pix_copy_paste: 'OUTRO' },
      { pix_expires_at: new Date().toISOString() },
      { provider: 'outro' },
      { provider: null, provider_charge_id: null, pix_copy_paste: null, pix_expires_at: null },
    ]) {
      const { error } = await admin.from('invoices').update(change).eq('id', invoice.id);
      expect(error?.hint).toBe('invoice_charge_immutable');
    }
    expect(await getInvoice(invoice.id)).toEqual(invoice);
    // A gravação do job também não troca: 0 linhas.
    const again = await provider.createPixCharge({
      invoiceId: invoice.id,
      schoolAccountId: null,
      amountCents: invoice.amount_cents,
      dueDate: invoice.due_date,
    });
    expect(await chargeStore.attachCharge(schoolA.id, invoice.id, 'fake', again)).toBe(false);
  });

  /** Manda a mudança e confere a recusa pelo check e a linha igual, lida de novo. */
  async function expectCheckRefused(invoice: ChargedInvoice, change: Record<string, unknown>) {
    const before = await getInvoice(invoice.id);
    const { error } = await admin.from('invoices').update(change).eq('id', invoice.id);
    expect(error?.code, JSON.stringify(change)).toBe(CHECK_VIOLATION);
    expect(await getInvoice(invoice.id), JSON.stringify(change)).toEqual(before);
  }

  function paidFields(invoice: ChargedInvoice) {
    return {
      status: 'paid',
      paid_at: new Date().toISOString(),
      paid_amount_cents: invoice.amount_cents,
    };
  }

  it('paid exige Pix, cobrança no provedor e o valor exato', async () => {
    const invoice = await chargedInvoice();
    for (const change of [
      { ...paidFields(invoice), method: 'manual' },
      { ...paidFields(invoice), method: 'pix', paid_amount_cents: invoice.amount_cents - 1 },
      { ...paidFields(invoice), method: 'pix', paid_amount_cents: invoice.amount_cents + 1 },
    ]) {
      await expectCheckRefused(invoice, change);
    }
    expect((await getInvoice(invoice.id)).status).toBe('pending');

    // Sem cobrança no provedor.
    const student = await createStudent(userA, schoolA.id, groupA.id, {
      p_name: 'Sem Pix (teste)',
    });
    const plan = await adminInsertPlan(student, { start_month: lastMonth, due_day: 28 });
    const bare = (await adminInsertInvoice(
      invoiceRow(student, plan, { reference_month: month, due_date: lastDayOf(month) }),
    )) as ChargedInvoice;
    await expectCheckRefused(bare, { ...paidFields(bare), method: 'pix' });
  });

  // O buraco da migração 20261114120000: um check que dá NULL passa, e method nulo fazia
  // "method in (...)" dar NULL. Corrigido em 20261116120000.
  it('paid com method nulo é recusado (cobrança nova, com Pix)', async () => {
    const invoice = await chargedInvoice();
    await expectCheckRefused(invoice, { ...paidFields(invoice), method: null });
    expect((await getInvoice(invoice.id)).status).toBe('pending');
  });

  it('paga pelo provedor não volta: nem para pendente, nem pelo desfazer da baixa por fora', async () => {
    const invoice = await chargedInvoice();
    await eventStore.record(paid(invoice));
    const before = await getInvoice(invoice.id);

    const back = await admin
      .from('invoices')
      .update({ status: 'pending', method: null, paid_at: null, paid_amount_cents: null })
      .eq('id', invoice.id);
    expect(back.error?.hint).toBe('invoice_closed');
    const undo = await userA.client.rpc('undo_manual_payment', { p_invoice_id: invoice.id });
    expect(undo.error?.hint).toBe('invoice_not_manual');
    expect(await getInvoice(invoice.id)).toEqual(before);
  });

  it('o desfazer da baixa por fora (tarefa 10) continua valendo numa cobrança com Pix', async () => {
    const invoice = await chargedInvoice();
    expect(
      (await userA.client.rpc('mark_invoice_paid_manual', { p_invoice_id: invoice.id })).error,
    ).toBeNull();
    expect(
      (await userA.client.rpc('undo_manual_payment', { p_invoice_id: invoice.id })).error,
    ).toBeNull();
    const after = await getInvoice(invoice.id);
    expect(after).toMatchObject({
      status: 'pending',
      provider_charge_id: invoice.provider_charge_id,
      pix_copy_paste: invoice.pix_copy_paste,
    });
    expect((await eventStore.record(paid(invoice))).outcome).toBe('paid');
  });
});

describe('fluxo completo com o provedor fake', () => {
  let owner: TestUser;
  let school: School;

  beforeAll(async () => {
    owner = await createTestUser('pay-flow');
    school = await createSchool(owner, 'Escola fluxo pagamento (teste)');
    schoolIds.push(school.id);
    const group = await createClassGroup(owner, school.id, { name: 'Sub-13 fluxo (teste)' });
    const student = await createStudent(owner, school.id, group.id, { p_name: 'Fluxo (teste)' });
    await setTuitionPlan(owner, student.id, { amountCents: 12345, dueDay: 31, startMonth: month });
  });

  it('cobrança gerada → Pix fake → webhook assinado → paga; assinatura inválida não grava', async () => {
    const log = () => {};
    const generated = await generateMonthlyInvoices(supabaseJobStore(admin), {
      schoolIds: [school.id],
      log,
    });
    expect(generated.changed).toBe(1);
    const charges = await createPixCharges(chargeStore, provider, { schoolIds: [school.id], log });
    expect(charges).toEqual({ schools: 1, schoolsFailed: 0, changed: 1, refused: 0 });
    // Segunda rodada: nada novo.
    expect(
      (await createPixCharges(chargeStore, provider, { schoolIds: [school.id], log })).changed,
    ).toBe(0);

    const { data } = await admin.from('invoices').select('id').eq('school_id', school.id);
    const invoice = await getInvoice((data as { id: string }[])[0]!.id);
    expect(invoice).toMatchObject({
      status: 'pending',
      amount_cents: 12345,
      provider: 'fake',
      provider_charge_id: `fake_${invoice.id}`,
      pix_copy_paste: `FUTFUTURE-PIX-FICTICIO-${invoice.id}`,
    });

    const app = buildApp({
      auth: fakeAuth(),
      corsOrigins: [],
      logger: false,
      paymentWebhook: { providers: new Map([[provider.name, provider]]), store: eventStore },
    });
    try {
      const eventId = `evt_${randomUUID()}`;
      const body = JSON.stringify(
        paidEventBody(invoice.provider_charge_id!, 12345, eventId, new Date()),
      );
      const send = (signature: string) =>
        app.inject({
          method: 'POST',
          url: '/webhooks/payments/fake',
          headers: { 'content-type': 'application/json', [FAKE_SIGNATURE_HEADER]: signature },
          payload: body,
        });

      const wrong = new FakePaymentProvider('outro-segredo-com-mais-de-32-caracteres!!');
      expect((await send(wrong.sign(body))).statusCode).toBe(401);
      expect(await eventsOf(eventId)).toEqual([]);
      expect((await getInvoice(invoice.id)).status).toBe('pending');

      expect((await send(provider.sign(body))).statusCode).toBe(200);
      expect((await send(provider.sign(body))).statusCode).toBe(200);
      expect(await eventsOf(eventId)).toEqual([
        expect.objectContaining({
          outcome: 'paid',
          body_sha256: createHash('sha256').update(body, 'utf8').digest('hex'),
        }),
      ]);
      expect(await getInvoice(invoice.id)).toMatchObject({
        status: 'paid',
        method: 'pix',
        paid_amount_cents: 12345,
      });
    } finally {
      await app.close();
    }
  });
});
