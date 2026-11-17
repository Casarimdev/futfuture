import type { SupabaseClient } from '@supabase/supabase-js';
import { supabaseAnnouncementStore } from '../../announcements/store';
import { createNotificationSender } from '../../notifications/config';
import { createPaymentProvider } from '../../payments/config';
import { SEND_ANNOUNCEMENTS, sendAnnouncements } from '../notifications/sendAnnouncements';
import { SEND_REMINDERS, sendReminders } from '../notifications/sendReminders';
import { supabaseNotificationStore } from '../notifications/store';
import { CREATE_PIX_CHARGES, createPixCharges } from '../payments/createPixCharges';
import { supabaseChargeStore } from '../payments/store';
import { readGuardianPageUrl } from '../../env';
import { createAnnouncementLinkFor } from '../../announcements/announcementLink';
import { createPaymentLinkFor } from '../../notifications/paymentLink';
import { createAdminClient } from '../supabaseAdmin';
import {
  GENERATE_MONTHLY_INVOICES,
  generateMonthlyInvoices,
  type JobLog,
  type JobSummary,
} from './generateMonthlyInvoices';
import { MARK_OVERDUE, markOverdue } from './markOverdue';
import { supabaseJobStore } from './store';

// Roda um job à mão (o agendamento fica para a tarefa 25):
//   pnpm --filter @futfuture/api job generate-monthly-invoices --school <id> [--school <id>]
//   pnpm --filter @futfuture/api job mark-overdue --all
//   pnpm --filter @futfuture/api job create-pix-charges --school <id>
//   pnpm --filter @futfuture/api job send-reminders --all
//   pnpm --filter @futfuture/api job send-announcements --all
// O generate-monthly-invoices cria também o Pix das cobranças (create-pix-charges, nas mesmas
// escolas); o create-pix-charges sozinho repete o que falhou.
// Sem --school é preciso dizer --all, para ninguém mexer em todas as escolas do banco sem querer.

interface JobContext {
  admin: SupabaseClient;
  schoolIds: string[] | null;
  log: JobLog;
}

/** Pix das cobranças em aberto sem Pix, no provedor do .env. */
function runPixCharges({ admin, schoolIds, log }: JobContext): Promise<JobSummary> {
  return createPixCharges(supabaseChargeStore(admin), createPaymentProvider(), { schoolIds, log });
}

/** Cada job devolve um resumo por etapa; qualquer escola com erro faz o comando falhar. */
const JOBS: Record<string, (ctx: JobContext) => Promise<JobSummary[]>> = {
  [GENERATE_MONTHLY_INVOICES]: async (ctx) => {
    // O provedor é lido antes: .env errado não deixa cobrança criada sem tentar o Pix.
    createPaymentProvider();
    const store = supabaseJobStore(ctx.admin);
    const generated = await generateMonthlyInvoices(store, ctx);
    return [generated, await runPixCharges(ctx)];
  },
  [MARK_OVERDUE]: async (ctx) => [await markOverdue(supabaseJobStore(ctx.admin), ctx)],
  [CREATE_PIX_CHARGES]: async (ctx) => [await runPixCharges(ctx)],
  [SEND_REMINDERS]: async (ctx) => {
    // Lido antes de mandar: sem o endereço da página, nenhuma mensagem sai pela metade.
    const pageUrl = readGuardianPageUrl();
    const sender = createNotificationSender();
    // Um link pessoal novo por mensagem; se falhar, a mensagem sai sem link (log só com ids).
    const paymentLink = createPaymentLinkFor(ctx.admin, pageUrl, (input, code) =>
      ctx.log({
        job: SEND_REMINDERS,
        school_id: input.schoolId,
        invoice_id: input.invoiceId,
        code: 'payment_link_failed',
        reason: code,
      }),
    );
    return [
      await sendReminders(supabaseNotificationStore(ctx.admin), sender, { ...ctx, paymentLink }),
    ];
  },
  [SEND_ANNOUNCEMENTS]: async (ctx) => {
    const pageUrl = readGuardianPageUrl();
    const sender = createNotificationSender();
    // Um link pessoal novo por aviso; se falhar, o aviso sai sem link (log só com ids).
    const linkFor = createAnnouncementLinkFor(ctx.admin, pageUrl, (input, code) =>
      ctx.log({
        job: SEND_ANNOUNCEMENTS,
        school_id: input.schoolId,
        announcement_id: input.announcementId,
        code: 'announcement_link_failed',
        reason: code,
      }),
    );
    return [
      await sendAnnouncements(supabaseAnnouncementStore(ctx.admin), sender, { ...ctx, linkFor }),
    ];
  },
};

type JobName =
  | typeof GENERATE_MONTHLY_INVOICES
  | typeof MARK_OVERDUE
  | typeof CREATE_PIX_CHARGES
  | typeof SEND_REMINDERS
  | typeof SEND_ANNOUNCEMENTS;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface JobArgs {
  job: JobName;
  schoolIds: string[] | null;
}

/** Lê os argumentos ou devolve a mensagem de uso. */
export function parseJobArgs(argv: readonly string[]): JobArgs | string {
  const usage = `Uso: job <${Object.keys(JOBS).join('|')}> (--school <id>... | --all)`;
  const [job, ...rest] = argv;
  if (!job || !(job in JOBS)) return usage;
  const schoolIds: string[] = [];
  let all = false;
  for (let i = 0; i < rest.length; i += 1) {
    const arg = rest[i];
    if (arg === '--all') all = true;
    else if (arg === '--school' && rest[i + 1] && UUID.test(rest[i + 1]!))
      schoolIds.push(rest[++i]!);
    else return usage;
  }
  if (all === schoolIds.length > 0) return usage;
  return { job: job as JobName, schoolIds: all ? null : schoolIds };
}

/** Uma linha JSON por registro, no stdout. */
const log: JobLog = (entry) => {
  console.log(JSON.stringify(entry));
};

async function main() {
  const args = parseJobArgs(process.argv.slice(2).filter((arg) => arg !== '--'));
  if (typeof args === 'string') {
    console.error(args);
    process.exit(2);
  }
  const summaries = await JOBS[args.job]!({
    admin: createAdminClient(),
    schoolIds: args.schoolIds,
    log,
  });
  if (summaries.some((summary) => summary.schoolsFailed > 0)) process.exit(1);
}

// Só roda quando chamado pela linha de comando (os testes importam parseJobArgs).
if (process.argv[1] && /run\.ts$/.test(process.argv[1])) {
  main().catch((error: unknown) => {
    // Configuração faltando diz o que pôr no .env; outros erros só pelo tipo (a mensagem pode
    // trazer detalhe do banco).
    const config = error instanceof Error && error.message.startsWith('Configuração');
    console.error(
      config
        ? error.message
        : JSON.stringify({ error: error instanceof Error ? error.name : 'unknown' }),
    );
    process.exit(1);
  });
}
