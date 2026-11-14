import { demoFinanceSource } from '../src/finance/demoFinance';
import { financeSource, realFinanceSource } from '../src/finance/financeSummary';
import { isDemoMode } from '../src/lib/env';
import { supabaseMock } from '../test/supabaseMock';

jest.mock('../src/lib/supabase');
jest.mock('../src/lib/env', () => ({ isDemoMode: jest.fn(() => false) }));

const {
  mockReset,
  mockSession,
  mockSetInvoices,
  mockSetSchool,
  mockSetSession,
  mockSetStudents,
  mockToday,
  supabase,
} = supabaseMock;

const school = { id: 'escola-a', name: 'Escolinha Bola de Ouro', city: 'Taubaté' };

function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

beforeEach(() => {
  mockReset();
  mockSetSession(mockSession());
  mockSetSchool(school, 'owner');
  mockSetStudents([
    { id: 'ana', name: 'Ana Teste' },
    { id: 'bia', name: 'Bia Teste' },
    { id: 'caio', name: 'Caio Teste' },
    { id: 'duda', name: 'Duda Teste' },
  ]);
});

describe('financeSource', () => {
  it('modo demonstração: a fonte fictícia', () => {
    jest.mocked(isDemoMode).mockReturnValue(true);
    expect(financeSource()).toBe(demoFinanceSource);
  });

  it('sem modo demonstração: a fonte real', () => {
    jest.mocked(isDemoMode).mockReturnValue(false);
    expect(financeSource()).toBe(realFinanceSource);
  });
});

describe('realFinanceSource', () => {
  const today = mockToday();
  const month = `${today.slice(0, 8)}01`;
  const lastMonth = `${addDays(month, -1).slice(0, 8)}01`;
  const context = { schoolId: 'escola-a', today, activeStudents: [] };

  it('os cartões do início saem das cobranças do mês, sem selo de demonstração', async () => {
    mockSetInvoices([
      {
        student_id: 'ana',
        reference_month: month,
        due_date: today,
        status: 'paid_manual',
        method: 'manual',
        amount_cents: 15000,
      },
      {
        student_id: 'bia',
        reference_month: month,
        due_date: today,
        status: 'pending',
        amount_cents: 13500,
      },
      {
        student_id: 'caio',
        reference_month: month,
        due_date: today,
        status: 'cancelled',
        amount_cents: 99999,
      },
      // Atrasada de outro mês: entra na lista de atrasadas, não nos números do mês.
      {
        student_id: 'duda',
        reference_month: lastMonth,
        due_date: `${lastMonth.slice(0, 8)}10`,
        status: 'overdue',
        amount_cents: 15000,
      },
    ]);
    const summary = await realFinanceSource(context);
    expect(summary).toEqual({
      month: today,
      receivedCents: 15000,
      expectedCents: 28500,
      paidCount: 1,
      pendingCount: 1,
      overdue: [
        {
          studentId: 'duda',
          studentName: 'Duda Teste',
          dueDate: `${lastMonth.slice(0, 8)}10`,
          amountCents: 15000,
        },
      ],
      demo: false,
    });
    expect(supabase.rpc).toHaveBeenCalledWith('finance_invoices', {
      p_school_id: 'escola-a',
      p_month: month,
    });
  });

  it('sem cobrança nenhuma: nada (o início mostra chamadas e sumidos)', async () => {
    await expect(realFinanceSource(context)).resolves.toBeNull();
  });

  it('erro na leitura vira exceção (o início esconde os cartões de dinheiro)', async () => {
    supabase.rpc.mockResolvedValueOnce({
      data: null,
      error: { message: '', details: '', hint: '', code: '' },
      status: 0,
    });
    await expect(realFinanceSource(context)).rejects.toThrow('finance_unavailable');
  });
});
