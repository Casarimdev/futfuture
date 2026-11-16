import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { markOverdue } from '../../apps/api/src/system/jobs/markOverdue';
import { supabaseJobStore } from '../../apps/api/src/system/jobs/store';
import {
  CHECK_VIOLATION,
  PERMISSION_DENIED,
  addDays,
  addMember,
  addMonths,
  admin,
  anonClient,
  adminGetInvoice,
  adminGetStudent,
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
  todayInSaoPaulo,
  type ClassGroup,
  type Invoice,
  type School,
  type Student,
  type TestUser,
} from './helpers';

// Tarefa 10: baixa manual, desfazer, cancelamento, inativação com cobranças em aberto e as
// leituras do Financeiro (finance_invoices, school_export).
// A: owner da escola A. B: owner da escola B. C: coach da escola A. E: admin da escola A.

let userA: TestUser;
let userB: TestUser;
let userC: TestUser;
let userE: TestUser;
let schoolA: School;
let schoolB: School;
let groupA: ClassGroup;
let groupB: ClassGroup;
let invoiceB: Invoice;
const schoolIds: string[] = [];

const today = todayInSaoPaulo();
const month = currentMonth();
const lastMonth = addMonths(month, -1);
const store = supabaseJobStore(admin);

interface Fresh {
  student: Student;
  invoice: Invoice;
}

/**
 * Aluno novo na escola A com mensalidade desde o mês passado e uma cobrança pendente:
 * `past` = do mês passado (vencimento já passou); senão deste mês, vencendo no último dia
 * (hoje ou depois, qualquer que seja o dia em que o teste roda).
 */
async function freshInvoice(
  options: { past?: boolean; name?: string; amountCents?: number } = {},
): Promise<Fresh> {
  const student = await createStudent(userA, schoolA.id, groupA.id, {
    p_name: options.name ?? 'Aluno financeiro (teste)',
  });
  const plan = await adminInsertPlan(student, {
    start_month: lastMonth,
    amount_cents: options.amountCents ?? 15000,
    due_day: 28,
  });
  const referenceMonth = options.past ? lastMonth : month;
  const invoice = await adminInsertInvoice(
    invoiceRow(student, plan, {
      reference_month: referenceMonth,
      due_date: options.past ? `${lastMonth.slice(0, 8)}10` : lastDayOf(month),
    }),
  );
  return { student, invoice };
}

function markPaid(user: TestUser, invoiceId: string, paidOn?: string) {
  return user.client.rpc('mark_invoice_paid_manual', {
    p_invoice_id: invoiceId,
    ...(paidOn ? { p_paid_on: paidOn } : {}),
  });
}

function undo(user: TestUser, invoiceId: string) {
  return user.client.rpc('undo_manual_payment', { p_invoice_id: invoiceId });
}

function cancel(user: TestUser, invoiceId: string) {
  return user.client.rpc('cancel_invoice', { p_invoice_id: invoiceId });
}

function deactivate(user: TestUser, studentId: string, cancelOpen: boolean) {
  return user.client.rpc('deactivate_student', {
    p_student_id: studentId,
    p_cancel_open_invoices: cancelOpen,
  });
}

interface FinanceRow {
  id: string;
  student_id: string;
  student_name: string | null;
  guardian_phone: string | null;
  class_group_ids: string[];
  reference_month: string;
  amount_cents: number;
  status: string;
}

async function financeInvoices(user: TestUser, schoolId: string, m = month) {
  const { data, error } = await user.client.rpc('finance_invoices', {
    p_school_id: schoolId,
    p_month: m,
  });
  if (error) throw error;
  return data as { today: string; month: string; invoices: FinanceRow[] };
}

