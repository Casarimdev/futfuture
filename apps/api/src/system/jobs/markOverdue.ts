import { schoolToday } from '@futfuture/shared';
import { summaryEntry, type JobLog, type JobSummary } from './generateMonthlyInvoices';
import { StoreError, type JobStore } from './store';

export const MARK_OVERDUE = 'mark-overdue';

/**
 * Cobrança pendente com o vencimento antes de hoje (no fuso da escola) vira atrasada. No dia do
 * vencimento ainda não. Idempotente: na segunda rodada não há mais pendente vencida.
 */
export async function markOverdue(
  store: JobStore,
  options: { now?: Date; schoolIds?: readonly string[] | null; log: JobLog },
): Promise<JobSummary> {
  const now = options.now ?? new Date();
  const schools = await store.listSchools(options.schoolIds ?? null);
  const summary: JobSummary = { schools: schools.length, schoolsFailed: 0, changed: 0, refused: 0 };

  for (const school of schools) {
    try {
      const today = schoolToday(school.timezone, now);
      const updated = await store.markOverdue(school.id, today);
      options.log({ job: MARK_OVERDUE, school_id: school.id, today, updated });
      summary.changed += updated;
    } catch (error) {
      summary.schoolsFailed += 1;
      options.log({
        job: MARK_OVERDUE,
        school_id: school.id,
        error: error instanceof StoreError ? error.code : 'unknown',
      });
    }
  }

  options.log({ job: MARK_OVERDUE, ...summaryEntry(summary, 'updated') });
  return summary;
}
