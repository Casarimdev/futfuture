import { describe, expect, it } from 'vitest';
import {
  addMonths,
  centsToInput,
  daysInMonth,
  discountedAmountCents,
  dueDateFor,
  dueDayLabel,
  invoiceDueDate,
  isOverdue,
  latestPlan,
  monthStart,
  parseMoneyToCents,
  planForMonth,
  planMonthlyInvoices,
  tuitionErrorMessage,
  tuitionPlanFormSchema,
  tuitionPlanRequestSchema,
  tuitionStartRule,
  type BillingStudent,
  type TuitionPlanVersion,
} from '../src';
import { DISCOUNT_CASES } from './fixtures/discountCases';

function plan(overrides: Partial<TuitionPlanVersion> = {}): TuitionPlanVersion {
  return {
    id: 'plan-1',
    studentId: 'student-1',
    startMonth: '2026-11-01',
    amountCents: 15000,
    dueDay: 10,
    discountPercent: 0,
    discountReason: null,
    ...overrides,
  };
}

function student(overrides: Partial<BillingStudent> = {}): BillingStudent {
  return { id: 'student-1', active: true, guardianId: 'guardian-1', ...overrides };
}

describe('meses', () => {
  it('início do mês e soma de meses, com virada de ano', () => {
    expect(monthStart('2026-11-12')).toBe('2026-11-01');
    expect(addMonths('2026-11-01', 1)).toBe('2026-12-01');
    expect(addMonths('2026-12-01', 1)).toBe('2027-01-01');
    expect(addMonths('2027-01-01', -1)).toBe('2026-12-01');
    expect(addMonths('2026-03-01', -14)).toBe('2025-01-01');
  });

  it.each([
    [2026, 2, 28],
    [2028, 2, 29],
    [2100, 2, 28],
    [2000, 2, 29],
    [2026, 4, 30],
    [2026, 1, 31],
    [2026, 12, 31],
  ])('%i-%i tem %i dias', (year, month, days) => {
    expect(daysInMonth(year, month)).toBe(days);
  });
});

describe('vencimento', () => {
  it.each([
    // dia 31: mês de 28, 29, 30 e 31 dias
    ['2026-02-01', 31, '2026-02-28'],
    ['2028-02-01', 31, '2028-02-29'],
    ['2026-04-01', 31, '2026-04-30'],
    ['2026-01-01', 31, '2026-01-31'],
    // dia 30 e 29 em fevereiro
    ['2026-02-01', 30, '2026-02-28'],
    ['2026-02-01', 29, '2026-02-28'],
    ['2028-02-01', 29, '2028-02-29'],
    // dia 28 e dias comuns não mudam
    ['2026-02-01', 28, '2026-02-28'],
    ['2026-11-01', 10, '2026-11-10'],
    ['2026-11-01', 1, '2026-11-01'],
  ])('%s, dia %i → %s', (month, day, expected) => {
    expect(dueDateFor(month, day)).toBe(expected);
  });

  it('aluno que entra no meio do mês: depois do dia de vencimento, vence no dia em que nasce', () => {
    expect(invoiceDueDate('2026-11-01', 10, '2026-11-20')).toBe('2026-11-20');
    // Antes do dia ou no próprio dia: o dia normal.
    expect(invoiceDueDate('2026-11-01', 10, '2026-11-05')).toBe('2026-11-10');
    expect(invoiceDueDate('2026-11-01', 10, '2026-11-10')).toBe('2026-11-10');
    // No mês seguinte volta ao dia normal.
    expect(invoiceDueDate('2026-12-01', 10, '2026-12-01')).toBe('2026-12-10');
    // Dia 31 em abril, criada no dia 30: vence no dia 30 (o último).
    expect(invoiceDueDate('2026-04-01', 31, '2026-04-30')).toBe('2026-04-30');
  });

  it('atrasada só depois do dia do vencimento', () => {
    expect(isOverdue('2026-11-10', '2026-11-10')).toBe(false);
    expect(isOverdue('2026-11-10', '2026-11-11')).toBe(true);
    expect(isOverdue('2026-11-30', '2026-12-01')).toBe(true);
  });

  it('rótulo do dia avisa do mês curto a partir do dia 29', () => {
    expect(dueDayLabel(10)).toBe('Vence todo dia 10');
    expect(dueDayLabel(31)).toBe('Vence todo dia 31 (ou no último dia, nos meses mais curtos)');
  });
});