beforeAll(async () => {
  [userA, userB, userC, userE] = await Promise.all([
    createTestUser('fin-a'),
    createTestUser('fin-b'),
    createTestUser('fin-c'),
    createTestUser('fin-e'),
  ]);
  schoolA = await createSchool(userA, 'Escola A financeiro (teste)');
  schoolIds.push(schoolA.id);
  schoolB = await createSchool(userB, 'Escola B financeiro (teste)');
  schoolIds.push(schoolB.id);
  await addMember(userA, schoolA.id, userC, 'coach');
  await addMember(userA, schoolA.id, userE, 'admin');
  groupA = await createClassGroup(userA, schoolA.id, { name: 'Sub-11 A financeiro (teste)' });
  groupB = await createClassGroup(userB, schoolB.id, { name: 'Sub-11 B financeiro (teste)' });

  const studentB = await createStudent(userB, schoolB.id, groupB.id, {
    p_name: 'Aluno B financeiro (teste)',
  });
  const planB = await adminInsertPlan(studentB, { start_month: month, due_day: 28 });
  invoiceB = await adminInsertInvoice(invoiceRow(studentB, planB, { due_date: lastDayOf(month) }));
});

afterAll(async () => {
  await cleanup(schoolIds);
});

// ---------------------------------------------------------------------------
// Acesso
// ---------------------------------------------------------------------------

describe('acesso: escola B, treinador e escrita direta', () => {
  it('o dono da A não dá baixa, não desfaz e não cancela cobrança da B', async () => {
    for (const res of [
      await markPaid(userA, invoiceB.id),
      await undo(userA, invoiceB.id),
      await cancel(userA, invoiceB.id),
    ]) {
      expect(res.error?.code).toBe('P0002');
      expect(res.error?.hint).toBe('invoice_not_found');
    }
    expect((await adminGetInvoice(invoiceB.id)).status).toBe('pending');
  });

  it('o dono da A não inativa aluno da B', async () => {
    const res = await deactivate(userA, invoiceB.student_id, true);
    expect(res.error?.hint).toBe('student_not_found');
    expect((await adminGetStudent(invoiceB.student_id))?.active).toBe(true);
    expect((await adminGetInvoice(invoiceB.id)).status).toBe('pending');
  });

  it('o dono da A não lê o financeiro nem a exportação da B', async () => {
    const finance = await userA.client.rpc('finance_invoices', {
      p_school_id: schoolB.id,
      p_month: month,
    });
    expect(finance.error?.code).toBe(PERMISSION_DENIED);
    expect(finance.data).toBeNull();
    const exported = await userA.client.rpc('school_export', { p_school_id: schoolB.id });
    expect(exported.error?.code).toBe(PERMISSION_DENIED);
    expect(exported.data).toBeNull();
  });

  it('o treinador recebe 42501 nas seis funções', async () => {
    const { student, invoice } = await freshInvoice();
    const results = [
      await markPaid(userC, invoice.id),
      await undo(userC, invoice.id),
      await cancel(userC, invoice.id),
      await deactivate(userC, student.id, true),
      await userC.client.rpc('finance_invoices', { p_school_id: schoolA.id, p_month: month }),
      await userC.client.rpc('school_export', { p_school_id: schoolA.id }),
    ];
    for (const res of results) {
      expect(res.error?.code).toBe(PERMISSION_DENIED);
    }
    expect((await adminGetInvoice(invoice.id)).status).toBe('pending');
    expect((await adminGetStudent(student.id))?.active).toBe(true);
  });

  it('sem login, as funções não executam', async () => {
    const anon = anonClient();
    const res = await anon.rpc('mark_invoice_paid_manual', { p_invoice_id: invoiceB.id });
    expect(res.error).not.toBeNull();
    expect((await adminGetInvoice(invoiceB.id)).status).toBe('pending');
  });

  it('update direto em invoices continua negado ao usuário', async () => {
    const { invoice } = await freshInvoice();
    const res = await userA.client
      .from('invoices')
      .update({ status: 'cancelled', cancelled_at: new Date().toISOString() })
      .eq('id', invoice.id);
    expect(res.error?.code).toBe(PERMISSION_DENIED);
    expect((await adminGetInvoice(invoice.id)).status).toBe('pending');
  });
});

// ---------------------------------------------------------------------------
// Baixa manual
// ---------------------------------------------------------------------------

