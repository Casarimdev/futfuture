import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DISCOUNT_CASES } from '../../packages/shared/test/fixtures/discountCases';
import {
  CHECK_VIOLATION,
  FOREIGN_KEY_VIOLATION,
  NOT_NULL_VIOLATION,
  PERMISSION_DENIED,
  UNIQUE_VIOLATION,
  addMember,
  addMonths,
  admin,
  adminCallInsertInvoice,
  adminGetImport,
  adminGetInvoices,
  adminGetPlans,
  adminInsertInvoice,
  adminInsertPlan,
  anonClient,
  callImportTuition,
  callSetTuitionPlan,
  cleanup,
  createClassGroup,
  createSchool,
  createStudent,
  createTestUser,
  currentMonth,
  fakePhone,
  invoiceRow,
  setTuitionPlan,
  type ClassGroup,
  type ImportRecord,
  type Invoice,
  type School,
  type Student,
  type TestUser,
  type TuitionPlan,
} from './helpers';

// A: owner da escola A. B: owner da escola B. C: coach da escola A. E: admin da escola A.
let userA: TestUser;
let userB: TestUser;
let userC: TestUser;
let userE: TestUser;
let schoolA: School;
let schoolB: School;
let groupA: ClassGroup;
let groupB: ClassGroup;
let studentA: Student;
let studentB: Student;
let planA: TuitionPlan;
let planB: TuitionPlan;
let invoiceA: Invoice;
let invoiceB: Invoice;
const schoolIds: string[] = [];

const month = currentMonth();
const nextMonth = addMonths(month, 1);
const lastMonth = addMonths(month, -1);

function newStudent(name = 'Aluno mensalidade (teste)', overrides: Record<string, unknown> = {}) {
  return createStudent(userA, schoolA.id, groupA.id, { p_name: name, ...overrides });
}

async function inactivate(student: Student) {
  const { error } = await userA.client
    .from('students')
    .update({ active: false })
    .eq('id', student.id);
  if (error) throw error;
}

beforeAll(async () => {
  [userA, userB, userC, userE] = await Promise.all([
    createTestUser('tui-a'),
    createTestUser('tui-b'),
    createTestUser('tui-c'),
    createTestUser('tui-e'),
  ]);

  schoolA = await createSchool(userA, 'Escola A mensalidade (teste)');
  schoolIds.push(schoolA.id);
  schoolB = await createSchool(userB, 'Escola B mensalidade (teste)');
  schoolIds.push(schoolB.id);
  await addMember(userA, schoolA.id, userC, 'coach');
  await addMember(userA, schoolA.id, userE, 'admin');

  groupA = await createClassGroup(userA, schoolA.id, { name: 'Sub-9 A mensalidade (teste)' });
  groupB = await createClassGroup(userB, schoolB.id, { name: 'Sub-9 B mensalidade (teste)' });

  studentA = await newStudent('Aluno base A (teste)');
  studentB = await createStudent(userB, schoolB.id, groupB.id, { p_name: 'Aluno base B (teste)' });

  planA = await setTuitionPlan(userA, studentA.id, {
    amountCents: 15000,
    dueDay: 10,
    startMonth: month,
  });
  planB = await setTuitionPlan(userB, studentB.id, {
    amountCents: 18000,
    dueDay: 5,
    startMonth: month,
  });
  invoiceA = await adminInsertInvoice(invoiceRow(studentA, planA));
  invoiceB = await adminInsertInvoice(invoiceRow(studentB, planB));
});

afterAll(async () => {
  await cleanup(schoolIds);
});

// ---------------------------------------------------------------------------
// Isolamento entre escolas
// ---------------------------------------------------------------------------