describe('discountedAmountCents (mesmos casos do gatilho do banco)', () => {
  it.each(DISCOUNT_CASES.map((c) => [c.amountCents, c.percent, c.expectedCents]))(
    '%i com %i%% → %i',
    (amount, percent, expected) => {
      expect(discountedAmountCents(amount, percent)).toBe(expected);
    },
  );

  it('recusa centavos fracionados e desconto fora de 0 a 100', () => {
    expect(() => discountedAmountCents(150.5, 0)).toThrow(RangeError);
    expect(() => discountedAmountCents(15000, 101)).toThrow(RangeError);
    expect(() => discountedAmountCents(15000, 10.5)).toThrow(RangeError);
    expect(() => discountedAmountCents(-1, 0)).toThrow(RangeError);
  });
});

describe('versões da mensalidade', () => {
  const versions = [
    plan({ id: 'old', startMonth: '2026-09-01', amountCents: 14000 }),
    plan({ id: 'nov', startMonth: '2026-11-01', amountCents: 15000 }),
    plan({ id: 'dec', startMonth: '2026-12-01', amountCents: 16000 }),
  ];

  it('vale a de maior início até o mês', () => {
    expect(planForMonth(versions, '2026-08-01')).toBeNull();
    expect(planForMonth(versions, '2026-10-01')?.id).toBe('old');
    expect(planForMonth(versions, '2026-11-01')?.id).toBe('nov');
    expect(planForMonth(versions, '2027-03-01')?.id).toBe('dec');
    expect(latestPlan(versions)?.id).toBe('dec');
    expect(latestPlan([])).toBeNull();
  });

  it('mudança de valor no meio do mês: o mês atual fica com o valor antigo, o próximo com o novo', () => {
    const base = [plan({ id: 'nov', startMonth: '2026-11-01', amountCents: 15000 })];
    const rule = tuitionStartRule({ today: '2026-11-20', versions: base, invoicedThisMonth: true });
    expect(rule).toEqual({ kind: 'fixed', month: '2026-12-01' });
    const changed = [...base, plan({ id: 'dec', startMonth: '2026-12-01', amountCents: 17000 })];
    expect(planForMonth(changed, '2026-11-01')?.amountCents).toBe(15000);
    expect(planForMonth(changed, '2026-12-01')?.amountCents).toBe(17000);
  });
});

describe('tuitionStartRule (a mesma regra do apply_tuition_plan)', () => {
  const today = '2026-11-20';
  const choice = { kind: 'choice', options: ['2026-11-01', '2026-12-01'] };

  it('sem mensalidade: escolhe este mês ou o próximo', () => {
    expect(tuitionStartRule({ today, versions: [], invoicedThisMonth: false })).toEqual(choice);
  });

  it('versão deste mês ainda sem cobrança: escolhe de novo (corrigir antes de cobrar)', () => {
    const versions = [{ startMonth: '2026-11-01' }];
    expect(tuitionStartRule({ today, versions, invoicedThisMonth: false })).toEqual(choice);
  });

  it('só uma versão do mês que vem: escolhe de novo', () => {
    const versions = [{ startMonth: '2026-12-01' }];
    expect(tuitionStartRule({ today, versions, invoicedThisMonth: false })).toEqual(choice);
  });

  it('versão deste mês já cobrada: só a partir do próximo', () => {
    const versions = [{ startMonth: '2026-11-01' }];
    expect(tuitionStartRule({ today, versions, invoicedThisMonth: true })).toEqual({
      kind: 'fixed',
      month: '2026-12-01',
    });
  });

  it('versão de um mês anterior conta como cobrada, mesmo sem cobrança', () => {
    const versions = [{ startMonth: '2026-10-01' }];
    expect(tuitionStartRule({ today, versions, invoicedThisMonth: false })).toEqual({
      kind: 'fixed',
      month: '2026-12-01',
    });
  });

  it('em dezembro, o próximo é janeiro', () => {
    expect(
      tuitionStartRule({ today: '2026-12-31', versions: [], invoicedThisMonth: false }),
    ).toEqual({ kind: 'choice', options: ['2026-12-01', '2027-01-01'] });
  });
});

