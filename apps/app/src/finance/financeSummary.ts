import { effectiveStatus, monthStart, summarizeMonth } from '@futfuture/shared';
import { isDemoMode } from '../lib/env';
import { getFinanceInvoices } from './api';
import { demoFinanceSource } from './demoFinance';

// Resumo do financeiro para os cartões de dinheiro do início. Duas fontes: a de demonstração
// (valores fictícios, só com EXPO_PUBLIC_DEMO_MODE=true) e a real (tarefa 10). Sem resumo, o
// início mostra "Chamadas de hoje" e "Sumidos dos treinos" no lugar.

/** Cobrança vencida e não paga. */
export interface OverdueInvoice {
  studentId: string;
  studentName: string;
  /** Vencimento, "YYYY-MM-DD". */
  dueDate: string;
  amountCents: number;
}

export interface FinanceSummary {
  /** Um dia do mês do resumo ("Recebido em {mês}"), "YYYY-MM-DD". */
  month: string;
  receivedCents: number;
  expectedCents: number;
  paidCount: number;
  pendingCount: number;
  overdue: OverdueInvoice[];
  /** Valores fictícios: o cartão mostra o selo "Demonstração". */
  demo: boolean;
}

export interface FinanceContext {
  schoolId: string;
  /** Hoje no fuso da escola. */
  today: string;
  activeStudents: readonly { id: string; name: string }[];
}

/** `null`: não há financeiro para mostrar. */
export type FinanceSource = (context: FinanceContext) => Promise<FinanceSummary | null>;

/**
 * A fonte real: as cobranças do mês de hoje (`finance_invoices`), resumidas por
 * `summarizeMonth`. Atrasadas: as de qualquer mês, pela situação efetiva (pendente vencida
 * conta). Sem cobrança nenhuma (escola sem mensalidade configurada), `null`: o início mostra os
 * cartões de chamada e sumidos no lugar. Erro de leitura vira exceção (o início esconde os
 * cartões de dinheiro).
 */
export const realFinanceSource: FinanceSource = async ({ schoolId, today }) => {
  const month = monthStart(today);
  const result = await getFinanceInvoices(schoolId, month);
  if (result.error !== null) throw new Error('finance_unavailable');
  const { invoices } = result.data;
  if (invoices.length === 0) return null;
  const summary = summarizeMonth(invoices, month, today);
  return {
    month: today,
    receivedCents: summary.received.cents,
    expectedCents: summary.expected.cents,
    paidCount: summary.received.count,
    pendingCount: summary.pending.count,
    overdue: invoices
      .filter((invoice) => effectiveStatus(invoice, today) === 'overdue')
      .sort((a, b) => (a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : 0))
      .map((invoice) => ({
        studentId: invoice.studentId,
        studentName: invoice.studentName ?? '',
        dueDate: invoice.dueDate,
        amountCents: invoice.amountCents,
      })),
    demo: false,
  };
};

/** A fonte do início: a de demonstração no modo demonstração, a real no resto. */
export function financeSource(): FinanceSource {
  return isDemoMode() ? demoFinanceSource : realFinanceSource;
}