describe('marcar como pago por fora', () => {
  it('hoje: paid_manual, método manual, valor cheio, quem deu baixa', async () => {
    const { invoice } = await freshInvoice({ amountCents: 12345 });
    const { data, error } = await markPaid(userE, invoice.id);
    expect(error).toBeNull();
    const paid = data as Invoice;
    expect(paid).toMatchObject({
      status: 'paid_manual',
      method: 'manual',
      paid_amount_cents: 12345,
      closed_by: userE.id,
      cancelled_at: null,
    });
    // O momento da baixa (now() do banco; o relógio desta máquina pode estar fora de sincronia):
    // cai hoje em São Paulo e não é o meio-dia usado para as outras datas.
    const paidAt = new Date(paid.paid_at!);
    expect(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(paidAt)).toBe(
      today,
    );
    expect(paidAt.toISOString()).not.toBe(`${today}T15:00:00.000Z`);
  });

  it('a atrasada também recebe baixa', async () => {
    const { invoice } = await freshInvoice({ past: true });
    const overdue = await admin.from('invoices').update({ status: 'overdue' }).eq('id', invoice.id);
    expect(overdue.error).toBeNull();
    const { error } = await markPaid(userA, invoice.id);
    expect(error).toBeNull();
    expect((await adminGetInvoice(invoice.id)).status).toBe('paid_manual');
  });

  it('outro dia: meio-dia daquele dia em São Paulo; até 60 dias atrás', async () => {
    const { invoice } = await freshInvoice();
    const day = addDays(today, -60);
    const { data, error } = await markPaid(userA, invoice.id, day);
    expect(error).toBeNull();
    expect(new Date((data as Invoice).paid_at!).toISOString()).toBe(`${day}T15:00:00.000Z`);
  });

  it('recusa data futura e de mais de 60 dias atrás', async () => {
    const { invoice } = await freshInvoice();
    const future = await markPaid(userA, invoice.id, addDays(today, 1));
    expect(future.error?.hint).toBe('invoice_paid_on_future');
    const old = await markPaid(userA, invoice.id, addDays(today, -61));
    expect(old.error?.hint).toBe('invoice_paid_on_too_old');
    expect((await adminGetInvoice(invoice.id)).status).toBe('pending');
  });

  it('paga por fora não recebe baixa de novo', async () => {
    const { invoice } = await freshInvoice();
    expect((await markPaid(userA, invoice.id)).error).toBeNull();
    const again = await markPaid(userA, invoice.id);
    expect(again.error?.hint).toBe('invoice_closed');
  });

  it('o mark-overdue não mexe na paga por fora', async () => {
    const { invoice } = await freshInvoice({ past: true });
    expect((await markPaid(userA, invoice.id)).error).toBeNull();
    await markOverdue(store, { schoolIds: [schoolA.id], log: () => {} });
    expect((await adminGetInvoice(invoice.id)).status).toBe('paid_manual');
  });
});

// ---------------------------------------------------------------------------
// Desfazer a baixa manual
// ---------------------------------------------------------------------------