describe('planMonthlyInvoices', () => {
  it('uma cobrança por aluno ativo com mensalidade, com desconto e vencimento do mês', () => {
    const result = planMonthlyInvoices({
      today: '2026-11-01',
      students: [student()],
      plans: [plan({ discountPercent: 10, discountReason: 'sibling' })],
      invoicedStudentIds: [],
    });
    expect(result).toEqual({
      month: '2026-11-01',
      skipped: [],
      invoices: [
        {
          studentId: 'student-1',
          guardianId: 'guardian-1',
          tuitionPlanId: 'plan-1',
          referenceMonth: '2026-11-01',
          amountCents: 13500,
          dueDate: '2026-11-10',
        },
      ],
    });
  });

  it('deixa de fora com o motivo: inativo, sem responsável, sem mensalidade, bolsa integral', () => {
    const result = planMonthlyInvoices({
      today: '2026-11-01',
      students: [
        student({ id: 'inactive', active: false }),
        student({ id: 'no-guardian', guardianId: null }),
        student({ id: 'no-plan' }),
        student({ id: 'scholarship' }),
        student({ id: 'future-plan' }),
      ],
      plans: [
        plan({ id: 'p1', studentId: 'inactive' }),
        plan({ id: 'p2', studentId: 'no-guardian' }),
        plan({
          id: 'p3',
          studentId: 'scholarship',
          discountPercent: 100,
          discountReason: 'scholarship',
        }),
        plan({ id: 'p4', studentId: 'future-plan', startMonth: '2026-12-01' }),
      ],
      invoicedStudentIds: [],
    });
    expect(result.invoices).toEqual([]);
    expect(result.skipped).toEqual([
      { studentId: 'inactive', reason: 'inactive' },
      { studentId: 'no-guardian', reason: 'no_guardian' },
      { studentId: 'no-plan', reason: 'no_plan' },
      { studentId: 'scholarship', reason: 'full_scholarship' },
      { studentId: 'future-plan', reason: 'no_plan' },
    ]);
  });

  it('aluno que entra no meio do mês: valor cheio, vence no dia em que a cobrança nasce', () => {
    const result = planMonthlyInvoices({
      today: '2026-11-20',
      students: [student()],
      plans: [plan({ dueDay: 10 })],
      invoicedStudentIds: [],
    });
    expect(result.invoices[0]).toMatchObject({ amountCents: 15000, dueDate: '2026-11-20' });
  });

  it('usa a versão que vale no mês, não a mais nova', () => {
    const result = planMonthlyInvoices({
      today: '2026-11-01',
      students: [student()],
      plans: [
        plan({ id: 'nov', startMonth: '2026-11-01', amountCents: 15000 }),
        plan({ id: 'dec', startMonth: '2026-12-01', amountCents: 17000 }),
      ],
      invoicedStudentIds: [],
    });
    expect(result.invoices[0]).toMatchObject({ tuitionPlanId: 'nov', amountCents: 15000 });
  });

  it('vencimento no dia 31 em fevereiro e em abril', () => {
    const feb = planMonthlyInvoices({
      today: '2026-02-01',
      students: [student()],
      plans: [plan({ startMonth: '2026-01-01', dueDay: 31 })],
      invoicedStudentIds: [],
    });
    expect(feb.invoices[0]?.dueDate).toBe('2026-02-28');
    const apr = planMonthlyInvoices({
      today: '2026-04-01',
      students: [student()],
      plans: [plan({ startMonth: '2026-01-01', dueDay: 31 })],
      invoicedStudentIds: [],
    });
    expect(apr.invoices[0]?.dueDate).toBe('2026-04-30');
  });

  it('rodar de novo com as cobranças já criadas não devolve nenhuma', () => {
    const input = {
      today: '2026-11-01',
      students: [student({ id: 'a' }), student({ id: 'b' })],
      plans: [plan({ id: 'pa', studentId: 'a' }), plan({ id: 'pb', studentId: 'b' })],
    };
    const first = planMonthlyInvoices({ ...input, invoicedStudentIds: [] });
    expect(first.invoices).toHaveLength(2);
    const second = planMonthlyInvoices({
      ...input,
      invoicedStudentIds: first.invoices.map((invoice) => invoice.studentId),
    });
    expect(second.invoices).toEqual([]);
    expect(second.skipped.map((s) => s.reason)).toEqual(['already_invoiced', 'already_invoiced']);
  });
});

