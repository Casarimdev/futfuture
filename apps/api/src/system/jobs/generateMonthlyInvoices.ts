import {
  planMonthlyInvoices,
  schoolToday,
  type InvoiceSkipReason,
  type NewInvoice,
} from '@futfuture/shared';
import { StoreError, type JobStore } from './store';

export const GENERATE_MONTHLY_INVOICES = 'generate-monthly-invoices';

/** Linha de log de um job: só ids, datas, códigos e contagens. Nunca nome, telefone ou CPF. */
export type JobLogEntry = Record<string, string | number>;
export type JobLog = (entry: JobLogEntry) => void;

/** Cobranças por pedido ao banco. */
export const INVOICE_BATCH_SIZE = 500;

export interface InsertResult {
  created: number;
  refused: { studentId: string; code: string }[];
}

function errorCode(error: unknown): string {
  return error instanceof StoreError ? error.code : 'unknown';
}

/**
 * Insere em lotes. Se um lote for recusado (um gatilho recusou uma linha, que derruba o lote
 * inteiro), repete aluno por aluno: os que entram, entram; os recusados voltam com o código.
 */
export async function insertWithFallback(
  store: JobStore,
  schoolId: string,
  invoices: readonly NewInvoice[],
  batchSize = INVOICE_BATCH_SIZE,
): Promise<InsertResult> {
  const result: InsertResult = { created: 0, refused: [] };
  for (let start = 0; start < invoices.length; start += batchSize) {
    const batch = invoices.slice(start, start + batchSize);
    try {
      result.created += await store.insertInvoices(schoolId, batch);
    } catch {
      for (const invoice of batch) {
        try {
          result.created += await store.insertInvoices(schoolId, [invoice]);
        } catch (error) {
          result.refused.push({ studentId: invoice.studentId, code: errorCode(error) });
        }
      }
    }
  }
  return result;
}

const SKIP_REASONS: readonly InvoiceSkipReason[] = [
  'already_invoiced',
  'inactive',
  'no_guardian',
  'no_plan',
  'full_scholarship',
];

export interface JobSummary {
  schools: number;
  /** Escolas em que o job parou com erro (as outras seguem). */
  schoolsFailed: number;
  /** Cobranças criadas (generate) ou que viraram atrasadas (mark-overdue). */
  changed: number;
  refused: number;
}

/**
 * Cria as cobranças do mês (no fuso de cada escola) para quem ainda não tem. Idempotente:
 * rodar de novo não cria nada, porque quem já tem cobrança fica de fora no plano e a trava
 * (student_id, reference_month) do banco ignora a repetida.
 */
export async function generateMonthlyInvoices(
  store: JobStore,
  options: { now?: Date; schoolIds?: readonly string[] | null; log: JobLog },
): Promise<JobSummary> {
  const now = options.now ?? new Date();
  const schools = await store.listSchools(options.schoolIds ?? null);
  const summary: JobSummary = { schools: schools.length, schoolsFailed: 0, changed: 0, refused: 0 };

  for (const school of schools) {
    try {
      const today = schoolToday(school.timezone, now);
      const month = `${today.slice(0, 7)}-01`;
      const data = await store.loadMonth(school.id, month);
      const plan = planMonthlyInvoices({ today, ...data });
      const inserted = await insertWithFallback(store, school.id, plan.invoices);

      for (const refused of inserted.refused) {
        options.log({
          job: GENERATE_MONTHLY_INVOICES,
          school_id: school.id,
          student_id: refused.studentId,
          code: refused.code,
        });
      }
      const skipped = Object.fromEntries(
        SKIP_REASONS.map((reason) => [
          `skipped_${reason}`,
          plan.skipped.filter((s) => s.reason === reason).length,
        ]),
      );
      options.log({
        job: GENERATE_MONTHLY_INVOICES,
        school_id: school.id,
        month,
        planned: plan.invoices.length,
        created: inserted.created,
        // Planejada que o banco ignorou por já existir (corrida com outra rodada).
        already_existing: plan.invoices.length - inserted.created - inserted.refused.length,
        refused: inserted.refused.length,
        ...skipped,
      });
      summary.changed += inserted.created;
      summary.refused += inserted.refused.length;
    } catch (error) {
      summary.schoolsFailed += 1;
      options.log({
        job: GENERATE_MONTHLY_INVOICES,
        school_id: school.id,
        error: errorCode(error),
      });
    }
  }

  options.log({ job: GENERATE_MONTHLY_INVOICES, ...summaryEntry(summary, 'created') });
  return summary;
}

export function summaryEntry(summary: JobSummary, changedLabel: string): JobLogEntry {
  return {
    total_schools: summary.schools,
    total_schools_failed: summary.schoolsFailed,
    [`total_${changedLabel}`]: summary.changed,
    total_refused: summary.refused,
  };
}