describe('desfazer pagamento por fora', () => {
  it('vencimento hoje ou depois: volta para pendente e limpa o pagamento', async () => {
    const { invoice } = await freshInvoice();
    expect((await markPaid(userA, invoice.id)).error).toBeNull();
    const { data, error } = await undo(userE, invoice.id);
    expect(error).toBeNull();
    const reopened = data as Invoice;
    expect(reopened).toMatchObject({
      status: 'pending',
      method: null,
      paid_at: null,
      paid_amount_cents: null,
      closed_by: null,
      reopened_by: userE.id,
    });
    expect(reopened.reopened_at).not.toBeNull();
  });

  it('vencimento já passou: volta para atrasada', async () => {
    const { invoice } = await freshInvoice({ past: true });
    expect((await markPaid(userA, invoice.id)).error).toBeNull();
    const { data, error } = await undo(userA, invoice.id);
    expect(error).toBeNull();
    expect((data as Invoice).status).toBe('overdue');
  });

  it('depois de desfazer, dá baixa de novo e desfaz de novo', async () => {
    const { invoice } = await freshInvoice();
    expect((await markPaid(userA, invoice.id)).error).toBeNull();
    const first = (await undo(userA, invoice.id)).data as Invoice;
    expect((await markPaid(userA, invoice.id)).error).toBeNull();
    expect((await adminGetInvoice(invoice.id)).reopened_at).toBe(first.reopened_at);
    const second = await undo(userA, invoice.id);
    expect(second.error).toBeNull();
    expect((second.data as Invoice).reopened_at).not.toBe(first.reopened_at);
  });

  it('depois de desfazer, dá para cancelar', async () => {
    const { invoice } = await freshInvoice();
    expect((await markPaid(userA, invoice.id)).error).toBeNull();
    expect((await undo(userA, invoice.id)).error).toBeNull();
    expect((await cancel(userA, invoice.id)).error).toBeNull();
    expect((await adminGetInvoice(invoice.id)).status).toBe('cancelled');
  });

  it('paga pelo provedor não se desfaz', async () => {
    const { invoice } = await freshInvoice();
    // Paga pelo provedor precisa da cobrança no provedor (check invoices_provider_paid, tarefa 11).
    const paid = await admin
      .from('invoices')
      .update({
        provider: 'fake',
        provider_charge_id: `fake_${invoice.id}`,
        status: 'paid',
        method: 'pix',
        paid_at: new Date().toISOString(),
        paid_amount_cents: invoice.amount_cents,
      })
      .eq('id', invoice.id);
    expect(paid.error).toBeNull();
    const res = await undo(userA, invoice.id);
    expect(res.error?.hint).toBe('invoice_not_manual');
    expect((await adminGetInvoice(invoice.id)).status).toBe('paid');
  });

  it('pendente e cancelada não se desfazem; cancelada continua cancelada', async () => {
    const { invoice } = await freshInvoice();
    expect((await undo(userA, invoice.id)).error?.hint).toBe('invoice_not_manual');
    expect((await cancel(userA, invoice.id)).error).toBeNull();
    expect((await undo(userA, invoice.id)).error?.hint).toBe('invoice_not_manual');
    expect((await adminGetInvoice(invoice.id)).status).toBe('cancelled');
  });

  it('escola B e treinador não desfazem', async () => {
    const { invoice } = await freshInvoice();
    expect((await markPaid(userA, invoice.id)).error).toBeNull();
    expect((await undo(userB, invoice.id)).error?.hint).toBe('invoice_not_found');
    expect((await undo(userC, invoice.id)).error?.code).toBe(PERMISSION_DENIED);
    expect((await adminGetInvoice(invoice.id)).status).toBe('paid_manual');
  });

  describe('o gatilho só aceita o desfazer completo (service role, direto na tabela)', () => {
    let invoice: Invoice;

    beforeAll(async () => {
      ({ invoice } = await freshInvoice());
      expect((await markPaid(userA, invoice.id)).error).toBeNull();
    });

    const cleared = {
      method: null,
      paid_at: null,
      paid_amount_cents: null,
      closed_by: null,
    };

    it('sem reopened_at novo: invoice_closed', async () => {
      const res = await admin
        .from('invoices')
        .update({ status: 'pending', ...cleared })
        .eq('id', invoice.id);
      expect(res.error?.hint).toBe('invoice_closed');
    });

    it('com paid_at ainda preenchido: invoice_closed (o gatilho barra antes do check)', async () => {
      const current = await adminGetInvoice(invoice.id);
      const res = await admin
        .from('invoices')
        .update({
          status: 'pending',
          ...cleared,
          paid_at: current.paid_at,
          reopened_at: new Date().toISOString(),
        })
        .eq('id', invoice.id);
      expect(res.error?.hint).toBe('invoice_closed');
    });

    it('com paid_amount_cents ainda preenchido: invoice_closed', async () => {
      const res = await admin
        .from('invoices')
        .update({
          status: 'pending',
          ...cleared,
          paid_amount_cents: invoice.amount_cents,
          reopened_at: new Date().toISOString(),
        })
        .eq('id', invoice.id);
      expect(res.error?.hint).toBe('invoice_closed');
    });

    it('com a situação errada para o vencimento: invoice_closed', async () => {
      // Vence no último dia do mês: hoje ou depois, então o certo é pending.
      const res = await admin
        .from('invoices')
        .update({ status: 'overdue', ...cleared, reopened_at: new Date().toISOString() })
        .eq('id', invoice.id);
      expect(res.error?.hint).toBe('invoice_closed');
    });

    it('a cobrança continua paga por fora, com os dados do pagamento', async () => {
      const current = await adminGetInvoice(invoice.id);
      expect(current).toMatchObject({
        status: 'paid_manual',
        method: 'manual',
        paid_amount_cents: invoice.amount_cents,
        closed_by: userA.id,
        reopened_at: null,
      });
      expect(current.paid_at).not.toBeNull();
    });

    it('reopened_* não mudam fora do desfazer', async () => {
      const { invoice: open } = await freshInvoice();
      const res = await admin
        .from('invoices')
        .update({ reopened_at: new Date().toISOString() })
        .eq('id', open.id);
      expect(res.error?.hint).toBe('invoice_immutable');
    });
  });
});

