import { createAdminClient } from '../supabaseAdmin';
import {
  GENERATE_MONTHLY_INVOICES,
  generateMonthlyInvoices,
  type JobLog,
} from './generateMonthlyInvoices';
import { MARK_OVERDUE, markOverdue } from './markOverdue';
import { supabaseJobStore } from './store';

// Roda um job à mão (o agendamento fica para a tarefa 25):
//   pnpm --filter @futfuture/api job generate-monthly-invoices --school <id> [--school <id>]
//   pnpm --filter @futfuture/api job mark-overdue --all
// Sem --school é preciso dizer --all, para ninguém mexer em todas as escolas do banco sem querer.

const JOBS = {
  [GENERATE_MONTHLY_INVOICES]: generateMonthlyInvoices,
  [MARK_OVERDUE]: markOverdue,
} as const;

type JobName = keyof typeof JOBS;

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
  const store = supabaseJobStore(createAdminClient());
  const summary = await JOBS[args.job](store, { schoolIds: args.schoolIds, log });
  if (summary.schoolsFailed > 0) process.exit(1);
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
