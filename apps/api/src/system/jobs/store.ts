import type { SupabaseClient } from '@supabase/supabase-js';
import type { BillingStudent, NewInvoice, TuitionPlanVersion } from '@futfuture/shared';

/** Escola que o job percorre. */
export interface JobSchool {
  id: string;
  timezone: string;
}

/** Dados de uma escola para gerar as cobranças de um mês. */
export interface MonthData {
  students: BillingStudent[];
  plans: TuitionPlanVersion[];
  /** Alunos que já têm a cobrança do mês. */
  invoicedStudentIds: string[];
}

/** Erro do banco reduzido ao que pode ir para o log: só códigos fixos. */
export class StoreError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = 'StoreError';
  }
}

/**
 * Acesso a dados dos jobs. Toda operação recebe a escola e filtra `school_id`: a service role
 * ignora o RLS, então o filtro explícito é o que separa uma escola da outra.
 */
export interface JobStore {
  /** Escolas a percorrer: as de `schoolIds` ou, sem filtro, todas. */
  listSchools(schoolIds: readonly string[] | null): Promise<JobSchool[]>;
  loadMonth(schoolId: string, month: string): Promise<MonthData>;
  /**
   * Insere as cobranças, ignorando a que já existe (aluno e mês). Devolve quantas entraram.
   * Lança `StoreError` se o lote inteiro for recusado (ex.: um gatilho recusou uma linha).
   */
  insertInvoices(schoolId: string, invoices: readonly NewInvoice[]): Promise<number>;
  /** `pending` com vencimento antes de `today` vira `overdue`. Devolve quantas mudaram. */
  markOverdue(schoolId: string, today: string): Promise<number>;
}

const PAGE = 1000;

interface DbError {
  code?: string;
  hint?: string;
}

/** Só `hint` (códigos fixos das nossas funções) ou SQLSTATE; `message` e `details` não. */
function storeError(error: DbError): StoreError {
  const hint = error.hint && /^[a-z_]{1,40}$/.test(error.hint) ? error.hint : null;
  return new StoreError(hint ?? error.code ?? 'unknown');
}

/** Lê todas as páginas (o PostgREST corta em max_rows = 1000). */
async function selectAll<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: DbError | null }>,
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw storeError(error);
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) return rows;
  }
}

interface StudentRow {
  id: string;
  active: boolean;
  guardian_id: string | null;
}

interface PlanRow {
  id: string;
  student_id: string;
  start_month: string;
  amount_cents: number;
  due_day: number;
  discount_percent: number;
  discount_reason: TuitionPlanVersion['discountReason'];
}

/** O `JobStore` de verdade, com o cliente da service role (`createAdminClient`). */
export function supabaseJobStore(admin: SupabaseClient): JobStore {
  return {
    async listSchools(schoolIds) {
      return selectAll<JobSchool>((from, to) => {
        let query = admin.from('schools').select('id, timezone').order('id').range(from, to);
        if (schoolIds) query = query.in('id', [...schoolIds]);
        return query;
      });
    },

    async loadMonth(schoolId, month) {
      const [students, plans, invoiced] = await Promise.all([
        selectAll<StudentRow>((from, to) =>
          admin
            .from('students')
            .select('id, active, guardian_id')
            .eq('school_id', schoolId)
            .order('id')
            .range(from, to),
        ),
        selectAll<PlanRow>((from, to) =>
          admin
            .from('tuition_plans')
            .select(
              'id, student_id, start_month, amount_cents, due_day, discount_percent, discount_reason',
            )
            .eq('school_id', schoolId)
            .lte('start_month', month)
            .order('id')
            .range(from, to),
        ),
        selectAll<{ student_id: string }>((from, to) =>
          admin
            .from('invoices')
            .select('student_id')
            .eq('school_id', schoolId)
            .eq('reference_month', month)
            .order('id')
            .range(from, to),
        ),
      ]);
      return {
        students: students.map((s) => ({ id: s.id, active: s.active, guardianId: s.guardian_id })),
        plans: plans.map((p) => ({
          id: p.id,
          studentId: p.student_id,
          startMonth: p.start_month,
          amountCents: p.amount_cents,
          dueDay: p.due_day,
          discountPercent: p.discount_percent,
          discountReason: p.discount_reason,
        })),
        invoicedStudentIds: invoiced.map((i) => i.student_id),
      };
    },

    async insertInvoices(schoolId, invoices) {
      if (invoices.length === 0) return 0;
      const rows = invoices.map((invoice) => ({
        school_id: schoolId,
        student_id: invoice.studentId,
        guardian_id: invoice.guardianId,
        tuition_plan_id: invoice.tuitionPlanId,
        reference_month: invoice.referenceMonth,
        amount_cents: invoice.amountCents,
        due_date: invoice.dueDate,
      }));
      // ON CONFLICT DO NOTHING na trava (student_id, reference_month): rodar de novo não duplica.
      // count em vez de select: a resposta com as linhas seria cortada em max_rows.
      const { count, error } = await admin.from('invoices').upsert(rows, {
        onConflict: 'student_id,reference_month',
        ignoreDuplicates: true,
        count: 'exact',
      });
      if (error) throw storeError(error);
      return count ?? 0;
    },

    async markOverdue(schoolId, today) {
      const { count, error } = await admin
        .from('invoices')
        .update({ status: 'overdue' }, { count: 'exact' })
        .eq('school_id', schoolId)
        .eq('status', 'pending')
        .lt('due_date', today);
      if (error) throw storeError(error);
      return count ?? 0;
    },
  };
}