// ---------------------------------------------------------------------------
// Cancelamento e checks
// ---------------------------------------------------------------------------

describe('cancelar cobrança', () => {
  it('pendente vira cancelada, com quando e quem', async () => {
    const { invoice } = await freshInvoice();
    const { data, error } = await cancel(userE, invoice.id);
    expect(error).toBeNull();
    expect(data as Invoice).toMatchObject({ status: 'cancelled', closed_by: userE.id });
    expect((data as Invoice).cancelled_at).not.toBeNull();
  });

  it('cancelar duas vezes, ou cancelar a paga por fora: invoice_closed', async () => {
    const { invoice } = await freshInvoice();
    expect((await cancel(userA, invoice.id)).error).toBeNull();
    expect((await cancel(userA, invoice.id)).error?.hint).toBe('invoice_closed');
    expect((await markPaid(userA, invoice.id)).error?.hint).toBe('invoice_closed');

    const { invoice: paid } = await freshInvoice();
    expect((await markPaid(userA, paid.id)).error).toBeNull();
    expect((await cancel(userA, paid.id)).error?.hint).toBe('invoice_closed');
  });

  it('baixa e cancelamento ao mesmo tempo: um ganha, o outro recebe invoice_closed', async () => {
    const { invoice } = await freshInvoice();
    const [paid, cancelled] = await Promise.all([
      markPaid(userA, invoice.id),
      cancel(userE, invoice.id),
    ]);
    const errors = [paid.error, cancelled.error].filter((e) => e !== null);
    expect(errors).toHaveLength(1);
    expect(errors[0]?.hint).toBe('invoice_closed');
    const final = await adminGetInvoice(invoice.id);
    expect(final.status).toBe(paid.error ? 'cancelled' : 'paid_manual');
  });

  it('checks novos: cancelada sem cancelled_at e paga por fora sem método manual', async () => {
    const { invoice } = await freshInvoice();
    const noCancelledAt = await admin
      .from('invoices')
      .update({ status: 'cancelled' })
      .eq('id', invoice.id);
    expect(noCancelledAt.error?.code).toBe(CHECK_VIOLATION);
    const noMethod = await admin
      .from('invoices')
      .update({
        status: 'paid_manual',
        paid_at: new Date().toISOString(),
        paid_amount_cents: invoice.amount_cents,
      })
      .eq('id', invoice.id);
    expect(noMethod.error?.code).toBe(CHECK_VIOLATION);
    const closedByOnPending = await admin
      .from('invoices')
      .update({ closed_by: userA.id })
      .eq('id', invoice.id);
    expect(closedByOnPending.error?.code).toBe(CHECK_VIOLATION);
    expect((await adminGetInvoice(invoice.id)).status).toBe('pending');
  });
});

// ---------------------------------------------------------------------------
// Inativar aluno com cobranças em aberto
// ---------------------------------------------------------------------------

