import { describe, expect, it } from 'vitest';
import {
  FINANCE_CLASS_ALL,
  FINANCE_CLASS_NONE,
  NETWORK_ERROR_MESSAGE,
  daysOverdue,
  daysOverdueLabel,
  effectiveStatus,
  filterInvoices,
  financeErrorMessage,
  isOpenInvoice,
  paidOnError,
  paidOnRange,
  summarizeMonth,
  type FinanceInvoice,
  type InvoiceStatus,
} from '../src';

const MONTH = '2026-11-01';
const TODAY = '2026-11-13';
let seq = 0;

function invoice(overrides: Partial<FinanceInvoice> = {}): FinanceInvoice {
  seq += 1;
  return {
    id: `inv-${String(seq).padStart(3, '0')}`,
    studentId: `stu-${seq}`,
    studentName: `Aluno ${seq}`,
    studentActive: true,
    guardianName: 'Responsável',
    guardianPhone: '+5512991234567',
    classGroupIds: ['g1'],
    referenceMonth: MONTH,
    dueDate: '2026-11-20',
    amountCents: 15000,
    status: 'pending',
    method: null,
    paidAt: null,
    paidAmountCents: null,
    cancelledAt: null,
    ...overrides,
  };
}

describe('effectiveStatus e daysOverdue', () => {
  it('pendente vencida ontem já é atrasada; vencendo hoje ainda não', () => {
    expect(effectiveStatus({ status: 'pending', dueDate: '2026-11-12' }, TODAY)).toBe('overdue');
    expect(effectiveStatus({ status: 'pending', dueDate: TODAY }, TODAY)).toBe('pending');
    expect(daysOverdue('2026-11-12', TODAY)).toBe(1);
    expect(daysOverdue(TODAY, TODAY)).toBe(0);
    expect(daysOverdue('2026-11-20', TODAY)).toBe(0);
  });

  it('as outras situações não mudam com a data', () => {
    for (const status of ['paid', 'paid_manual', 'cancelled', 'overdue'] as InvoiceStatus[]) {
      expect(effectiveStatus({ status, dueDate: '2026-01-01' }, TODAY)).toBe(status);
    }
  });

  it('conta dias atravessando mês, ano e fevereiro', () => {
    expect(daysOverdue('2026-10-31', '2026-11-01')).toBe(1);
    expect(daysOverdue('2025-12-31', '2026-01-02')).toBe(2);
    expect(daysOverdue('2028-02-28', '2028-03-01')).toBe(2);
    expect(daysOverdue('2026-02-28', '2026-03-01')).toBe(1);
    expect(daysOverdueLabel(1)).toBe('1 dia de atraso');
    expect(daysOverdueLabel(12)).toBe('12 dias de atraso');
  });
});

describe('summarizeMonth', () => {
  const sumOf = (rows: FinanceInvoice[]) => rows.reduce((t, r) => t + r.amountCents, 0);

  it('os números do painel batem com a soma das cobranças', () => {
    const rows = [
      invoice({ status: 'paid', amountCents: 15000, paidAt: 'x', paidAmountCents: 15000 }),
      invoice({ status: 'paid_manual', amountCents: 13500, method: 'manual' }),
      invoice({ status: 'pending', amountCents: 15000, dueDate: '2026-11-20' }),
      // Pendente vencida: conta como atrasada.
      invoice({ status: 'pending', amountCents: 9999, dueDate: '2026-11-10' }),
      invoice({ status: 'overdue', amountCents: 12001, dueDate: '2026-11-05' }),
      invoice({ status: 'cancelled', amountCents: 50000 }),
      // Outro mês: fora dos números do mês.
      invoice({
        referenceMonth: '2026-10-01',
        dueDate: '2026-10-10',
        status: 'overdue',
        amountCents: 7000,
      }),
      invoice({
        referenceMonth: '2026-10-01',
        dueDate: '2026-10-10',
        status: 'pending',
        amountCents: 3000,
      }),
      invoice({
        referenceMonth: '2026-10-01',
        dueDate: '2026-10-10',
        status: 'paid_manual',
        amountCents: 1,
      }),
    ];
    const summary = summarizeMonth(rows, MONTH, TODAY);
    expect(summary).toEqual({
      month: MONTH,
      expected: { cents: 15000 + 13500 + 15000 + 9999 + 12001, count: 5 },
      received: { cents: 28500, count: 2 },
      pending: { cents: 15000, count: 1 },
      overdue: { cents: 22000, count: 2 },
      otherMonthsOverdue: { cents: 10000, count: 2 },
    });
    // Esperado = recebido + pendente + atrasado, em centavos e em quantidade.
    expect(summary.expected.cents).toBe(
      summary.received.cents + summary.pending.cents + summary.overdue.cents,
    );
    expect(summary.expected.count).toBe(
      summary.received.count + summary.pending.count + summary.overdue.count,
    );
    // Esperado = soma das cobranças do mês que não são canceladas.
    const ofMonth = rows.filter((r) => r.referenceMonth === MONTH && r.status !== 'cancelled');
    expect(summary.expected.cents).toBe(sumOf(ofMonth));
  });

  it('mil cobranças de valores variados somam certo em centavos', () => {
    const rows = Array.from({ length: 1000 }, (_, i) =>
      invoice({
        amountCents: 101 + ((i * 7919) % 99_901),
        status: (['pending', 'paid', 'paid_manual', 'overdue', 'cancelled'] as const)[i % 5],
        dueDate: i % 3 === 0 ? '2026-11-02' : '2026-11-25',
      }),
    );
    const summary = summarizeMonth(rows, MONTH, TODAY);
    const notCancelled = rows.filter((r) => r.status !== 'cancelled');
    expect(summary.expected.cents).toBe(sumOf(notCancelled));
    expect(summary.expected.count).toBe(800);
    expect(summary.received.cents + summary.pending.cents + summary.overdue.cents).toBe(
      summary.expected.cents,
    );
    expect(Number.isInteger(summary.expected.cents)).toBe(true);
  });

  it('mês sem cobrança: tudo zero', () => {
    const summary = summarizeMonth([], MONTH, TODAY);
    expect(summary.expected).toEqual({ cents: 0, count: 0 });
    expect(summary.otherMonthsOverdue).toEqual({ cents: 0, count: 0 });
  });

  it('recusa valor que não é centavo inteiro', () => {
    expect(() => summarizeMonth([invoice({ amountCents: 150.5 })], MONTH, TODAY)).toThrow(
      RangeError,
    );
  });
});

