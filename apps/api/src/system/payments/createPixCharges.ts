import type { PaymentProvider } from '../../payments/provider';
import { summaryEntry, type JobLog, type JobSummary } from '../jobs/generateMonthlyInvoices';
import { StoreError } from '../storeError';
import type { ChargeStore } from './store';

export const CREATE_PIX_CHARGES = 'create-pix-charges';

/** Cobranças por escola numa rodada; o resto fica para a próxima (log `more`). */
export const CHARGES_PER_RUN = 500;

/**
 * Cria no provedor o Pix das cobranças em aberto que ainda não têm (as do mês, logo depois do
 * generate-monthly-invoices, e as que falharam antes). Idempotente: a cobrança com Pix sai da
 * lista, o provedor recebe o id da cobrança como chave de idempotência e a gravação só vale
 * para quem ainda está sem Pix. Erro numa cobrança vai para o log e não para as outras.
 */
export async function createPixCharges(
  store: ChargeStore,
  provider: PaymentProvider,
  options: { schoolIds?: readonly string[] | null; log: JobLog; perRun?: number },
): Promise<JobSummary> {
  const perRun = options.perRun ?? CHARGES_PER_RUN;
  const schools = await store.listSchools(options.schoolIds ?? null);
  const summary: JobSummary = { schools: schools.length, schoolsFailed: 0, changed: 0, refused: 0 };

  for (const school of schools) {
    try {
      const invoices = await store.listInvoicesWithoutCharge(school.id, perRun);
      let created = 0;
      let alreadyAttached = 0;
      let failed = 0;
      for (const invoice of invoices) {
        try {
          const charge = await provider.createPixCharge({
            invoiceId: invoice.id,
            schoolAccountId: school.paymentAccountId,
            amountCents: invoice.amountCents,
            dueDate: invoice.dueDate,
          });
          if (await store.attachCharge(school.id, invoice.id, provider.name, charge)) created += 1;
          else alreadyAttached += 1;
        } catch (error) {
          failed += 1;
          options.log({
            job: CREATE_PIX_CHARGES,
            school_id: school.id,
            invoice_id: invoice.id,
            code: error instanceof StoreError ? error.code : 'provider_error',
          });
        }
      }
      options.log({
        job: CREATE_PIX_CHARGES,
        school_id: school.id,
        provider: provider.name,
        created,
        already_attached: alreadyAttached,
        failed,
        more: invoices.length === perRun ? 1 : 0,
      });
      summary.changed += created;
      summary.refused += failed;
    } catch (error) {
      summary.schoolsFailed += 1;
      options.log({
        job: CREATE_PIX_CHARGES,
        school_id: school.id,
        error: error instanceof StoreError ? error.code : 'unknown',
      });
    }
  }

  options.log({ job: CREATE_PIX_CHARGES, ...summaryEntry(summary, 'created') });
  return summary;
}
