import {
  financeErrorMessage,
  type NotificationChannel,
  type NotificationKind,
  type FinanceInvoice,
  type InvoiceMethod,
  type InvoiceStatus,
  type SchoolExportData,
} from '@futfuture/shared';
import type { Result } from '../classGroups/api';
import { supabase } from '../lib/supabase';

// Financeiro (tarefa 10). Tudo com o token do usuário, por funções do banco: as leituras são
// security invoker (o RLS vale; só dono e admin) e devolvem um jsonb só; baixa, desfazer e
// cancelamento são security definer, que conferem papel e escola (o usuário não tem escrita
// direta em invoices). O erro vira frase só por `code` e `hint`.

interface InvoiceRow {
  id: string;
  student_id: string;
  student_name: string | null;
  student_active: boolean | null;
  guardian_name: string | null;
  guardian_phone: string | null;
  class_group_ids: string[];
  reference_month: string;
  due_date: string;
  amount_cents: number;
  status: InvoiceStatus;
  method: InvoiceMethod | null;
  paid_at: string | null;
  paid_amount_cents: number | null;
  cancelled_at: string | null;
}

export function toFinanceInvoice(row: InvoiceRow): FinanceInvoice {
  return {
    id: row.id,
    studentId: row.student_id,
    studentName: row.student_name,
    studentActive: row.student_active,
    guardianName: row.guardian_name,
    guardianPhone: row.guardian_phone,
    classGroupIds: row.class_group_ids,
    referenceMonth: row.reference_month,
    dueDate: row.due_date,
    amountCents: row.amount_cents,
    status: row.status,
    method: row.method,
    paidAt: row.paid_at,
    paidAmountCents: row.paid_amount_cents,
    cancelledAt: row.cancelled_at,
  };
}

interface RpcResponse {
  data: unknown;
  error: { code?: string; hint?: string } | null;
  status: number;
}

function failure(response: RpcResponse): { data: null; error: string } {
  return { data: null, error: financeErrorMessage(response.error ?? {}, response.status) };
}

export interface FinanceMonth {
  /** Hoje no fuso da escola, pelo banco. */
  today: string;
  month: string;
  /** As do mês e as em aberto vencidas de qualquer mês. */
  invoices: FinanceInvoice[];
}

export async function getFinanceInvoices(
  schoolId: string,
  month: string,
): Promise<Result<FinanceMonth>> {
  const response = await supabase.rpc('finance_invoices', {
    p_school_id: schoolId,
    p_month: month,
  });
  if (response.error || response.data === null) return failure(response);
  const data = response.data as { today: string; month: string; invoices: InvoiceRow[] };
  return {
    data: { today: data.today, month: data.month, invoices: data.invoices.map(toFinanceInvoice) },
    error: null,
  };
}

/** A cobrança como a função devolve (a linha de invoices). */
export interface InvoiceRecord {
  id: string;
  status: InvoiceStatus;
  paid_at: string | null;
}

async function invoiceAction(fn: string, args: Record<string, unknown>) {
  const response = await supabase.rpc(fn, args);
  if (response.error || response.data === null) return failure(response);
  return { data: response.data as InvoiceRecord, error: null } as const;
}

/** "Marcar como pago por fora". `paidOn`: "YYYY-MM-DD" (de 60 dias atrás até hoje). */
export function markPaidManual(invoiceId: string, paidOn: string): Promise<Result<InvoiceRecord>> {
  return invoiceAction('mark_invoice_paid_manual', { p_invoice_id: invoiceId, p_paid_on: paidOn });
}

/** "Desfazer pagamento por fora": volta para pendente ou atrasada pelo vencimento. */
export function undoManualPayment(invoiceId: string): Promise<Result<InvoiceRecord>> {
  return invoiceAction('undo_manual_payment', { p_invoice_id: invoiceId });
}

export function cancelInvoice(invoiceId: string): Promise<Result<InvoiceRecord>> {
  return invoiceAction('cancel_invoice', { p_invoice_id: invoiceId });
}