describe('isolamento: o dono da escola A e os dados da escola B', () => {
  it('não lê as mensalidades nem as cobranças da B', async () => {
    const plans = await userA.client.from('tuition_plans').select('id').eq('school_id', schoolB.id);
    expect(plans.error).toBeNull();
    expect(plans.data).toEqual([]);
    const invoices = await userA.client.from('invoices').select('id').eq('school_id', schoolB.id);
    expect(invoices.error).toBeNull();
    expect(invoices.data).toEqual([]);
    // As linhas existem: a B lê as próprias.
    const own = await userB.client.from('invoices').select('id').eq('school_id', schoolB.id);
    expect(own.data).toEqual([{ id: invoiceB.id }]);
  });

  it('não insere, não altera e não apaga nada da B', async () => {
    const insertPlan = await userA.client.from('tuition_plans').insert({
      school_id: schoolB.id,
      student_id: studentB.id,
      start_month: nextMonth,
      amount_cents: 100,
      due_day: 1,
    });
    expect(insertPlan.error?.code).toBe(PERMISSION_DENIED);

    const insertInvoice = await userA.client
      .from('invoices')
      .insert(invoiceRow(studentB, planB, { reference_month: nextMonth }));
    expect(insertInvoice.error?.code).toBe(PERMISSION_DENIED);

    const updatePlan = await userA.client
      .from('tuition_plans')
      .update({ amount_cents: 100 })
      .eq('id', planB.id);
    expect(updatePlan.error?.code).toBe(PERMISSION_DENIED);

    const updateInvoice = await userA.client
      .from('invoices')
      .update({ status: 'cancelled' })
      .eq('id', invoiceB.id);
    expect(updateInvoice.error?.code).toBe(PERMISSION_DENIED);

    const deletePlan = await userA.client.from('tuition_plans').delete().eq('id', planB.id);
    expect(deletePlan.error?.code).toBe(PERMISSION_DENIED);
    const deleteInvoice = await userA.client.from('invoices').delete().eq('id', invoiceB.id);
    expect(deleteInvoice.error?.code).toBe(PERMISSION_DENIED);

    expect(await adminGetPlans(studentB.id)).toEqual([planB]);
    expect(await adminGetInvoices(studentB.id)).toEqual([invoiceB]);
  });

  it('não muda a mensalidade de um aluno nem de uma turma da B, nem importa na B', async () => {
    const single = await callSetTuitionPlan(userA, studentB.id, {
      amountCents: 100,
      dueDay: 1,
      startMonth: month,
    });
    expect(single.error?.hint).toBe('student_not_found');

    const group = await userA.client.rpc('set_class_group_tuition', {
      p_class_group_id: groupB.id,
      p_amount_cents: 100,
      p_due_day: 1,
      p_start_month: month,
    });
    expect(group.error?.hint).toBe('class_group_not_found');

    const imported = await callImportTuition(
      userA,
      schoolB.id,
      [{ line: 2, name: 'Aluno base B (teste)', guardian_phone: fakePhone(), amount_cents: 100 }],
      { dueDay: 1, startMonth: month },
    );
    expect(imported.error?.code).toBe(PERMISSION_DENIED);

    expect(await adminGetPlans(studentB.id)).toEqual([planB]);
  });

  it('sem login não lê nada', async () => {
    const anon = anonClient();
    const plans = await anon.from('tuition_plans').select('id');
    expect(plans.error?.code).toBe(PERMISSION_DENIED);
    const invoices = await anon.from('invoices').select('id');
    expect(invoices.error?.code).toBe(PERMISSION_DENIED);
    const rpc = await anon.rpc('set_tuition_plan', {
      p_student_id: studentA.id,
      p_amount_cents: 100,
      p_due_day: 1,
    });
    expect(rpc.error?.code).toBe(PERMISSION_DENIED);
  });
});

// ---------------------------------------------------------------------------
// Papéis
// ---------------------------------------------------------------------------

describe('papéis na mesma escola', () => {
  it('o coach não lê mensalidades nem cobranças, que o dono vê', async () => {
    const coachPlans = await userC.client
      .from('tuition_plans')
      .select('id')
      .eq('school_id', schoolA.id);
    expect(coachPlans.error).toBeNull();
    expect(coachPlans.data).toEqual([]);
    const coachInvoices = await userC.client
      .from('invoices')
      .select('id')
      .eq('school_id', schoolA.id);
    expect(coachInvoices.error).toBeNull();
    expect(coachInvoices.data).toEqual([]);

    const ownerPlans = await userA.client.from('tuition_plans').select('id').eq('id', planA.id);
    expect(ownerPlans.data).toEqual([{ id: planA.id }]);
    const ownerInvoices = await userA.client.from('invoices').select('id').eq('id', invoiceA.id);
    expect(ownerInvoices.data).toEqual([{ id: invoiceA.id }]);
  });

  it('o coach não escreve direto nem chama as funções', async () => {
    const insert = await userC.client.from('tuition_plans').insert({
      school_id: schoolA.id,
      student_id: studentA.id,
      start_month: nextMonth,
      amount_cents: 100,
      due_day: 1,
    });
    expect(insert.error?.code).toBe(PERMISSION_DENIED);
    const update = await userC.client
      .from('invoices')
      .update({ status: 'cancelled' })
      .eq('id', invoiceA.id);
    expect(update.error?.code).toBe(PERMISSION_DENIED);
    const del = await userC.client.from('tuition_plans').delete().eq('id', planA.id);
    expect(del.error?.code).toBe(PERMISSION_DENIED);

    const single = await callSetTuitionPlan(userC, studentA.id, { amountCents: 100, dueDay: 1 });
    expect(single.error?.code).toBe(PERMISSION_DENIED);
    const group = await userC.client.rpc('set_class_group_tuition', {
      p_class_group_id: groupA.id,
      p_amount_cents: 100,
      p_due_day: 1,
      p_start_month: month,
    });
    expect(group.error?.code).toBe(PERMISSION_DENIED);
    const imported = await callImportTuition(
      userC,
      schoolA.id,
      [{ line: 2, name: 'Aluno base A (teste)', guardian_phone: fakePhone(), amount_cents: 100 }],
      { dueDay: 1, startMonth: month },
    );
    expect(imported.error?.code).toBe(PERMISSION_DENIED);

    expect(await adminGetPlans(studentA.id)).toEqual([planA]);
    expect((await adminGetInvoices(studentA.id))[0]?.status).toBe('pending');
  });

  it('o dono não escreve direto nas tabelas, nem na própria escola', async () => {
    const insert = await userA.client.from('tuition_plans').insert({
      school_id: schoolA.id,
      student_id: studentA.id,
      start_month: nextMonth,
      amount_cents: 100,
      due_day: 1,
    });
    expect(insert.error?.code).toBe(PERMISSION_DENIED);
    const update = await userA.client
      .from('tuition_plans')
      .update({ amount_cents: 100 })
      .eq('id', planA.id);
    expect(update.error?.code).toBe(PERMISSION_DENIED);
    const insertInvoice = await userA.client
      .from('invoices')
      .insert(invoiceRow(studentA, planA, { reference_month: nextMonth }));
    expect(insertInvoice.error?.code).toBe(PERMISSION_DENIED);
    const updateInvoice = await userA.client
      .from('invoices')
      .update({ status: 'cancelled' })
      .eq('id', invoiceA.id);
    expect(updateInvoice.error?.code).toBe(PERMISSION_DENIED);
    const deleteInvoice = await userA.client.from('invoices').delete().eq('id', invoiceA.id);
    expect(deleteInvoice.error?.code).toBe(PERMISSION_DENIED);
  });

  it('o admin define a mensalidade', async () => {
    const student = await newStudent('Aluno do admin (teste)');
    const plan = await setTuitionPlan(userE, student.id, {
      amountCents: 12000,
      dueDay: 15,
      startMonth: month,
    });
    expect(plan).toMatchObject({ amount_cents: 12000, due_day: 15, start_month: month });
  });
});

