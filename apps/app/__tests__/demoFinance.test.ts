import { overdueMessage } from '@futfuture/shared';
import { DEMO_TUITION_CENTS, demoFinanceSummary } from '../src/finance/demoFinance';

const students = Array.from({ length: 50 }, (_, index) => ({
  id: `aluno-${String(index).padStart(2, '0')}`,
  name: `Aluno Teste ${index}`,
}));

describe('financeiro de demonstração', () => {
  it('R$ 150,00 vezes os ativos, 80% pagos, 3 a 5 atrasados e o resto pendente', () => {
    const summary = demoFinanceSummary({
      schoolId: 'escola-a',
      today: '2026-11-15',
      activeStudents: students,
    });
    expect(summary.demo).toBe(true);
    expect(summary.expectedCents).toBe(50 * DEMO_TUITION_CENTS);
    expect(summary.paidCount).toBe(40);
    expect(summary.receivedCents).toBe(40 * DEMO_TUITION_CENTS);
    expect(summary.overdue.length).toBeGreaterThanOrEqual(3);
    expect(summary.overdue.length).toBeLessThanOrEqual(5);
    expect(summary.paidCount + summary.pendingCount + summary.overdue.length).toBe(50);
    expect(Number.isInteger(summary.receivedCents)).toBe(true);
  });

  it('os atrasados são alunos ativos da escola e não mudam de uma carga para outra', () => {
    const context = { schoolId: 'escola-a', today: '2026-11-15', activeStudents: students };
    const first = demoFinanceSummary(context);
    const reversed = demoFinanceSummary({ ...context, activeStudents: [...students].reverse() });
    expect(reversed.overdue).toEqual(first.overdue);
    const ids = new Set(students.map((student) => student.id));
    for (const item of first.overdue) expect(ids.has(item.studentId)).toBe(true);
  });

  it('com poucos alunos, menos atrasados (nunca mais que os que não pagaram)', () => {
    const summary = demoFinanceSummary({
      schoolId: 'escola-a',
      today: '2026-11-15',
      activeStudents: students.slice(0, 4),
    });
    expect(summary.paidCount).toBe(3);
    expect(summary.overdue).toHaveLength(1);
    expect(summary.pendingCount).toBe(0);
  });

  it('hoje 15/11: atrasados venceram em 10/11 e a mensagem fala de novembro', () => {
    const summary = demoFinanceSummary({
      schoolId: 'escola-a',
      today: '2026-11-15',
      activeStudents: students,
    });
    expect(summary.month).toBe('2026-11-15');
    for (const item of summary.overdue) expect(item.dueDate).toBe('2026-11-10');
    const text = overdueMessage({
      guardianName: 'Carla Lima',
      schoolName: 'Escolinha Bola de Ouro',
      studentName: 'Pedro Lima',
      dueDate: summary.overdue[0]!.dueDate,
      amountCents: summary.overdue[0]!.amountCents,
    });
    expect(text).toContain(
      'A mensalidade de novembro de Pedro venceu no dia 10, no valor de R$ 150,00.',
    );
  });

  it('hoje 9/11: atrasados venceram em 10/10 (outubro); o recebido continua sendo novembro', () => {
    const summary = demoFinanceSummary({
      schoolId: 'escola-a',
      today: '2026-11-09',
      activeStudents: students,
    });
    expect(summary.month).toBe('2026-11-09');
    for (const item of summary.overdue) expect(item.dueDate).toBe('2026-10-10');
    const text = overdueMessage({
      guardianName: 'Carla Lima',
      schoolName: 'Escolinha Bola de Ouro',
      studentName: 'Pedro Lima',
      dueDate: summary.overdue[0]!.dueDate,
      amountCents: summary.overdue[0]!.amountCents,
    });
    expect(text).toContain('A mensalidade de outubro de Pedro venceu no dia 10');
  });

  it('escola sem alunos: tudo zero', () => {
    const summary = demoFinanceSummary({
      schoolId: 'escola-a',
      today: '2026-11-09',
      activeStudents: [],
    });
    expect(summary).toMatchObject({
      expectedCents: 0,
      receivedCents: 0,
      paidCount: 0,
      pendingCount: 0,
      overdue: [],
    });
  });
});