describe('parseMoneyToCents', () => {
  it.each([
    ['150', 15000],
    ['150,00', 15000],
    ['R$ 150,00', 15000],
    ['R$150', 15000],
    ['  150,5  ', 15050],
    // Casos que confundem a planilha brasileira:
    ['1.250', 125000], // mil duzentos e cinquenta, não 1,25
    ['1.250,00', 125000],
    ['R$ 1.250,50', 125050],
    ['1.250.000', 125000000],
    ['1,5', 150], // R$ 1,50
    ['1,50', 150],
    ['150.5', 15050], // texto de outra planilha com ponto decimal
    ['150.50', 15050],
    ['0,99', 99],
  ])('texto %j → %i', (text, cents) => {
    expect(parseMoneyToCents(text)).toBe(cents);
  });

  it.each([
    [150.5, 15050], // célula numérica do Excel: R$ 150,50
    [150, 15000],
    [1250, 125000],
    [1.25, 125], // número, não texto: o ponto é casa decimal
    [0.5, 50],
  ])('célula numérica %d → %i', (value, cents) => {
    expect(parseMoneyToCents(value)).toBe(cents);
  });

  it.each([
    ['', 'vazio'],
    ['   ', 'só espaço'],
    ['R$', 'só o símbolo'],
    ['-150', 'negativo'],
    ['-150,00', 'negativo com vírgula'],
    ['R$ -150', 'negativo com símbolo'],
    ['cento e cinquenta', 'por extenso'],
    ['150 reais', 'com palavra'],
    ['1,250', 'vírgula com 3 casas (ambíguo)'],
    ['1.2500', 'ponto com 4 casas'],
    ['150,555', 'mais de 2 casas'],
    ['1,250,00', 'duas vírgulas'],
    ['12.50.00', 'pontos fora do lugar'],
    ['1e3', 'notação científica'],
    ['9999999999', 'grande demais'],
  ])('recusa %j (%s)', (text) => {
    expect(parseMoneyToCents(text)).toBeNull();
  });

  it.each([
    [-150, 'negativo'],
    [150.555, 'mais de 2 casas'],
    [0.1 + 0.2, 'resto de conta com float'],
    [1e21, 'notação científica'],
    [Number.NaN, 'NaN'],
    [Number.POSITIVE_INFINITY, 'infinito'],
  ])('recusa a célula %d (%s)', (value) => {
    expect(parseMoneyToCents(value)).toBeNull();
  });

  it('recusa nulo e indefinido', () => {
    expect(parseMoneyToCents(null)).toBeNull();
    expect(parseMoneyToCents(undefined)).toBeNull();
  });

  it('devolve sempre inteiro e volta para o campo como texto', () => {
    for (const text of ['150,5', '1.250,99', '0,01']) {
      expect(Number.isInteger(parseMoneyToCents(text))).toBe(true);
    }
    expect(centsToInput(15000)).toBe('150,00');
    expect(centsToInput(125050)).toBe('1250,50');
    expect(centsToInput(5)).toBe('0,05');
    expect(parseMoneyToCents(centsToInput(125050))).toBe(125050);
  });
});

