import { latestPastDueDate } from '@futfuture/shared';
import type { FinanceContext, FinanceSummary } from './financeSummary';

// Financeiro FICTÍCIO do modo demonstração (EXPO_PUBLIC_DEMO_MODE=true, só em desenvolvimento).
// Todos os valores de demonstração ficam neste arquivo; nada vai para o banco. Os nomes são os
// dos alunos ativos da escola de dev (todos fictícios).

/** Mensalidade de exemplo: R$ 150,00. */
export const DEMO_TUITION_CENTS = 15000;
/** Dia de vencimento de exemplo. */
export const DEMO_DUE_DAY = 10;
/** Parte dos alunos que já pagou o mês. */
export const DEMO_PAID_SHARE = 0.8;
/** Atrasados: de 3 a 5 (menos, se a escola tiver poucos alunos). */
export const DEMO_OVERDUE_MIN = 3;
export const DEMO_OVERDUE_MAX = 5;

/** Embaralha de um jeito fixo (pelo id): os números não mudam a cada vez que o início abre. */
function stableOrder<T extends { id: string }>(items: readonly T[]): T[] {
  const hash = (text: string) => {
    let value = 0;
    for (const char of text) value = (value * 31 + char.charCodeAt(0)) >>> 0;
    return value;
  };
  return [...items].sort((a, b) => hash(a.id) - hash(b.id) || (a.id < b.id ? -1 : 1));
}

export function demoFinanceSummary(context: FinanceContext): FinanceSummary {
  const students = stableOrder(context.activeStudents);
  const total = students.length;
  const paid = Math.floor(total * DEMO_PAID_SHARE);
  const unpaid = total - paid;
  const overdueCount = Math.min(
    unpaid,
    DEMO_OVERDUE_MIN + (total % (DEMO_OVERDUE_MAX - DEMO_OVERDUE_MIN + 1)),
  );
  // Atrasados: venceu o vencimento mais recente que já passou (dia 10 deste mês ou do anterior).
  const dueDate = latestPastDueDate(context.today, DEMO_DUE_DAY);
  return {
    month: context.today,
    receivedCents: paid * DEMO_TUITION_CENTS,
    expectedCents: total * DEMO_TUITION_CENTS,
    paidCount: paid,
    pendingCount: unpaid - overdueCount,
    overdue: students.slice(paid, paid + overdueCount).map((student) => ({
      studentId: student.id,
      studentName: student.name,
      dueDate,
      amountCents: DEMO_TUITION_CENTS,
    })),
    demo: true,
  };
}

export async function demoFinanceSource(context: FinanceContext): Promise<FinanceSummary> {
  return demoFinanceSummary(context);
}