describe('deactivate_student', () => {
  it('com cancelar: inativa, encerra a matrícula e cancela só as em aberto', async () => {
    const { student, invoice: open } = await freshInvoice();
    const plan = (await admin.from('tuition_plans').select('*').eq('student_id', student.id))
      .data![0];
    const past = await adminInsertInvoice(
      invoiceRow(student, plan, {
        reference_month: lastMonth,
        due_date: `${lastMonth.slice(0, 8)}10`,
      }),
    );
    expect((await markPaid(userA, past.id)).error).toBeNull();

    const { data, error } = await deactivate(userE, student.id, true);
    expect(error).toBeNull();
    expect(data).toEqual({ cancelled: 1 });
    expect((await adminGetStudent(student.id))?.active).toBe(false);
    const enrollments = await admin
      .from('enrollments')
      .select('end_date')
      .eq('student_id', student.id);
    expect(enrollments.data).toEqual([{ end_date: today }]);
    expect(await adminGetInvoice(open.id)).toMatchObject({
      status: 'cancelled',
      closed_by: userE.id,
    });
    expect((await adminGetInvoice(past.id)).status).toBe('paid_manual');
  });

  it('sem cancelar: inativa e as cobranças ficam como estão', async () => {
    const { student, invoice } = await freshInvoice();
    const { data, error } = await deactivate(userA, student.id, false);
    expect(error).toBeNull();
    expect(data).toEqual({ cancelled: 0 });
    expect((await adminGetStudent(student.id))?.active).toBe(false);
    expect((await adminGetInvoice(invoice.id)).status).toBe('pending');
  });

  it('aluno já inativo: segue, e ainda cancela se pedido', async () => {
    const { student, invoice } = await freshInvoice();
    expect((await deactivate(userA, student.id, false)).error).toBeNull();
    const { data, error } = await deactivate(userA, student.id, true);
    expect(error).toBeNull();
    expect(data).toEqual({ cancelled: 1 });
    expect((await adminGetInvoice(invoice.id)).status).toBe('cancelled');
  });
});

// ---------------------------------------------------------------------------
// Leituras
// ---------------------------------------------------------------------------

describe('finance_invoices', () => {
  it('traz exatamente as cobranças do mês e as em aberto vencidas, com soma igual', async () => {
    await freshInvoice({ past: true, amountCents: 9000 });
    const { invoice: cancelled } = await freshInvoice({ amountCents: 7000 });
    expect((await cancel(userA, cancelled.id)).error).toBeNull();
    const { invoice: paid } = await freshInvoice({ past: true, amountCents: 8000 });
    expect((await markPaid(userA, paid.id)).error).toBeNull();

    const result = await financeInvoices(userA, schoolA.id);
    expect(result.today).toBe(today);
    expect(result.month).toBe(month);

    const all = await admin.from('invoices').select('*').eq('school_id', schoolA.id);
    const expected = (all.data as Invoice[]).filter(
      (i) =>
        i.reference_month === month ||
        i.status === 'overdue' ||
        (i.status === 'pending' && i.due_date < today),
    );
    expect(result.invoices.map((i) => i.id).sort()).toEqual(expected.map((i) => i.id).sort());
    const sum = (rows: { amount_cents: number }[]) =>
      rows.reduce((total, row) => total + row.amount_cents, 0);
    expect(sum(result.invoices)).toBe(sum(expected));
    // A paga por fora do mês passado fica de fora do mês atual.
    expect(result.invoices.some((i) => i.id === paid.id)).toBe(false);
    // Nada da escola B.
    expect(result.invoices.some((i) => i.id === invoiceB.id)).toBe(false);
  });

  it('leva nome, telefone do responsável e turmas abertas', async () => {
    const { student, invoice } = await freshInvoice({ name: 'Aluna com turma (teste)' });
    const result = await financeInvoices(userE, schoolA.id);
    const row = result.invoices.find((i) => i.id === invoice.id)!;
    expect(row.student_name).toBe('Aluna com turma (teste)');
    expect(row.guardian_phone).toMatch(/^\+55/);
    expect(row.class_group_ids).toEqual([groupA.id]);
    expect(row.student_id).toBe(student.id);
  });

  it('mês inválido: finance_month_invalid', async () => {
    const res = await userA.client.rpc('finance_invoices', {
      p_school_id: schoolA.id,
      p_month: addDays(month, 1),
    });
    expect(res.error?.hint).toBe('finance_month_invalid');
  });
});