// ---------------------------------------------------------------------------
// Regra do mês de início
// ---------------------------------------------------------------------------

describe('set_tuition_plan: mês de início', () => {
  it('a primeira mensalidade pede o mês e aceita este ou o próximo', async () => {
    const student = await newStudent();
    const none = await callSetTuitionPlan(userA, student.id, { amountCents: 15000, dueDay: 10 });
    expect(none.error?.hint).toBe('tuition_start_month_invalid');
    const far = await callSetTuitionPlan(userA, student.id, {
      amountCents: 15000,
      dueDay: 10,
      startMonth: addMonths(month, 2),
    });
    expect(far.error?.hint).toBe('tuition_start_month_invalid');
    const past = await callSetTuitionPlan(userA, student.id, {
      amountCents: 15000,
      dueDay: 10,
      startMonth: lastMonth,
    });
    expect(past.error?.hint).toBe('tuition_start_month_invalid');
    expect(await adminGetPlans(student.id)).toEqual([]);

    const next = await setTuitionPlan(userA, student.id, {
      amountCents: 15000,
      dueDay: 10,
      startMonth: nextMonth,
    });
    expect(next.start_month).toBe(nextMonth);
  });

  it('corrigir antes da cobrança troca a versão deste mês no lugar', async () => {
    const student = await newStudent();
    const first = await setTuitionPlan(userA, student.id, {
      amountCents: 1500,
      dueDay: 10,
      startMonth: month,
    });
    const fixed = await setTuitionPlan(userA, student.id, {
      amountCents: 15000,
      dueDay: 12,
      startMonth: month,
    });
    expect(fixed.id).toBe(first.id);
    const plans = await adminGetPlans(student.id);
    expect(plans).toHaveLength(1);
    expect(plans[0]).toMatchObject({ start_month: month, amount_cents: 15000, due_day: 12 });
  });

  it('trocar entre este mês e o próximo antes da cobrança deixa só a versão escolhida', async () => {
    const student = await newStudent();
    await setTuitionPlan(userA, student.id, { amountCents: 15000, dueDay: 10, startMonth: month });
    await setTuitionPlan(userA, student.id, {
      amountCents: 16000,
      dueDay: 10,
      startMonth: nextMonth,
    });
    expect((await adminGetPlans(student.id)).map((p) => p.start_month)).toEqual([nextMonth]);

    await setTuitionPlan(userA, student.id, { amountCents: 17000, dueDay: 10, startMonth: month });
    const plans = await adminGetPlans(student.id);
    expect(plans.map((p) => [p.start_month, p.amount_cents])).toEqual([[month, 17000]]);
  });

  it('depois da cobrança do mês, a mudança vale a partir do mês seguinte', async () => {
    const student = await newStudent();
    const plan = await setTuitionPlan(userA, student.id, {
      amountCents: 15000,
      dueDay: 10,
      startMonth: month,
    });
    await adminInsertInvoice(invoiceRow(student, plan));

    // O mês escolhido é ignorado: a versão deste mês já foi cobrada.
    const changed = await setTuitionPlan(userA, student.id, {
      amountCents: 16000,
      dueDay: 10,
      startMonth: month,
    });
    expect(changed.start_month).toBe(nextMonth);
    const plans = await adminGetPlans(student.id);
    expect(plans.map((p) => [p.start_month, p.amount_cents])).toEqual([
      [month, 15000],
      [nextMonth, 16000],
    ]);

    // Mudar de novo no mesmo mês só troca a versão do mês seguinte.
    const again = await setTuitionPlan(userA, student.id, { amountCents: 16500, dueDay: 5 });
    expect(again.id).toBe(changed.id);
    expect((await adminGetPlans(student.id)).map((p) => p.amount_cents)).toEqual([15000, 16500]);
  });

  it('versão que começou no mês passado conta como cobrada, mesmo sem cobrança', async () => {
    const student = await newStudent();
    await adminInsertPlan(student, { start_month: lastMonth });
    const changed = await setTuitionPlan(userA, student.id, {
      amountCents: 20000,
      dueDay: 10,
      startMonth: month,
    });
    expect(changed.start_month).toBe(nextMonth);
  });

  it('valida valor, dia, desconto e motivo com códigos fixos', async () => {
    const student = await newStudent();
    const cases: [Parameters<typeof callSetTuitionPlan>[2], string][] = [
      [{ amountCents: 99, dueDay: 10 }, 'tuition_amount_invalid'],
      [{ amountCents: 1000001, dueDay: 10 }, 'tuition_amount_invalid'],
      [{ amountCents: 15000, dueDay: 0 }, 'tuition_due_day_invalid'],
      [{ amountCents: 15000, dueDay: 32 }, 'tuition_due_day_invalid'],
      [
        { amountCents: 15000, dueDay: 10, discountPercent: 101, discountReason: 'other' },
        'tuition_discount_invalid',
      ],
      [
        { amountCents: 15000, dueDay: 10, discountPercent: -1, discountReason: 'other' },
        'tuition_discount_invalid',
      ],
      [{ amountCents: 15000, dueDay: 10, discountPercent: 10 }, 'tuition_discount_reason_invalid'],
      [
        { amountCents: 15000, dueDay: 10, discountReason: 'sibling' },
        'tuition_discount_reason_invalid',
      ],
    ];
    for (const [args, hint] of cases) {
      const { error } = await callSetTuitionPlan(userA, student.id, { startMonth: month, ...args });
      expect(error?.hint, JSON.stringify(args)).toBe(hint);
    }
    const wrongReason = await userA.client.rpc('set_tuition_plan', {
      p_student_id: student.id,
      p_amount_cents: 15000,
      p_due_day: 10,
      p_discount_percent: 10,
      p_discount_reason: 'amigo',
      p_start_month: month,
    });
    expect(wrongReason.error?.hint).toBe('tuition_discount_reason_invalid');
    expect(await adminGetPlans(student.id)).toEqual([]);
  });

  it('aceita vencimento no dia 31 e desconto com motivo', async () => {
    const student = await newStudent();
    const plan = await setTuitionPlan(userA, student.id, {
      amountCents: 15000,
      dueDay: 31,
      discountPercent: 50,
      discountReason: 'sibling',
      startMonth: month,
    });
    expect(plan).toMatchObject({ due_day: 31, discount_percent: 50, discount_reason: 'sibling' });
  });

  it('aluno inativo não recebe mensalidade', async () => {
    const student = await newStudent();
    await inactivate(student);
    const { error } = await callSetTuitionPlan(userA, student.id, {
      amountCents: 15000,
      dueDay: 10,
      startMonth: month,
    });
    expect(error?.hint).toBe('student_inactive');
  });
});