describe('filterInvoices', () => {
  const october = invoice({
    studentName: 'Bruno',
    referenceMonth: '2026-10-01',
    dueDate: '2026-10-10',
    status: 'overdue',
  });
  const lateNov = invoice({ studentName: 'Ana', dueDate: '2026-11-10', status: 'pending' });
  const pendingB = invoice({ studentName: 'Carla', dueDate: '2026-11-20', classGroupIds: ['g2'] });
  const pendingA = invoice({ studentName: 'Álvaro', dueDate: '2026-11-20', classGroupIds: [] });
  const paid = invoice({ studentName: 'Dora', status: 'paid_manual', method: 'manual' });
  const cancelled = invoice({ studentName: 'Edu', status: 'cancelled' });
  const all = [pendingB, cancelled, october, paid, pendingA, lateNov];
  const ids = (rows: FinanceInvoice[]) => rows.map((r) => r.studentName);
  const base = { month: MONTH, classGroupId: FINANCE_CLASS_ALL };

  it('todas: só as do mês; atrasadas primeiro, depois vencimento e nome', () => {
    expect(ids(filterInvoices(all, { ...base, status: 'all' }, TODAY))).toEqual([
      'Ana',
      'Álvaro',
      'Carla',
      'Dora',
      'Edu',
    ]);
  });

  it('atrasadas: de qualquer mês, mais dias de atraso primeiro', () => {
    expect(ids(filterInvoices(all, { ...base, status: 'overdue' }, TODAY))).toEqual([
      'Bruno',
      'Ana',
    ]);
  });

  it('pendentes não trazem a pendente vencida; pagas juntam app e por fora', () => {
    expect(ids(filterInvoices(all, { ...base, status: 'pending' }, TODAY))).toEqual([
      'Álvaro',
      'Carla',
    ]);
    expect(ids(filterInvoices(all, { ...base, status: 'paid' }, TODAY))).toEqual(['Dora']);
    expect(ids(filterInvoices(all, { ...base, status: 'cancelled' }, TODAY))).toEqual(['Edu']);
  });

  it('turma: pelo id, ou "sem turma" para quem não tem matrícula aberta', () => {
    expect(ids(filterInvoices(all, { ...base, status: 'all', classGroupId: 'g2' }, TODAY))).toEqual(
      ['Carla'],
    );
    expect(
      ids(filterInvoices(all, { ...base, status: 'all', classGroupId: FINANCE_CLASS_NONE }, TODAY)),
    ).toEqual(['Álvaro']);
  });

  it('não muda a lista recebida', () => {
    const copy = [...all];
    filterInvoices(all, { ...base, status: 'all' }, TODAY);
    expect(all).toEqual(copy);
  });
});

describe('baixa manual: data do pagamento', () => {
  it('de 60 dias atrás até hoje', () => {
    expect(paidOnRange(TODAY)).toEqual({ min: '2026-09-14', max: TODAY });
    expect(paidOnError(TODAY, TODAY)).toBeNull();
    expect(paidOnError('2026-09-14', TODAY)).toBeNull();
    expect(paidOnError('2026-09-13', TODAY)).toBe(
      'A data do pagamento pode ser de até 60 dias atrás.',
    );
    expect(paidOnError('2026-11-14', TODAY)).toBe(
      'A data do pagamento não pode ser depois de hoje.',
    );
    expect(paidOnError(null, TODAY)).toBe('Digite a data do pagamento.');
  });

  it('só pendente e atrasada estão em aberto', () => {
    expect(isOpenInvoice('pending')).toBe(true);
    expect(isOpenInvoice('overdue')).toBe(true);
    expect(isOpenInvoice('paid')).toBe(false);
    expect(isOpenInvoice('paid_manual')).toBe(false);
    expect(isOpenInvoice('cancelled')).toBe(false);
  });
});

describe('financeErrorMessage', () => {
  it('traduz pelo hint e pelo código, nunca pela mensagem do banco', () => {
    expect(financeErrorMessage({ hint: 'invoice_closed', message: 'segredo' } as never)).toMatch(
      /já foi paga ou cancelada/,
    );
    expect(financeErrorMessage({ hint: 'invoice_not_manual' })).toBe(
      'Só dá para desfazer um pagamento marcado como pago por fora.',
    );
    expect(financeErrorMessage({ hint: 'invoice_paid_on_too_old' })).toMatch(/60 dias/);
    expect(financeErrorMessage({ code: '42501' })).toBe(
      'Só o dono ou um administrador pode mexer no financeiro.',
    );
    expect(financeErrorMessage({}, 0)).toBe(NETWORK_ERROR_MESSAGE);
    expect(financeErrorMessage({ code: 'XX000', hint: 'desconhecido' })).not.toContain('segredo');
  });
});
