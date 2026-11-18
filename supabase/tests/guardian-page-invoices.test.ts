import { createHash, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FakePaymentProvider } from '../../apps/api/src/payments/fakeProvider';
import { supabaseChargeStore } from '../../apps/api/src/system/payments/store';
import { supabasePaymentEventStore } from '../../apps/api/src/system/webhooks/store';
import {
  PERMISSION_DENIED,
  addMonths,
  adminInsertInvoice,
  adminInsertPlan,
  admin,
  anonClient,
  cleanup,
  createClassGroup,
  createSchool,
  createStudent,
  createTestUser,
  currentMonth,
  fakePhone,
  invoiceRow,
  lastDayOf,
  todayInSaoPaulo,
  type ClassGroup,
  type Invoice,
  type School,
  type Student,
  type TestUser,
  type TuitionPlan,
  consentGuardians,
  giveGuardianConsent,
} from './helpers';

// Tarefa 17, bloco 2: cobranças na página do responsável (guardian_page_invoices).
// A e B: owners das escolas A e B. Em A, Marta tem Ana e Bruno; Paulo tem Caio (outro
// responsável). Em B, Rita tem Davi.
let userA: TestUser;
let userB: TestUser;
let schoolA: School;
let schoolB: School;
let groupA: ClassGroup;
let groupB: ClassGroup;
const schoolIds: string[] = [];

let ana: Student;
let bruno: Student;
let caio: Student;
let davi: Student;

const month = currentMonth();
const SECRET = 'segredo-de-teste-com-mais-de-32-caracteres';
const provider = new FakePaymentProvider(SECRET);
const chargeStore = supabaseChargeStore(admin);
const eventStore = supabasePaymentEventStore(admin);

const OPEN_KEYS = [
  'amountCents',
  'dueDate',
  'id',
  'pixCopyPaste',
  'pixExpiresAt',
  'referenceMonth',
  'status',
  'studentFirstName',
];
const PAID_KEYS = ['amountCents', 'id', 'paidAt', 'referenceMonth', 'studentFirstName'];

interface PageInvoices {
  today: string;
  open: Record<string, unknown>[];
  paid: Record<string, unknown>[];
}

async function invoicesFor(token: unknown): Promise<PageInvoices | null> {
  const { data, error } = await admin.rpc('guardian_page_invoices', { p_token: token });
  if (error) throw error;
  return data as PageInvoices | null;
}

async function linkFor(guardianId: string): Promise<string> {
  const { data, error } = await admin
    .rpc('issue_guardian_link', { p_guardian_id: guardianId })
    .single<{ token: string }>();
  if (error) throw error;
  return data.token;
}

async function planFor(student: Student): Promise<TuitionPlan> {
  return adminInsertPlan(student, {
    start_month: addMonths(month, -14),
    amount_cents: 15000,
    due_day: 10,
  });
}

/** Cobrança de `refMonth`, vencendo no dia 10 (ou no último dia do mês, se `endOfMonth`). */
async function invoice(
  student: Student,
  plan: TuitionPlan,
  refMonth: string,
  endOfMonth = false,
): Promise<Invoice> {
  return adminInsertInvoice(
    invoiceRow(student, plan, {
      reference_month: refMonth,
      due_date: endOfMonth ? lastDayOf(refMonth) : `${refMonth.slice(0, 8)}10`,
    }),
  );
}

async function charge(schoolId: string, row: Invoice) {
  const created = await provider.createPixCharge({
    invoiceId: row.id,
    schoolAccountId: null,
    amountCents: row.amount_cents,
    dueDate: row.due_date,
  });
  expect(await chargeStore.attachCharge(schoolId, row.id, provider.name, created)).toBe(true);
  return created;
}

async function payByProvider(schoolId: string, row: Invoice) {
  const created = await charge(schoolId, row);
  const result = await eventStore.record({
    provider: 'fake',
    eventId: `evt_${randomUUID()}`,
    type: 'charge.paid',
    chargeId: created.chargeId,
    amountCents: row.amount_cents,
    occurredAt: new Date(),
    bodySha256: createHash('sha256').update(randomUUID()).digest('hex'),
  });
  expect(result.outcome).toBe('paid');
}

let anaOpen: Invoice;
let anaOld: Invoice;
let brunoOpen: Invoice;
let anaPaidManual: Invoice;
let anaPaidApp: Invoice;
let anaCancelled: Invoice;
let caioOpen: Invoice;
let daviOpen: Invoice;