/**
 * Os dados da escola para a planilha (`school_export`, só dono e admin). A função lê só as
 * colunas aprovadas: sem CPF, observações nem quem deu baixa.
 */
export async function getSchoolExport(schoolId: string): Promise<Result<SchoolExportData>> {
  const response = await supabase.rpc('school_export', { p_school_id: schoolId });
  if (response.error || response.data === null) return failure(response);
  return { data: response.data as SchoolExportData, error: null };
}

export const INVOICE_NOT_FOUND_MESSAGE =
  'Não encontramos essa cobrança. Volte para o Financeiro e tente de novo.';

export interface InvoiceDetail {
  today: string;
  invoice: FinanceInvoice;
}

/**
 * Uma cobrança com nome, responsável e turmas: o mês dela (leitura direta, RLS) e a mesma
 * `finance_invoices` da lista, para o detalhe mostrar o mesmo que a linha.
 */
export async function getInvoice(
  schoolId: string,
  invoiceId: string,
): Promise<Result<InvoiceDetail>> {
  const head = await supabase
    .from('invoices')
    .select('id, reference_month')
    .eq('id', invoiceId)
    .maybeSingle();
  if (head.error) return failure(head);
  const row = head.data as { id: string; reference_month: string } | null;
  if (!row) return { data: null, error: INVOICE_NOT_FOUND_MESSAGE };
  const month = await getFinanceInvoices(schoolId, row.reference_month);
  if (month.error !== null) return month;
  const invoice = month.data.invoices.find((candidate) => candidate.id === invoiceId);
  if (!invoice) return { data: null, error: INVOICE_NOT_FOUND_MESSAGE };
  return { data: { today: month.data.today, invoice }, error: null };
}

/**
 * Responsável cuja última mensagem automática não chegou (painel "quem não recebeu", tarefa 14).
 * Valores em centavos.
 */
export interface NotificationFailure {
  guardianId: string;
  guardianName: string | null;
  /** E.164. */
  guardianPhone: string | null;
  invoiceId: string;
  studentName: string | null;
  kind: NotificationKind;
  channels: NotificationChannel[];
  /** Quando a mensagem foi tentada (ISO). */
  at: string;
  /** "YYYY-MM-DD". */
  dueDate: string;
  /** No aviso de pago, o valor pago. */
  amountCents: number;
  invoiceStatus: InvoiceStatus;
  /**
   * `failed`: algum canal falhou (ou ficou na fila); `without_consent`: o WhatsApp não saiu
   * porque o responsável ainda não autorizou (tarefa 17), sem falha.
   */
  reason: 'failed' | 'without_consent';
}

interface NotificationFailureRow {
  guardian_id: string;
  guardian_name: string | null;
  guardian_phone: string | null;
  invoice_id: string;
  student_name: string | null;
  kind: NotificationKind;
  channels: NotificationChannel[];
  at: string;
  due_date: string;
  amount_cents: number;
  invoice_status: InvoiceStatus;
  reason?: 'failed' | 'without_consent';
}

/** `notification_failures` (security invoker, só dono e admin), com o token do usuário. */
export async function getNotificationFailures(
  schoolId: string,
): Promise<Result<NotificationFailure[]>> {
  const response = await supabase.rpc('notification_failures', { p_school_id: schoolId });
  if (response.error || response.data === null) return failure(response);
  const rows = (response.data as { items: NotificationFailureRow[] }).items;
  return {
    data: rows.map((row) => ({
      guardianId: row.guardian_id,
      guardianName: row.guardian_name,
      guardianPhone: row.guardian_phone,
      invoiceId: row.invoice_id,
      studentName: row.student_name,
      kind: row.kind,
      channels: row.channels,
      at: row.at,
      dueDate: row.due_date,
      amountCents: row.amount_cents,
      invoiceStatus: row.invoice_status,
      reason: row.reason === 'without_consent' ? 'without_consent' : 'failed',
    })),
    error: null,
  };
}