describe('tuitionPlanFormSchema', () => {
  const valid = {
    amount: '150,00',
    dueDay: '10',
    discountPercent: '',
    discountReason: null,
    startMonth: '2026-11-01',
  };

  it('sai com centavos inteiros, desconto 0 e sem motivo', () => {
    expect(tuitionPlanFormSchema.parse(valid)).toEqual({
      amountCents: 15000,
      dueDay: 10,
      discountPercent: 0,
      discountReason: null,
      startMonth: '2026-11-01',
    });
  });

  it('aceita "10%" e exige o motivo do desconto', () => {
    const missing = tuitionPlanFormSchema.safeParse({ ...valid, discountPercent: '10%' });
    expect(missing.success).toBe(false);
    expect(missing.error?.issues[0]).toMatchObject({
      path: ['discountReason'],
      message: 'Escolha o motivo do desconto.',
    });
    const ok = tuitionPlanFormSchema.parse({
      ...valid,
      discountPercent: '10%',
      discountReason: 'sibling',
    });
    expect(ok).toMatchObject({ discountPercent: 10, discountReason: 'sibling' });
  });

  it('desconto 0 descarta o motivo escolhido', () => {
    const data = tuitionPlanFormSchema.parse({ ...valid, discountReason: 'other' });
    expect(data.discountReason).toBeNull();
  });

  it.each([
    [{ amount: '' }, ['amount'], 'Informe o valor da mensalidade, ex.: 150,00.'],
    [
      { amount: 'cento e cinquenta' },
      ['amount'],
      'Valor não reconhecido. Use só números, ex.: 150,00.',
    ],
    [{ amount: '0,99' }, ['amount'], 'A mensalidade precisa ser de R$ 1,00 a R$ 10.000,00.'],
    [{ amount: '10.000,01' }, ['amount'], 'A mensalidade precisa ser de R$ 1,00 a R$ 10.000,00.'],
    [{ dueDay: '0' }, ['dueDay'], 'O dia do vencimento vai de 1 a 31.'],
    [{ dueDay: '32' }, ['dueDay'], 'O dia do vencimento vai de 1 a 31.'],
    [{ dueDay: '' }, ['dueDay'], 'O dia do vencimento vai de 1 a 31.'],
    [
      { discountPercent: '101' },
      ['discountPercent'],
      'O desconto vai de 0 a 100%. Deixe em branco se não tiver.',
    ],
    [{ startMonth: '2026-11-15' }, ['startMonth'], 'Escolha o mês em que a cobrança começa.'],
  ])('%j → erro em %j', (change, path, message) => {
    const result = tuitionPlanFormSchema.safeParse({ ...valid, ...change });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]).toMatchObject({ path, message });
  });

  it('dia 31 é aceito', () => {
    expect(tuitionPlanFormSchema.parse({ ...valid, dueDay: '31' }).dueDay).toBe(31);
  });
});

describe('tuitionPlanRequestSchema', () => {
  const body = {
    amountCents: 15000,
    dueDay: 10,
    discountPercent: 0,
    discountReason: null,
    startMonth: null,
  };

  it('aceita centavos inteiros e recusa float, fora da faixa e campo a mais', () => {
    expect(tuitionPlanRequestSchema.safeParse(body).success).toBe(true);
    expect(tuitionPlanRequestSchema.safeParse({ ...body, amountCents: 150.5 }).success).toBe(false);
    expect(tuitionPlanRequestSchema.safeParse({ ...body, amountCents: 99 }).success).toBe(false);
    expect(tuitionPlanRequestSchema.safeParse({ ...body, dueDay: 32 }).success).toBe(false);
    expect(tuitionPlanRequestSchema.safeParse({ ...body, studentId: 'x' }).success).toBe(false);
  });

  it('desconto e motivo andam juntos', () => {
    expect(tuitionPlanRequestSchema.safeParse({ ...body, discountPercent: 10 }).success).toBe(
      false,
    );
    expect(tuitionPlanRequestSchema.safeParse({ ...body, discountReason: 'sibling' }).success).toBe(
      false,
    );
    expect(
      tuitionPlanRequestSchema.safeParse({
        ...body,
        discountPercent: 10,
        discountReason: 'sibling',
      }).success,
    ).toBe(true);
  });
});

describe('tuitionErrorMessage', () => {
  it('traduz pelos hints e códigos, sem jargão', () => {
    expect(tuitionErrorMessage({ hint: 'student_inactive' })).toBe(
      'Este aluno está inativo. Reative o aluno para definir a mensalidade.',
    );
    expect(tuitionErrorMessage({ hint: 'class_group_empty' })).toBe(
      'Esta turma ainda não tem alunos ativos.',
    );
    expect(tuitionErrorMessage({ code: '42501' })).toBe(
      'Só o dono ou um administrador pode mexer nas mensalidades.',
    );
    expect(tuitionErrorMessage({}, 0)).toMatch(/internet/);
    expect(tuitionErrorMessage({}, 401)).toBe('Sua sessão expirou. Entre de novo.');
  });
});