// ---------------------------------------------------------------------------
// Turma inteira
// ---------------------------------------------------------------------------

describe('set_class_group_tuition', () => {
  it('aplica a todos os alunos ativos da turma, mantendo o desconto de cada um', async () => {
    const group = await createClassGroup(userA, schoolA.id, { name: 'Turma inteira (teste)' });
    const withDiscount = await createStudent(userA, schoolA.id, group.id, {
      p_name: 'Irmão com desconto (teste)',
    });
    const withoutPlan = await createStudent(userA, schoolA.id, group.id, {
      p_name: 'Sem mensalidade (teste)',
    });
    const inactive = await createStudent(userA, schoolA.id, group.id, {
      p_name: 'Inativo da turma (teste)',
    });
    await inactivate(inactive);
    await setTuitionPlan(userA, withDiscount.id, {
      amountCents: 10000,
      dueDay: 20,
      discountPercent: 10,
      discountReason: 'sibling',
      startMonth: month,
    });

    const { data, error } = await userA.client.rpc('set_class_group_tuition', {
      p_class_group_id: group.id,
      p_amount_cents: 20000,
      p_due_day: 5,
      p_start_month: month,
    });
    expect(error).toBeNull();
    expect(data).toEqual({ students: 2, from_current_month: 2, from_next_month: 0 });

    expect(await adminGetPlans(withDiscount.id)).toMatchObject([
      { amount_cents: 20000, due_day: 5, discount_percent: 10, discount_reason: 'sibling' },
    ]);
    expect(await adminGetPlans(withoutPlan.id)).toMatchObject([
      { amount_cents: 20000, due_day: 5, discount_percent: 0, discount_reason: null },
    ]);
    expect(await adminGetPlans(inactive.id)).toEqual([]);
  });

  it('quem já foi cobrado neste mês muda só a partir do próximo', async () => {
    const group = await createClassGroup(userA, schoolA.id, { name: 'Turma cobrada (teste)' });
    const billed = await createStudent(userA, schoolA.id, group.id, {
      p_name: 'Já cobrado (teste)',
    });
    const fresh = await createStudent(userA, schoolA.id, group.id, { p_name: 'Novo (teste)' });
    const plan = await setTuitionPlan(userA, billed.id, {
      amountCents: 15000,
      dueDay: 10,
      startMonth: month,
    });
    await adminInsertInvoice(invoiceRow(billed, plan));

    const { data, error } = await userA.client.rpc('set_class_group_tuition', {
      p_class_group_id: group.id,
      p_amount_cents: 18000,
      p_due_day: 10,
      p_start_month: month,
    });
    expect(error).toBeNull();
    expect(data).toEqual({ students: 2, from_current_month: 1, from_next_month: 1 });
    expect((await adminGetPlans(fresh.id)).map((p) => p.start_month)).toEqual([month]);
  });

  it('turma sem alunos ativos avisa, e turma arquivada não é encontrada', async () => {
    const empty = await createClassGroup(userA, schoolA.id, { name: 'Turma vazia (teste)' });
    const { error } = await userA.client.rpc('set_class_group_tuition', {
      p_class_group_id: empty.id,
      p_amount_cents: 15000,
      p_due_day: 10,
      p_start_month: month,
    });
    expect(error?.hint).toBe('class_group_empty');

    const archive = await userA.client.rpc('archive_class_group', { p_class_group_id: empty.id });
    expect(archive.error).toBeNull();
    const archived = await userA.client.rpc('set_class_group_tuition', {
      p_class_group_id: empty.id,
      p_amount_cents: 15000,
      p_due_day: 10,
      p_start_month: month,
    });
    expect(archived.error?.hint).toBe('class_group_not_found');
  });

  it('um erro desfaz a turma toda', async () => {
    const group = await createClassGroup(userA, schoolA.id, { name: 'Turma sem mês (teste)' });
    const a = await createStudent(userA, schoolA.id, group.id, { p_name: 'Primeiro (teste)' });
    const b = await createStudent(userA, schoolA.id, group.id, { p_name: 'Segundo (teste)' });
    // Sem mês de início, quem não tem mensalidade não pode começar: a turma toda falha.
    const { error } = await userA.client.rpc('set_class_group_tuition', {
      p_class_group_id: group.id,
      p_amount_cents: 15000,
      p_due_day: 10,
    });
    expect(error?.hint).toBe('tuition_start_month_invalid');
    expect(await adminGetPlans(a.id)).toEqual([]);
    expect(await adminGetPlans(b.id)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Importação dos valores
// ---------------------------------------------------------------------------

describe('import_tuition_plans', () => {
  let record: ImportRecord;

  it('casa pelo nome sem acento e telefone, e conta atualizados, iguais e erros', async () => {
    const phone = fakePhone();
    const found = await newStudent('José da Conceição (teste)', { p_guardian_phone: phone });
    const keepsPlan = await newStudent('Mantém o plano (teste)');
    await setTuitionPlan(userA, keepsPlan.id, {
      amountCents: 10000,
      dueDay: 20,
      discountPercent: 50,
      discountReason: 'scholarship',
      startMonth: month,
    });
    const keepsPhone = (
      await admin.from('guardians').select('phone').eq('id', keepsPlan.guardian_id).single()
    ).data!.phone as string;
    const same = await newStudent('Mesmo valor (teste)');
    await setTuitionPlan(userA, same.id, { amountCents: 13000, dueDay: 10, startMonth: month });
    const samePhone = (
      await admin.from('guardians').select('phone').eq('id', same.guardian_id).single()
    ).data!.phone as string;
    const twinPhone = fakePhone();
    await newStudent('Gêmeo Repetido (teste)', { p_guardian_phone: twinPhone });
    await newStudent('Gêmeo Repetido (teste)', { p_guardian_phone: twinPhone });
    const inactivePhone = fakePhone();
    const inactive = await newStudent('Inativo importado (teste)', {
      p_guardian_phone: inactivePhone,
    });
    await inactivate(inactive);

    const { data, error } = await callImportTuition(
      userA,
      schoolA.id,
      [
        {
          line: 2,
          name: '  JOSE  da conceicao (teste) ',
          guardian_phone: phone,
          amount_cents: 17000,
        },
        {
          line: 3,
          name: 'Mantém o plano (teste)',
          guardian_phone: keepsPhone,
          amount_cents: 12000,
        },
        { line: 4, name: 'Mesmo valor (teste)', guardian_phone: samePhone, amount_cents: 13000 },
        {
          line: 5,
          name: 'Ninguém com esse nome (teste)',
          guardian_phone: phone,
          amount_cents: 15000,
        },
        { line: 6, name: 'Gêmeo Repetido (teste)', guardian_phone: twinPhone, amount_cents: 15000 },
        {
          line: 7,
          name: 'Inativo importado (teste)',
          guardian_phone: inactivePhone,
          amount_cents: 15000,
        },
      ],
      { dueDay: 8, startMonth: month, rejected: [{ line: 8, code: 'amount_invalid' }] },
    );
    expect(error).toBeNull();
    const result = data as { import_id: string; results: unknown[] };
    expect(result.results).toEqual([
      { line: 2, status: 'updated' },
      { line: 3, status: 'updated' },
      { line: 4, status: 'unchanged' },
      { line: 5, status: 'error', code: 'student_not_found' },
      { line: 6, status: 'error', code: 'student_ambiguous' },
      { line: 7, status: 'error', code: 'student_inactive' },
    ]);

    expect(await adminGetPlans(found.id)).toMatchObject([
      { start_month: month, amount_cents: 17000, due_day: 8, discount_percent: 0 },
    ]);
    // Quem já tinha mensalidade mantém o dia e o desconto.
    expect(await adminGetPlans(keepsPlan.id)).toMatchObject([
      { amount_cents: 12000, due_day: 20, discount_percent: 50, discount_reason: 'scholarship' },
    ]);

    const saved = await adminGetImport(result.import_id);
    if (!saved) throw new Error('importação não gravada');
    record = saved;
    expect(record).toMatchObject({
      school_id: schoolA.id,
      kind: 'tuition',
      source: 'xlsx',
      rows_total: 7,
      rows_ok: 2,
      rows_skipped: 1,
      rows_error: 4,
      created_by: userA.id,
    });
    expect(record.errors).toEqual([
      { line: 5, code: 'student_not_found' },
      { line: 6, code: 'student_ambiguous' },
      { line: 7, code: 'student_inactive' },
      { line: 8, code: 'amount_invalid' },
    ]);
  });

  it('quem não tem mensalidade e veio sem dia de vencimento fica com erro', async () => {
    const phone = fakePhone();
    const student = await newStudent('Sem dia (teste)', { p_guardian_phone: phone });
    const { data, error } = await callImportTuition(
      userA,
      schoolA.id,
      [{ line: 2, name: 'Sem dia (teste)', guardian_phone: phone, amount_cents: 15000 }],
      { startMonth: month },
    );
    expect(error).toBeNull();
    expect((data as { results: unknown[] }).results).toEqual([
      { line: 2, status: 'error', code: 'tuition_due_day_invalid' },
    ]);
    expect(await adminGetPlans(student.id)).toEqual([]);
  });

  it('recusa formato desconhecido, lista colada e pedido vazio', async () => {
    const row = {
      line: 2,
      name: 'Qualquer (teste)',
      guardian_phone: fakePhone(),
      amount_cents: 15000,
    };
    const paste = await callImportTuition(userA, schoolA.id, [row], { source: 'paste' });
    expect(paste.error?.hint).toBe('import_invalid');
    const floatAmount = await callImportTuition(userA, schoolA.id, [
      { ...row, amount_cents: 150.5 },
    ]);
    expect(floatAmount.error?.hint).toBe('import_invalid');
    const repeated = await callImportTuition(userA, schoolA.id, [row, { ...row }]);
    expect(repeated.error?.hint).toBe('import_invalid');
    const empty = await callImportTuition(userA, schoolA.id, []);
    expect(empty.error?.hint).toBe('import_empty');
  });
});

// ---------------------------------------------------------------------------
// Cobranças: trava de duplicidade e gatilhos
// ---------------------------------------------------------------------------

describe('invoices: uma por aluno e mês', () => {
  it('o segundo insert do mesmo aluno e mês é recusado pelo banco', async () => {
    const again = await adminCallInsertInvoice(invoiceRow(studentA, planA));
    expect(again.error?.code).toBe(UNIQUE_VIOLATION);
    expect(await adminGetInvoices(studentA.id)).toHaveLength(1);
  });

  it('dois inserts ao mesmo tempo criam exatamente uma cobrança', async () => {
    const student = await newStudent('Corrida (teste)');
    const plan = await setTuitionPlan(userA, student.id, {
      amountCents: 15000,
      dueDay: 10,
      startMonth: month,
    });
    const results = await Promise.all([
      adminCallInsertInvoice(invoiceRow(student, plan)),
      adminCallInsertInvoice(invoiceRow(student, plan)),
    ]);
    expect(results.filter((r) => r.error === null)).toHaveLength(1);
    expect(results.find((r) => r.error !== null)?.error?.code).toBe(UNIQUE_VIOLATION);
    expect(await adminGetInvoices(student.id)).toHaveLength(1);
  });
});

describe('invoices_check_insert', () => {
  it('aluno inativo não recebe cobrança', async () => {
    const student = await newStudent();
    const plan = await setTuitionPlan(userA, student.id, {
      amountCents: 15000,
      dueDay: 10,
      startMonth: month,
    });
    await inactivate(student);
    const { error } = await adminCallInsertInvoice(invoiceRow(student, plan));
    expect(error?.hint).toBe('student_inactive');
  });

  it('a cobrança é do responsável atual do aluno', async () => {
    const student = await newStudent();
    const plan = await setTuitionPlan(userA, student.id, {
      amountCents: 15000,
      dueDay: 10,
      startMonth: month,
    });
    const { error } = await adminCallInsertInvoice(
      invoiceRow(student, plan, { guardian_id: studentA.guardian_id }),
    );
    expect(error?.hint).toBe('invoice_guardian_mismatch');
  });

  it('a versão tem de ser do aluno, já valer e ser a do mês', async () => {
    const student = await newStudent();
    const old = await adminInsertPlan(student, { start_month: lastMonth, amount_cents: 15000 });
    const current = await adminInsertPlan(student, { start_month: month, amount_cents: 16000 });
    const future = await adminInsertPlan(student, { start_month: nextMonth, amount_cents: 17000 });

    const otherStudent = await adminCallInsertInvoice(
      invoiceRow(student, planA, { reference_month: month }),
    );
    expect(otherStudent.error?.hint).toBe('invoice_plan_mismatch');

    const notYet = await adminCallInsertInvoice(
      invoiceRow(student, future, { reference_month: month }),
    );
    expect(notYet.error?.hint).toBe('invoice_plan_mismatch');

    // Existe uma versão mais nova que já vale neste mês: a antiga não serve.
    const older = await adminCallInsertInvoice(
      invoiceRow(student, old, { reference_month: month }),
    );
    expect(older.error?.hint).toBe('invoice_plan_mismatch');

    // A antiga ainda é a do mês passado.
    const lastMonthInvoice = await adminCallInsertInvoice(invoiceRow(student, old));
    expect(lastMonthInvoice.error).toBeNull();
    const right = await adminCallInsertInvoice(invoiceRow(student, current));
    expect(right.error).toBeNull();
  });

  it('o valor tem de ser o da versão com o desconto, nem 1 centavo a mais ou a menos', async () => {
    const student = await newStudent();
    const plan = await setTuitionPlan(userA, student.id, {
      amountCents: 9999,
      dueDay: 10,
      discountPercent: 15,
      discountReason: 'other',
      startMonth: month,
    });
    const expected = invoiceRow(student, plan).amount_cents;
    expect(expected).toBe(8499);
    for (const amount of [expected + 1, expected - 1, 9999]) {
      const { error } = await adminCallInsertInvoice(
        invoiceRow(student, plan, { amount_cents: amount }),
      );
      expect(error?.hint, String(amount)).toBe('invoice_plan_mismatch');
    }
    expect(await adminGetInvoices(student.id)).toEqual([]);
  });

  it('aceita os casos de desconto compartilhados com o shared', async () => {
    for (const item of DISCOUNT_CASES) {
      const student = await newStudent(`Desconto ${item.percent} (teste)`);
      const plan = await adminInsertPlan(student, {
        start_month: month,
        amount_cents: item.amountCents,
        discount_percent: item.percent,
        discount_reason: item.percent === 0 ? null : 'other',
      });
      const { data, error } = await adminCallInsertInvoice(
        invoiceRow(student, plan, { amount_cents: item.expectedCents }),
      );
      if (item.expectedCents === 0) {
        // Bolsa integral: o valor 0 não vira cobrança.
        expect(error?.code, JSON.stringify(item)).toBe(CHECK_VIOLATION);
      } else {
        expect(error, JSON.stringify(item)).toBeNull();
        expect((data as Invoice).amount_cents).toBe(item.expectedCents);
      }
    }
  });

  it('toda cobrança nasce pendente', async () => {
    const student = await newStudent();
    const plan = await setTuitionPlan(userA, student.id, {
      amountCents: 15000,
      dueDay: 10,
      startMonth: month,
    });
    const paid = await adminCallInsertInvoice(
      invoiceRow(student, plan, {
        status: 'paid',
        paid_at: new Date().toISOString(),
        paid_amount_cents: 15000,
      }),
    );
    expect(paid.error?.hint).toBe('invoice_invalid');
    const overdue = await adminCallInsertInvoice(invoiceRow(student, plan, { status: 'overdue' }));
    expect(overdue.error?.hint).toBe('invoice_invalid');
  });

  it('vencimento fora do mês e mês que não é dia 1 são recusados', async () => {
    const student = await newStudent();
    const plan = await setTuitionPlan(userA, student.id, {
      amountCents: 15000,
      dueDay: 10,
      startMonth: month,
    });
    const outside = await adminCallInsertInvoice(
      invoiceRow(student, plan, { due_date: `${nextMonth.slice(0, 8)}01` }),
    );
    expect(outside.error?.code).toBe(CHECK_VIOLATION);
    const notFirst = await adminCallInsertInvoice(
      invoiceRow(student, plan, { reference_month: `${month.slice(0, 8)}02` }),
    );
    expect(notFirst.error?.code).toBe(CHECK_VIOLATION);
  });

  it('aluno sem responsável não existe: o banco recusa', async () => {
    const { error } = await admin.from('students').insert({
      school_id: schoolA.id,
      name: 'Sem responsável (teste)',
      guardian_id: null,
    });
    expect(error?.code).toBe(NOT_NULL_VIOLATION);
  });
});

describe('invoices_guard_update e tuition_plans_guard_update', () => {
  async function freshInvoice(): Promise<{
    student: Student;
    plan: TuitionPlan;
    invoice: Invoice;
  }> {
    const student = await newStudent();
    const plan = await setTuitionPlan(userA, student.id, {
      amountCents: 15000,
      dueDay: 10,
      startMonth: month,
    });
    const invoice = await adminInsertInvoice(invoiceRow(student, plan));
    return { student, plan, invoice };
  }

  it('dados da cobrança não mudam depois de criada', async () => {
    const { invoice } = await freshInvoice();
    for (const change of [
      { amount_cents: 100 },
      { due_date: `${month.slice(0, 8)}20` },
      { reference_month: nextMonth },
      { guardian_id: studentA.guardian_id },
    ]) {
      const { error } = await admin.from('invoices').update(change).eq('id', invoice.id);
      expect(error?.hint, JSON.stringify(change)).toBe('invoice_immutable');
    }
  });

  it('o status só anda pelo desenho: pendente → atrasada → paga, e paga não muda mais', async () => {
    const { invoice } = await freshInvoice();
    const overdue = await admin.from('invoices').update({ status: 'overdue' }).eq('id', invoice.id);
    expect(overdue.error).toBeNull();
    const back = await admin.from('invoices').update({ status: 'pending' }).eq('id', invoice.id);
    expect(back.error?.hint).toBe('invoice_status_transition');

    const paid = await admin
      .from('invoices')
      .update({
        status: 'paid_manual',
        method: 'manual',
        paid_at: new Date().toISOString(),
        paid_amount_cents: 15000,
      })
      .eq('id', invoice.id);
    expect(paid.error).toBeNull();
    const cancel = await admin
      .from('invoices')
      .update({ status: 'cancelled' })
      .eq('id', invoice.id);
    expect(cancel.error?.hint).toBe('invoice_closed');
  });

  it('paga sem data ou valor pagos é recusada', async () => {
    const { invoice } = await freshInvoice();
    const { error } = await admin.from('invoices').update({ status: 'paid' }).eq('id', invoice.id);
    expect(error?.code).toBe(CHECK_VIOLATION);
  });

  it('cancelada não volta', async () => {
    const { invoice } = await freshInvoice();
    const cancel = await admin
      .from('invoices')
      .update({ status: 'cancelled', cancelled_at: new Date().toISOString() })
      .eq('id', invoice.id);
    expect(cancel.error).toBeNull();
    const reopen = await admin.from('invoices').update({ status: 'pending' }).eq('id', invoice.id);
    expect(reopen.error?.hint).toBe('invoice_closed');
  });

  it('versão já cobrada não muda nem se apaga', async () => {
    const { plan } = await freshInvoice();
    const update = await admin
      .from('tuition_plans')
      .update({ amount_cents: 100 })
      .eq('id', plan.id);
    expect(update.error?.hint).toBe('tuition_plan_billed');
    const del = await admin.from('tuition_plans').delete().eq('id', plan.id);
    expect(del.error?.code).toBe(FOREIGN_KEY_VIOLATION);
  });

  it('o usuário não apaga cobrança nem a service role tem delete', async () => {
    const { invoice } = await freshInvoice();
    const del = await admin.from('invoices').delete().eq('id', invoice.id);
    expect(del.error?.code).toBe(PERMISSION_DENIED);
    expect(await adminGetInvoices(invoice.student_id)).toHaveLength(1);
  });
});
