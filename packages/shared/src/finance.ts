import { addDays, monthName } from './attendance';
import { firstName } from './attendanceStreak';
import { NETWORK_ERROR_MESSAGE, UNKNOWN_ERROR_MESSAGE } from './authErrors';
import { formatBRL } from './money';
import type { DbErrorLike } from './schoolErrors';
import { isOverdue } from './tuition';

// Regras de cobrança que não dependem do provedor. A mensagem é reaproveitada pela tarefa 14.

/**
 * O vencimento mais recente que já passou, para o dia de vencimento `dueDay`: o deste mês se
 * hoje já passou dele; se não (hoje é o dia ou antes), o do mês anterior.
 * Ex.: dia 10, hoje 15/11 → 10/11; hoje 9/11 ou 10/11 → 10/10.
 */
export function latestPastDueDate(today: string, dueDay: number): string {
  const day = Number(today.slice(8, 10));
  const monthStart = `${today.slice(0, 8)}01`;
  const thisMonth = `${today.slice(0, 8)}${String(dueDay).padStart(2, '0')}`;
  if (day > dueDay) return thisMonth;
  const previous = addDays(monthStart, -1);
  return `${previous.slice(0, 8)}${String(dueDay).padStart(2, '0')}`;
}

/**
 * Mensagem de cobrança pelo WhatsApp (texto aprovado pelo Lucas). Sem "do(a)": o gênero do aluno
 * não é conhecido, então "de {nome}".
 */
export function overdueMessage(input: {
  guardianName: string;
  schoolName: string;
  studentName: string;
  /** Vencimento, "YYYY-MM-DD". */
  dueDate: string;
  amountCents: number;
}): string {
  return (
    `Oi, ${firstName(input.guardianName)}! Aqui é da ${input.schoolName.trim()}. ` +
    `A mensalidade de ${monthName(input.dueDate)} de ${firstName(input.studentName)} ` +
    `venceu no dia ${Number(input.dueDate.slice(8, 10))}, no valor de ${formatBRL(input.amountCents)}. ` +
    'Se já pagou, pode desconsiderar. Qualquer dúvida, é só falar.'
  );
}

// ---------------------------------------------------------------------------
// Painel e lista do Financeiro (tarefa 10)
// ---------------------------------------------------------------------------

export type InvoiceStatus = 'pending' | 'overdue' | 'paid' | 'paid_manual' | 'cancelled';
export type InvoiceMethod = 'pix_automatic' | 'pix' | 'manual';

/** Palavra de cada situação (a mesma do StatusChip do app). */
export const INVOICE_STATUS_LABELS: Record<InvoiceStatus, string> = {
  paid: 'Pago',
  paid_manual: 'Pago por fora',
  pending: 'Pendente',
  overdue: 'Atrasado',
  cancelled: 'Cancelada',
};

/** Uma cobrança como o Financeiro mostra (de `finance_invoices`). Valores em centavos. */
export interface FinanceInvoice {
  id: string;
  studentId: string;
  studentName: string | null;
  studentActive: boolean | null;
  guardianName: string | null;
  /** E.164. */
  guardianPhone: string | null;
  /** Turmas com matrícula aberta hoje. */
  classGroupIds: string[];
  /** "YYYY-MM-01". */
  referenceMonth: string;
  /** "YYYY-MM-DD". */
  dueDate: string;
  amountCents: number;
  status: InvoiceStatus;
  method: InvoiceMethod | null;
  paidAt: string | null;
  paidAmountCents: number | null;
  cancelledAt: string | null;
}

/**
 * Situação para mostrar: pendente com vencimento antes de hoje (no fuso da escola) já é
 * atrasada, mesmo antes de o mark-overdue rodar. O banco não muda por isso.
 */
export function effectiveStatus(
  invoice: Pick<FinanceInvoice, 'status' | 'dueDate'>,
  today: string,
): InvoiceStatus {
  return invoice.status === 'pending' && isOverdue(invoice.dueDate, today)
    ? 'overdue'
    : invoice.status;
}

