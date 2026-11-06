import { isDemoMode } from '../lib/env';
import { demoFinanceSource } from './demoFinance';

// Resumo do financeiro para os cartões de dinheiro do início. Duas fontes: a de demonstração
// (valores fictícios, só com EXPO_PUBLIC_DEMO_MODE=true) e a real, que a tarefa 10 liga. Sem
// nenhuma das duas, o início mostra "Chamadas de hoje" e "Sumidos dos treinos" no lugar.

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

/** A fonte real: o painel financeiro é da tarefa 10. Até lá, nada. */
export const realFinanceSource: FinanceSource = async () => null;

/** A fonte do início: a de demonstração no modo demonstração, a real no resto. */
export function financeSource(): FinanceSource {
  return isDemoMode() ? demoFinanceSource : realFinanceSource;
}