beforeAll(async () => {
  [userA, userB] = await Promise.all([createTestUser('gpi-a'), createTestUser('gpi-b')]);
  schoolA = await createSchool(userA, 'Escola A cobranças pai (teste)');
  schoolIds.push(schoolA.id);
  schoolB = await createSchool(userB, 'Escola B cobranças pai (teste)');
  schoolIds.push(schoolB.id);
  groupA = await createClassGroup(userA, schoolA.id);
  groupB = await createClassGroup(userB, schoolB.id);

  const phone = fakePhone();
  ana = await createStudent(userA, schoolA.id, groupA.id, {
    p_name: 'Ana Clara Souza',
    p_guardian_name: 'Marta Souza',
    p_guardian_phone: phone,
  });
  bruno = await createStudent(userA, schoolA.id, groupA.id, {
    p_name: 'Bruno Souza',
    p_guardian_name: 'Marta Souza',
    p_guardian_phone: phone,
  });
  caio = await createStudent(userA, schoolA.id, groupA.id, {
    p_name: 'Caio Lima',
    p_guardian_name: 'Paulo Lima',
  });
  davi = await createStudent(userB, schoolB.id, groupB.id, {
    p_name: 'Davi Rocha',
    p_guardian_name: 'Rita Rocha',
  });

  const [planAna, planBruno, planCaio, planDavi] = await Promise.all(
    [ana, bruno, caio, davi].map(planFor),
  );

  // Ana: deste mês em aberto (vence no fim do mês) com Pix; do mês passado em aberto e já
  // vencida, sem Pix; dois meses atrás paga por fora; três meses atrás paga pelo app; quatro
  // meses atrás cancelada.
  anaOpen = await invoice(ana, planAna!, month, true);
  await charge(schoolA.id, anaOpen);
  anaOld = await invoice(ana, planAna!, addMonths(month, -1));
  anaPaidManual = await invoice(ana, planAna!, addMonths(month, -2));
  const manual = await userA.client.rpc('mark_invoice_paid_manual', {
    p_invoice_id: anaPaidManual.id,
  });
  if (manual.error) throw manual.error;
  anaPaidApp = await invoice(ana, planAna!, addMonths(month, -3));
  await payByProvider(schoolA.id, anaPaidApp);
  anaCancelled = await invoice(ana, planAna!, addMonths(month, -4));
  const cancelled = await userA.client.rpc('cancel_invoice', { p_invoice_id: anaCancelled.id });
  if (cancelled.error) throw cancelled.error;

  brunoOpen = await invoice(bruno, planBruno!, month, true);
  caioOpen = await invoice(caio, planCaio!, month, true);
  daviOpen = await invoice(davi, planDavi!, month, true);
  // As cobranças só aparecem depois do aceite dos termos (tarefa 17, bloco 5).
  await consentGuardians(schoolA.id);
  await consentGuardians(schoolB.id);
});

afterAll(async () => {
  await cleanup(schoolIds);
});

describe('guardian_page_invoices', () => {
  it('em aberto: só as do responsável do link, com o Pix, da mais antiga para a mais nova', async () => {
    const page = await invoicesFor(await linkFor(ana.guardian_id));
    expect(page!.today).toBe(todayInSaoPaulo());
    expect(page!.open.map((row) => row.id)).toEqual([anaOld.id, anaOpen.id, brunoOpen.id]);
    for (const row of page!.open) expect(Object.keys(row).sort()).toEqual(OPEN_KEYS);

    const [old, current, brother] = page!.open;
    expect(old).toMatchObject({
      studentFirstName: 'Ana',
      status: 'pending',
      amountCents: 15000,
      pixCopyPaste: null,
      pixExpiresAt: null,
    });
    expect(current!.pixCopyPaste).toBe(`FUTFUTURE-PIX-FICTICIO-${anaOpen.id}`);
    expect(current!.pixExpiresAt).not.toBeNull();
    expect(brother!.studentFirstName).toBe('Bruno');
  });

  it('pagas (pelo app e por fora) no histórico, sem as canceladas', async () => {
    const page = await invoicesFor(await linkFor(ana.guardian_id));
    expect(page!.paid.map((row) => row.id)).toEqual(
      expect.arrayContaining([anaPaidManual.id, anaPaidApp.id]),
    );
    expect(page!.paid).toHaveLength(2);
    for (const row of page!.paid) {
      expect(Object.keys(row).sort()).toEqual(PAID_KEYS);
      expect(row.amountCents).toBe(15000);
      expect(row.studentFirstName).toBe('Ana');
    }
    const ids = JSON.stringify(page);
    expect(ids).not.toContain(anaCancelled.id);
  });

  it('nada de outro responsável nem de outra escola, e nenhum dado interno', async () => {
    const page = await invoicesFor(await linkFor(ana.guardian_id));
    const text = JSON.stringify(page);
    for (const other of [caioOpen.id, daviOpen.id, 'Caio', 'Davi', 'Souza', 'Clara']) {
      expect(text).not.toContain(other);
    }
    for (const internal of ['method', 'provider', 'closed_by', 'closedBy', 'guardian', 'fake_']) {
      expect(text).not.toContain(internal);
    }

    const pageB = await invoicesFor(await linkFor(davi.guardian_id));
    expect(pageB!.open.map((row) => row.id)).toEqual([daviOpen.id]);
    expect(pageB!.paid).toEqual([]);
  });

  it('mostra no máximo os 12 últimos pagamentos', async () => {
    const student = await createStudent(userA, schoolA.id, groupA.id, {
      p_name: 'Eva Muitos Meses',
      p_guardian_name: 'Responsável Muitos Meses',
    });
    await giveGuardianConsent(student.guardian_id);
    const plan = await planFor(student);
    for (let i = 1; i <= 13; i += 1) {
      const row = await invoice(student, plan, addMonths(month, -i));
      const { error } = await userA.client.rpc('mark_invoice_paid_manual', {
        p_invoice_id: row.id,
      });
      if (error) throw error;
    }
    const page = await invoicesFor(await linkFor(student.guardian_id));
    expect(page!.paid).toHaveLength(12);
    expect(page!.open).toEqual([]);
  });

  it('link que não vale: null', async () => {
    for (const token of [randomUUID(), 'x'.repeat(43), '', null]) {
      expect(await invoicesFor(token)).toBeNull();
    }
  });

  it('authenticated e anon: 42501', async () => {
    const token = await linkFor(ana.guardian_id);
    for (const client of [userA.client, anonClient()]) {
      const { error } = await client.rpc('guardian_page_invoices', { p_token: token });
      expect(error?.code).toBe(PERMISSION_DENIED);
    }
  });

  it('responde rápido para um responsável com muitas cobranças', async () => {
    const token = await linkFor(ana.guardian_id);
    const started = Date.now();
    for (let i = 0; i < 5; i += 1) await invoicesFor(token);
    expect((Date.now() - started) / 5).toBeLessThan(1000);
  });
});
