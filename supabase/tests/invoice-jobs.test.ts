import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  generateMonthlyInvoices,
  insertWithFallback,
  type JobLogEntry,
} from '../../apps/api/src/system/jobs/generateMonthlyInvoices';
import { markOverdue } from '../../apps/api/src/system/jobs/markOverdue';
import { supabaseJobStore } from '../../apps/api/src/system/jobs/store';
import {
  addMonths,
  admin,
  adminGetInvoices,
  adminInsertInvoice,
  adminInsertPlan,
  cleanup,
  createClassGroup,
  createSchool,
  createStudent,
  createTestUser,
  currentMonth,
  invoiceRow,
  setTuitionPlan,
  todayInSaoPaulo,
  type ClassGroup,
  type Invoice,
  type School,
  type Student,
  type TestUser,
} from './helpers';

// Os jobs de verdade (apps/api/src/system/jobs) contra o banco de dev, sempre com schoolIds das
// escolas de teste: nunca mexem nas outras linhas do projeto.

let owner: TestUser;
let school: School;
let other: School;
let otherOwner: TestUser;
let group: ClassGroup;
let paying: Student;
let withDiscount: Student;
let inactive: Student;
let noPlan: Student;
let scholarship: Student;
let lastMonthStudent: Student;
let otherStudent: Student;
let lastMonthInvoice: Invoice;
const schoolIds: string[] = [];

const month = currentMonth();
const lastMonth = addMonths(month, -1);
const store = supabaseJobStore(admin);

function collect() {
  const entries: JobLogEntry[] = [];
  return { entries, log: (entry: JobLogEntry) => entries.push(entry) };
}

async function schoolInvoices(schoolId: string): Promise<Invoice[]> {
  const { data, error } = await admin
    .from('invoices')
    .select('*')
    .eq('school_id', schoolId)
    .order('student_id');
  if (error) throw error;
  return data as Invoice[];
}

beforeAll(async () => {
  [owner, otherOwner] = await Promise.all([createTestUser('job-a'), createTestUser('job-b')]);
  school = await createSchool(owner, 'Escola jobs (teste)');
  schoolIds.push(school.id);
  other = await createSchool(otherOwner, 'Outra escola jobs (teste)');
  schoolIds.push(other.id);
  group = await createClassGroup(owner, school.id, { name: 'Sub-9 jobs (teste)' });
  const otherGroup = await createClassGroup(otherOwner, other.id, { name: 'Sub-9 outra (teste)' });

  const student = (name: string) => createStudent(owner, school.id, group.id, { p_name: name });
  [paying, withDiscount, inactive, noPlan, scholarship, lastMonthStudent] = await Promise.all([
    student('Pagante (teste)'),
    student('Com desconto (teste)'),
    student('Inativo (teste)'),
    student('Sem mensalidade (teste)'),
    student('Bolsista (teste)'),
    student('Desde o mês passado (teste)'),
  ]);
  otherStudent = await createStudent(otherOwner, other.id, otherGroup.id, {
    p_name: 'Aluno da outra escola (teste)',
  });

  await setTuitionPlan(owner, paying.id, { amountCents: 15000, dueDay: 31, startMonth: month });
  await setTuitionPlan(owner, withDiscount.id, {
    amountCents: 9999,
    dueDay: 31,
    discountPercent: 15,
    discountReason: 'sibling',
    startMonth: month,
  });
  await setTuitionPlan(owner, inactive.id, { amountCents: 15000, dueDay: 31, startMonth: month });
  await setTuitionPlan(owner, scholarship.id, {
    amountCents: 15000,
    dueDay: 31,
    discountPercent: 100,
    discountReason: 'scholarship',
    startMonth: month,
  });
  await setTuitionPlan(otherOwner, otherStudent.id, {
    amountCents: 15000,
    dueDay: 31,
    startMonth: month,
  });
  const { error } = await owner.client
    .from('students')
    .update({ active: false })
    .eq('id', inactive.id);
  if (error) throw error;

  // Cobrança pendente do mês passado, vencida: o mark-overdue tem de pegar.
  const old = await adminInsertPlan(lastMonthStudent, { start_month: lastMonth, due_day: 5 });
  lastMonthInvoice = await adminInsertInvoice(invoiceRow(lastMonthStudent, old));
});

afterAll(async () => {
  await cleanup(schoolIds);
});