const DAY_MS = 86_400_000;

/** Dias de atraso (0 se vence hoje ou depois). Datas "YYYY-MM-DD", contadas em UTC. */
export function daysOverdue(dueDate: string, today: string): number {
  const days = Math.round(
    (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${dueDate}T00:00:00Z`)) / DAY_MS,
  );
  return days > 0 ? days : 0;
}

/** "1 dia de atraso", "12 dias de atraso". */
export function daysOverdueLabel(days: number): string {
  return days === 1 ? '1 dia de atraso' : `${days} dias de atraso`;
}

export interface FinanceTotals {
  cents: number;
  count: number;
}

export interface MonthSummary {
  month: string;
  /** Todas as do mês menos as canceladas. Sempre = recebido + pendente + atrasado. */
  expected: FinanceTotals;
  /** Pagas pelo app ou por fora. */
  received: FinanceTotals;
  pending: FinanceTotals;
  overdue: FinanceTotals;
  /** Atrasadas de outros meses (não entram nos números do mês). */
  otherMonthsOverdue: FinanceTotals;
}

function addTo(totals: FinanceTotals, cents: number): void {
  totals.cents += cents;
  totals.count += 1;
}

/**
 * Números do painel do mês `month` ("YYYY-MM-01"), pela situação efetiva. Só centavos
 * inteiros: somar inteiros não perde nada.
 */
export function summarizeMonth(
  invoices: readonly FinanceInvoice[],
  month: string,
  today: string,
): MonthSummary {
  const zero = (): FinanceTotals => ({ cents: 0, count: 0 });
  const summary: MonthSummary = {
    month,
    expected: zero(),
    received: zero(),
    pending: zero(),
    overdue: zero(),
    otherMonthsOverdue: zero(),
  };
  for (const invoice of invoices) {
    if (!Number.isSafeInteger(invoice.amountCents)) {
      throw new RangeError('summarizeMonth espera centavos inteiros');
    }
    const status = effectiveStatus(invoice, today);
    if (invoice.referenceMonth !== month) {
      if (status === 'overdue') addTo(summary.otherMonthsOverdue, invoice.amountCents);
      continue;
    }
    if (status === 'cancelled') continue;
    addTo(summary.expected, invoice.amountCents);
    if (status === 'paid' || status === 'paid_manual') {
      addTo(summary.received, invoice.amountCents);
    } else if (status === 'pending') {
      addTo(summary.pending, invoice.amountCents);
    } else {
      addTo(summary.overdue, invoice.amountCents);
    }
  }
  return summary;
}

export const FINANCE_STATUS_FILTERS = ['all', 'pending', 'overdue', 'paid', 'cancelled'] as const;
export type FinanceStatusFilter = (typeof FINANCE_STATUS_FILTERS)[number];

export const FINANCE_STATUS_FILTER_LABELS: Record<FinanceStatusFilter, string> = {
  all: 'Todas',
  pending: 'Pendentes',
  overdue: 'Atrasadas',
  paid: 'Pagas',
  cancelled: 'Canceladas',
};

/** Filtro de turma: todas, sem turma aberta, ou o id da turma. */
export const FINANCE_CLASS_ALL = 'all';
export const FINANCE_CLASS_NONE = 'none';

export interface FinanceFilter {
  month: string;
  status: FinanceStatusFilter;
  classGroupId: string;
}

function matchesStatus(status: InvoiceStatus, filter: FinanceStatusFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'paid') return status === 'paid' || status === 'paid_manual';
  return status === filter;
}

/**
 * Lista do Financeiro. "Atrasadas" mostra as de qualquer mês (dívida de outubro continua
 * valendo em novembro); os outros filtros, só as do mês. Ordem: atrasadas primeiro, mais dias
 * de atraso antes; depois por vencimento; empate pelo nome do aluno e pelo id.
 */
export function filterInvoices(
  invoices: readonly FinanceInvoice[],
  filter: FinanceFilter,
  today: string,
): FinanceInvoice[] {
  const rows = invoices.filter((invoice) => {
    const status = effectiveStatus(invoice, today);
    const inScope =
      filter.status === 'overdue' ? status === 'overdue' : invoice.referenceMonth === filter.month;
    if (!inScope || !matchesStatus(status, filter.status)) return false;
    if (filter.classGroupId === FINANCE_CLASS_ALL) return true;
    if (filter.classGroupId === FINANCE_CLASS_NONE) return invoice.classGroupIds.length === 0;
    return invoice.classGroupIds.includes(filter.classGroupId);
  });
  const lateness = (invoice: FinanceInvoice) =>
    effectiveStatus(invoice, today) === 'overdue' ? daysOverdue(invoice.dueDate, today) : -1;
  return rows.sort((a, b) => {
    const late = lateness(b) - lateness(a);
    if (late !== 0) return late;
    if (a.dueDate !== b.dueDate) return a.dueDate < b.dueDate ? -1 : 1;
    const byName = (a.studentName ?? '').localeCompare(b.studentName ?? '', 'pt-BR');
    if (byName !== 0) return byName;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

/** Dá para dar baixa ou cancelar (pendente ou atrasada). */
export function isOpenInvoice(status: InvoiceStatus): boolean {
  return status === 'pending' || status === 'overdue';
}

/** A baixa manual aceita de 60 dias atrás até hoje (igual a mark_invoice_paid_manual). */
export const PAID_ON_MAX_DAYS_BACK = 60;

export const FINANCE_MESSAGES = {
  paidOnMissing: 'Digite a data do pagamento.',
  paidOnFuture: 'A data do pagamento não pode ser depois de hoje.',
  paidOnTooOld: `A data do pagamento pode ser de até ${PAID_ON_MAX_DAYS_BACK} dias atrás.`,
} as const;

export function paidOnRange(today: string): { min: string; max: string } {
  return { min: addDays(today, -PAID_ON_MAX_DAYS_BACK), max: today };
}

/** Mensagem do campo "Data do pagamento", ou `null` se a data vale. */
export function paidOnError(date: string | null, today: string): string | null {
  if (date === null) return FINANCE_MESSAGES.paidOnMissing;
  const { min, max } = paidOnRange(today);
  if (date > max) return FINANCE_MESSAGES.paidOnFuture;
  if (date < min) return FINANCE_MESSAGES.paidOnTooOld;
  return null;
}

const FINANCE_HINT_MESSAGES: Record<string, string> = {
  invoice_not_found: 'Não encontramos essa cobrança. Volte para o Financeiro e tente de novo.',
  invoice_closed:
    'Esta cobrança já foi paga ou cancelada e não muda mais. Recarregue a tela para ver como ela está agora.',
  invoice_not_manual: 'Só dá para desfazer um pagamento marcado como pago por fora.',
  invoice_paid_on_future: FINANCE_MESSAGES.paidOnFuture,
  invoice_paid_on_too_old: FINANCE_MESSAGES.paidOnTooOld,
  finance_month_invalid: 'Escolha um mês para ver o financeiro.',
  student_not_found: 'Não encontramos esse aluno. Volte para a lista e tente de novo.',
};

/** Erro do banco no Financeiro, só por `code` e `hint` (nunca a mensagem do banco). */
export function financeErrorMessage(error: DbErrorLike, status?: number): string {
  if (status === 0) return NETWORK_ERROR_MESSAGE;
  if (status === 401) return 'Sua sessão expirou. Entre de novo.';
  const byHint = error.hint ? FINANCE_HINT_MESSAGES[error.hint] : undefined;
  if (byHint) return byHint;
  if (error.code === '42501') return 'Só o dono ou um administrador pode mexer no financeiro.';
  return UNKNOWN_ERROR_MESSAGE;
}