describe('school_export', () => {
  it('só dados da escola A, sem CPF nem observações', async () => {
    const { data, error } = await userA.client.rpc('school_export', { p_school_id: schoolA.id });
    expect(error).toBeNull();
    const exported = data as {
      today: string;
      students: { id: string }[];
      guardians: { id: string }[];
      class_groups: { id: string }[];
      enrollments: { student_id: string }[];
      invoices: { student_id: string }[];
    };
    expect(exported.today).toBe(today);

    const ownStudents = await admin.from('students').select('id').eq('school_id', schoolA.id);
    const ownIds = new Set((ownStudents.data as { id: string }[]).map((s) => s.id));
    expect(exported.students.map((s) => s.id).sort()).toEqual([...ownIds].sort());
    expect(exported.invoices.every((i) => ownIds.has(i.student_id))).toBe(true);
    expect(exported.enrollments.every((e) => ownIds.has(e.student_id))).toBe(true);
    expect(exported.class_groups.map((c) => c.id)).toEqual([groupA.id]);

    const text = JSON.stringify(exported);
    expect(text).not.toContain(schoolB.id);
    expect(text).not.toContain(invoiceB.student_id);
    expect(text).not.toContain(groupB.id);
    expect(text).not.toMatch(/"(document|notes|closed_by|reopened_at|reopened_by)"/);
  });

  it('leva a data de nascimento e a mensalidade que vale no mês', async () => {
    const student = await createStudent(userA, schoolA.id, groupA.id, {
      p_name: 'Aluno exportado (teste)',
      p_birth_date: '2016-03-12',
      p_document: '52998224725',
    });
    await adminInsertPlan(student, { start_month: lastMonth, amount_cents: 10000, due_day: 5 });
    await adminInsertPlan(student, {
      start_month: month,
      amount_cents: 12000,
      due_day: 7,
      discount_percent: 10,
      discount_reason: 'sibling',
    });
    await adminInsertPlan(student, {
      start_month: addMonths(month, 1),
      amount_cents: 99900,
      due_day: 9,
    });
    const { data } = await userA.client.rpc('school_export', { p_school_id: schoolA.id });
    const row = (data as { students: Record<string, unknown>[] }).students.find(
      (s) => s.id === student.id,
    );
    expect(row).toEqual({
      id: student.id,
      name: 'Aluno exportado (teste)',
      guardian_id: student.guardian_id,
      active: true,
      created_at: expect.any(String),
      birth_date: '2016-03-12',
      tuition_amount_cents: 12000,
      tuition_due_day: 7,
      tuition_discount_percent: 10,
      tuition_discount_reason: 'sibling',
    });
    expect(JSON.stringify(data)).not.toContain('52998224725');
  });
});

// ---------------------------------------------------------------------------
// Volume
// ---------------------------------------------------------------------------

describe('volume', () => {
  it('600 cobranças: finance_invoices e school_export em menos de 3 s', async () => {
    const owner = await createTestUser('fin-vol');
    const school = await createSchool(owner, 'Escola volume financeiro (teste)');
    schoolIds.push(school.id);
    const group = await createClassGroup(owner, school.id, { name: 'Volume (teste)' });
    const firstMonth = addMonths(month, -11);

    const students: Student[] = [];
    for (let batch = 0; batch < 5; batch++) {
      students.push(
        ...(await Promise.all(
          Array.from({ length: 10 }, (_, index) =>
            createStudent(owner, school.id, group.id, {
              p_name: `Aluno volume ${batch * 10 + index + 1} (teste)`,
            }),
          ),
        )),
      );
    }
    const rows = [];
    for (const student of students) {
      const plan = await adminInsertPlan(student, { start_month: firstMonth, due_day: 10 });
      for (let m = 0; m < 12; m++) {
        const ref = addMonths(firstMonth, m);
        rows.push(invoiceRow(student, plan, { reference_month: ref, due_date: lastDayOf(ref) }));
      }
    }
    const inserted = await admin.from('invoices').insert(rows);
    expect(inserted.error).toBeNull();

    let started = performance.now();
    const finance = await financeInvoices(owner, school.id);
    expect(performance.now() - started).toBeLessThan(3000);
    // As do mês (50) e as pendentes vencidas dos 11 meses anteriores (550).
    expect(finance.invoices).toHaveLength(600);

    started = performance.now();
    const exported = await owner.client.rpc('school_export', { p_school_id: school.id });
    expect(performance.now() - started).toBeLessThan(3000);
    expect(exported.error).toBeNull();
    expect((exported.data as { invoices: unknown[] }).invoices).toHaveLength(600);
  }, 180_000);
});
