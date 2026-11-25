import { randomUUID } from 'node:crypto';
import { createPaymentProvider } from '../../payments/config';
import {
  FAKE_PROVIDER,
  FAKE_SIGNATURE_HEADER,
  FakePaymentProvider,
  type FakeEventBody,
} from '../../payments/fakeProvider';
import { createAdminClient } from '../supabaseAdmin';

// Só desenvolvimento: simula o provedor fake pagando uma cobrança. Monta o evento charge.paid,
// assina como o provedor e manda para o webhook da API local (pnpm dev rodando) ou, com
// PAYMENT_SIMULATE_API_URL (no .env.demo), para a API da demonstração:
//   pnpm --filter @futfuture/api payment:simulate --invoice <id> [--amount <centavos>]
//     [--event <id>] [--repeat]
//   pnpm --filter @futfuture/api payment:simulate:demo --invoice <id> (lê também o .env.demo)
// --amount: outro valor (testa a recusa por valor diferente). --event: repete um id de evento.
// --repeat: manda o mesmo evento duas vezes (a segunda tem de dar duplicate).

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EVENT_ID = /^[A-Za-z0-9_.:-]{1,200}$/;

export interface SimulateArgs {
  invoiceId: string;
  amountCents: number | null;
  eventId: string | null;
  repeat: boolean;
}

const USAGE =
  'Uso: payment:simulate --invoice <id> [--amount <centavos>] [--event <id>] [--repeat]';

/** Lê os argumentos ou devolve a mensagem de uso. */
export function parseSimulateArgs(argv: readonly string[]): SimulateArgs | string {
  const args: SimulateArgs = { invoiceId: '', amountCents: null, eventId: null, repeat: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const value = argv[i + 1];
    if (arg === '--invoice' && value && UUID.test(value)) {
      args.invoiceId = value;
      i += 1;
    } else if (arg === '--amount' && value && /^[1-9][0-9]{0,8}$/.test(value)) {
      args.amountCents = Number(value);
      i += 1;
    } else if (arg === '--event' && value && EVENT_ID.test(value)) {
      args.eventId = value;
      i += 1;
    } else if (arg === '--repeat') {
      args.repeat = true;
    } else {
      return USAGE;
    }
  }
  return args.invoiceId ? args : USAGE;
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1']);

/**
 * Para onde o simulador manda o evento: PAYMENT_SIMULATE_API_URL (só a origem; https, salvo
 * localhost) ou, vazio, a API local na API_PORT. A assinatura é a mesma nos dois casos.
 */
export function readSimulateApiUrl(env: NodeJS.ProcessEnv = process.env): string {
  const value = env.PAYMENT_SIMULATE_API_URL?.trim() ?? '';
  if (value === '') return `http://127.0.0.1:${env.API_PORT?.trim() || 3333}`;
  let url: URL | null;
  try {
    url = new URL(value);
  } catch {
    url = null;
  }
  const secure =
    url?.protocol === 'https:' || (url?.protocol === 'http:' && LOCAL_HOSTS.has(url.hostname));
  if (!url || !secure || url.origin !== value) {
    throw new Error(
      'Configuração: PAYMENT_SIMULATE_API_URL precisa ser só o endereço da API, com https ' +
        '(http só para localhost), sem caminho nem barra no fim, ex.: https://futfuture-demo-api.onrender.com.',
    );
  }
  return value;
}

/** Corpo do charge.paid para a cobrança. */
export function paidEventBody(
  chargeId: string,
  amountCents: number,
  eventId: string,
  paidAt: Date,
): FakeEventBody {
  return {
    id: eventId,
    type: 'charge.paid',
    data: { charge_id: chargeId, amount_cents: amountCents, paid_at: paidAt.toISOString() },
  };
}

async function main() {
  const args = parseSimulateArgs(process.argv.slice(2).filter((arg) => arg !== '--'));
  if (typeof args === 'string') {
    console.error(args);
    process.exit(2);
  }
  const provider = createPaymentProvider();
  if (!(provider instanceof FakePaymentProvider)) {
    console.error('O simulador só funciona com PAYMENT_PROVIDER=fake.');
    process.exit(2);
  }

  const admin = createAdminClient();
  const { data: invoice, error } = await admin
    .from('invoices')
    .select('id, provider, provider_charge_id, amount_cents')
    .eq('id', args.invoiceId)
    .maybeSingle<{
      id: string;
      provider: string | null;
      provider_charge_id: string | null;
      amount_cents: number;
    }>();
  if (error) throw new Error(`erro do banco: ${error.code ?? 'unknown'}`);
  if (!invoice) {
    console.error('Cobrança não encontrada.');
    process.exit(1);
  }
  if (invoice.provider !== FAKE_PROVIDER || !invoice.provider_charge_id) {
    console.error(
      'Esta cobrança ainda não tem Pix no provedor fake. Rode antes: ' +
        'pnpm --filter @futfuture/api job create-pix-charges --school <id da escola>',
    );
    process.exit(1);
  }

  const eventId = args.eventId ?? `evt_${randomUUID()}`;
  const body = JSON.stringify(
    paidEventBody(
      invoice.provider_charge_id,
      args.amountCents ?? invoice.amount_cents,
      eventId,
      new Date(),
    ),
  );
  const apiUrl = readSimulateApiUrl();
  const url = `${apiUrl}/webhooks/payments/${FAKE_PROVIDER}`;
  console.log(JSON.stringify({ api: apiUrl }));

  for (let round = 1; round <= (args.repeat ? 2 : 1); round += 1) {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', [FAKE_SIGNATURE_HEADER]: provider.sign(body) },
      body,
    });
    console.log(JSON.stringify({ round, event_id: eventId, http_status: response.status }));
  }

  const { data: event } = await admin
    .from('payment_events')
    .select('outcome')
    .eq('provider', FAKE_PROVIDER)
    .eq('provider_event_id', eventId)
    .maybeSingle<{ outcome: string }>();
  console.log(
    JSON.stringify({ event_id: eventId, invoice_id: invoice.id, outcome: event?.outcome ?? null }),
  );
}

// Só roda quando chamado pela linha de comando (os testes importam parseSimulateArgs).
if (process.argv[1] && /simulatePayment\.ts$/.test(process.argv[1])) {
  main().catch((error: unknown) => {
    const config =
      error instanceof Error && /^(Configuração|PAYMENT_|erro do banco)/.test(error.message);
    console.error(
      config
        ? (error as Error).message
        : JSON.stringify({ error: error instanceof Error ? error.name : 'unknown' }),
    );
    process.exit(1);
  });
}