describe('generate-monthly-invoices no banco', () => {
  let afterFirst: Invoice[];

  it('primeira rodada: uma cobrança por aluno ativo com mensalidade, com o valor e o vencimento certos', async () => {
    const { entries, log } = collect();
    const summary = await generateMonthlyInvoices(store, { schoolIds: [school.id], log });
    expect(summary).toEqual({ schools: 1, schoolsFailed: 0, changed: 3, refused: 0 });
    expect(entries[0]).toMatchObject({
      school_id: school.id,
      month,
      created: 3,
      refused: 0,
      skipped_inactive: 1,
      skipped_no_plan: 1,
      skipped_full_scholarship: 1,
    });

    afterFirst = await schoolInvoices(school.id);
    const thisMonth = afterFirst.filter((i) => i.reference_month === month);
    const byStudent = new Map(thisMonth.map((i) => [i.student_id, i]));
    expect([...byStudent.keys()].sort()).toEqual(
      [paying.id, withDiscount.id, lastMonthStudent.id].sort(),
    );
    for (const left of [inactive, noPlan, scholarship]) {
      expect(await adminGetInvoices(left.id)).toEqual([]);
    }
    expect(byStudent.get(paying.id)).toMatchObject({ amount_cents: 15000, status: 'pending' });
    expect(byStudent.get(withDiscount.id)).toMatchObject({ amount_cents: 8499 });
    expect(byStudent.get(paying.id)?.guardian_id).toBe(paying.guardian_id);
    // Dia 31 no último dia do mês, e nunca antes de hoje.
    const due = byStudent.get(paying.id)!.due_date;
    expect(due >= todayInSaoPaulo()).toBe(true);
    expect(due.slice(0, 7)).toBe(month.slice(0, 7));
    // A versão do mês passado (dia 5) gera a deste mês: dia 5 ou hoje, se já passou.
    const fromOld = byStudent.get(lastMonthStudent.id)!.due_date;
    expect(fromOld).toBe(
      todayInSaoPaulo() > `${month.slice(0, 8)}05` ? todayInSaoPaulo() : `${month.slice(0, 8)}05`,
    );
  });

  it('segunda rodada: zero criadas e nada muda', async () => {
    const { entries, log } = collect();
    const summary = await generateMonthlyInvoices(store, { schoolIds: [school.id], log });
    expect(summary.changed).toBe(0);
    expect(entries[0]).toMatchObject({
      planned: 0,
      created: 0,
      already_existing: 0,
      refused: 0,
      skipped_already_invoiced: 3,
    });
    expect(await schoolInvoices(school.id)).toEqual(afterFirst);
  });

  it('não mexe na escola que não foi pedida', async () => {
    expect(await adminGetInvoices(otherStudent.id)).toEqual([]);
  });

  it('lote com uma cobrança de valor errado no meio: o gatilho recusa só ela, as outras entram', async () => {
    const [s1, s2, s3] = await Promise.all(
      ['Lote 1 (teste)', 'Lote 2 (teste)', 'Lote 3 (teste)'].map((name) =>
        createStudent(owner, school.id, group.id, { p_name: name }),
      ),
    );
    const plans = await Promise.all(
      [s1!, s2!, s3!].map((s) =>
        setTuitionPlan(owner, s.id, { amountCents: 15000, dueDay: 28, startMonth: month }),
      ),
    );
    const invoices = [s1!, s2!, s3!].map((s, index) => ({
      studentId: s.id,
      guardianId: s.guardian_id,
      tuitionPlanId: plans[index]!.id,
      referenceMonth: month,
      // A do meio com 1 centavo a menos.
      amountCents: index === 1 ? 14999 : 15000,
      dueDate: `${month.slice(0, 8)}28`,
    }));
    const result = await insertWithFallback(store, school.id, invoices);
    expect(result).toEqual({
      created: 2,
      refused: [{ studentId: s2!.id, code: 'invoice_plan_mismatch' }],
    });
    expect(await adminGetInvoices(s1!.id)).toHaveLength(1);
    expect(await adminGetInvoices(s2!.id)).toEqual([]);
    expect(await adminGetInvoices(s3!.id)).toHaveLength(1);
  });
});

describe('mark-overdue no banco', () => {
  it('a pendente vencida vira atrasada; a segunda rodada não muda nada', async () => {
    const first = collect();
    const summary = await markOverdue(store, { schoolIds: [school.id], log: first.log });
    expect(summary.changed).toBeGreaterThanOrEqual(1);
    expect(first.entries[0]).toMatchObject({ school_id: school.id, today: todayInSaoPaulo() });
    const [old] = (await adminGetInvoices(lastMonthStudent.id)).filter(
      (i) => i.id === lastMonthInvoice.id,
    );
    expect(old?.status).toBe('overdue');
    // As deste mês vencem hoje ou depois: continuam pendentes.
    const thisMonth = (await schoolInvoices(school.id)).filter((i) => i.reference_month === month);
    expect(thisMonth.every((i) => i.status === 'pending')).toBe(true);

    const snapshot = await schoolInvoices(school.id);
    const second = collect();
    const again = await markOverdue(store, { schoolIds: [school.id], log: second.log });
    expect(again.changed).toBe(0);
    expect(second.entries[0]).toMatchObject({ updated: 0 });
    expect(await schoolInvoices(school.id)).toEqual(snapshot);
  });
});
