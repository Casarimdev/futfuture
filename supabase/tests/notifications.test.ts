import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FakeNotificationSender } from '../../apps/api/src/notifications/fakeSender';
import type { JobLogEntry } from '../../apps/api/src/system/jobs/generateMonthlyInvoices';
import { notifyPaid, sendReminders } from '../../apps/api/src/system/notifications/sendReminders';
import { supabaseNotificationStore } from '../../apps/api/src/system/notifications/store';
import {
  PERMISSION_DENIED,
  addMember,
  addMonths,
  admin,
  anonClient,
  adminInsertInvoice,
  adminInsertPlan,
  cleanup,
  createClassGroup,
  createSchool,
  consentGuardians,
  createStudent,
  giveGuardianConsent,
  createTestUser,
  currentMonth,
  invoiceRow,
  lastDayOf,
  type ClassGroup,
  type Invoice,
  type School,
  type Student,
  type TestUser,
} from './helpers';

// Tarefa 14: notification_log, a trava "um lembrete sai uma vez só" (claim_notifications), o
// resultado do envio (finish_notification) e o painel "quem não recebeu"
// (notification_failures), contra o banco de dev.
// A: owner da escola A. B: owner da escola B. C: coach da escola A. E: admin da escola A.

let userA: TestUser;
let userB: TestUser;
let userC: TestUser;
let userE: TestUser;
let schoolA: School;
let schoolB: School;
let groupA: ClassGroup;
let groupB: ClassGroup;
const schoolIds: string[] = [];

const month = currentMonth();
const lastMonth = addMonths(month, -1);

type Kind =
  | 'invoice_created'
  | 'reminder_before'
  | 'due_today'
  | 'overdue_1'
  | 'overdue_7'
  | 'overdue_15'
  | 'paid';
type Channel = 'whatsapp' | 'email';

interface Item {
  invoice_id: string;
  kind: Kind;
  channel: Channel;
}

interface Claimed extends Item {
  id: string;
  guardian_id: string;
}

interface Skipped extends Item {
  reason: string;
}

interface ClaimResult {
  claimed: Claimed[];
  skipped: Skipped[];
}

interface LogRow {
  id: string;
  school_id: string;
  invoice_id: string;
  guardian_id: string;
  kind: Kind;
  channel: Channel;
  status: 'queued' | 'sent' | 'failed';
  created_at: string;
  updated_at: string;
}

interface Failure {
  guardian_id: string;
  guardian_name: string;
  guardian_phone: string;
  invoice_id: string;
  student_name: string;
  kind: Kind;
  channels: Channel[];
  at: string;
  due_date: string;
  amount_cents: number;
  invoice_status: string;
}

interface Fresh {
  student: Student;
  invoice: Invoice;
}

/** Aluno novo com uma cobrança pendente deste mês (vence no último dia). */
async function freshInvoice(
  options: {
    owner?: TestUser;
    school?: School;
    group?: ClassGroup;
    email?: string | null;
    name?: string;
  } = {},
): Promise<Fresh> {
  const owner = options.owner ?? userA;
  const school = options.school ?? schoolA;
  const student = await createStudent(owner, school.id, (options.group ?? groupA).id, {
    p_name: options.name ?? 'Aluno notificação (teste)',
    p_guardian_name: 'Responsável notificação (teste)',
    ...(options.email ? { p_guardian_email: options.email } : {}),
  });
  // Tarefa 17: o WhatsApp automático só sai com consentimento; estes testes esperam o envio.
  await giveGuardianConsent(student.guardian_id, { whatsapp: true });
  const plan = await adminInsertPlan(student, { start_month: lastMonth, due_day: 28 });
  const invoice = await adminInsertInvoice(
    invoiceRow(student, plan, { reference_month: month, due_date: lastDayOf(month) }),
  );
  return { student, invoice };
}

async function claim(schoolId: string, items: Item[]): Promise<ClaimResult> {
  const { data, error } = await admin.rpc('claim_notifications', {
    p_school_id: schoolId,
    p_items: items,
  });
  if (error) throw error;
  return data as ClaimResult;
}

async function finish(schoolId: string, id: string, status: string): Promise<boolean> {
  const { data, error } = await admin.rpc('finish_notification', {
    p_school_id: schoolId,
    p_id: id,
    p_status: status,
  });
  if (error) throw error;
  return data as boolean;
}

async function logsOf(invoiceId: string): Promise<LogRow[]> {
  const { data, error } = await admin
    .from('notification_log')
    .select('*')
    .eq('invoice_id', invoiceId)
    .order('kind')
    .order('channel');
  if (error) throw error;
  return data as LogRow[];
}

async function failures(user: TestUser, schoolId: string): Promise<Failure[]> {
  const { data, error } = await user.client.rpc('notification_failures', {
    p_school_id: schoolId,
  });
  if (error) throw error;
  return (data as { items: Failure[] }).items;
}

function item(invoice: Invoice, kind: Kind, channel: Channel = 'whatsapp'): Item {
  return { invoice_id: invoice.id, kind, channel };
}

beforeAll(async () => {
  [userA, userB, userC, userE] = await Promise.all([
    createTestUser('ntf-a'),
    createTestUser('ntf-b'),
    createTestUser('ntf-c'),
    createTestUser('ntf-e'),
  ]);
  schoolA = await createSchool(userA, 'Escola notificações A (teste)');
  schoolIds.push(schoolA.id);
  schoolB = await createSchool(userB, 'Escola notificações B (teste)');
  schoolIds.push(schoolB.id);
  await addMember(userA, schoolA.id, userC, 'coach');
  await addMember(userA, schoolA.id, userE, 'admin');
  groupA = await createClassGroup(userA, schoolA.id, { name: 'Sub-11 notificações (teste)' });
  groupB = await createClassGroup(userB, schoolB.id, { name: 'Sub-11 notificações B (teste)' });
});

afterAll(async () => {
  await cleanup(schoolIds);
});

// ---------------------------------------------------------------------------
// Isolamento e acesso
// ---------------------------------------------------------------------------

describe('isolamento: só dono e admin da própria escola leem; ninguém do app escreve', () => {
  let rowA: LogRow;
  let freshB: Fresh;

  beforeAll(async () => {
    const { invoice } = await freshInvoice();
    const result = await claim(schoolA.id, [item(invoice, 'invoice_created')]);
    expect(result.claimed).toHaveLength(1);
    [rowA] = (await logsOf(invoice.id)) as [LogRow];
    freshB = await freshInvoice({ owner: userB, school: schoolB, group: groupB });
  });

  it('dono e admin da escola A leem a linha; o coach e o dono da escola B não', async () => {
    for (const user of [userA, userE]) {
      const read = await user.client.from('notification_log').select('id').eq('id', rowA.id);
      expect(read.error).toBeNull();
      expect(read.data).toHaveLength(1);
    }
    for (const user of [userC, userB]) {
      const read = await user.client.from('notification_log').select('id').eq('id', rowA.id);
      expect(read.error).toBeNull();
      expect(read.data).toEqual([]);
    }
  });

  it('sem login não lê', async () => {
    const read = await anonClient().from('notification_log').select('id');
    expect(read.error?.code).toBe(PERMISSION_DENIED);
  });

  it('ninguém do app insere, altera ou apaga (nem na própria escola)', async () => {
    for (const user of [userA, userE, userC, userB]) {
      const insert = await user.client.from('notification_log').insert({
        school_id: schoolA.id,
        invoice_id: rowA.invoice_id,
        guardian_id: rowA.guardian_id,
        kind: 'paid',
        channel: 'whatsapp',
      });
      expect(insert.error?.code).toBe(PERMISSION_DENIED);

      const update = await user.client
        .from('notification_log')
        .update({ status: 'sent' })
        .eq('id', rowA.id);
      expect(update.error?.code).toBe(PERMISSION_DENIED);

      const remove = await user.client.from('notification_log').delete().eq('id', rowA.id);
      expect(remove.error?.code).toBe(PERMISSION_DENIED);
    }
    const [after] = await logsOf(rowA.invoice_id);
    expect(after).toEqual(rowA);
  });

  it('o app não chama a reserva nem o resultado do envio', async () => {
    for (const client of [userA.client, userE.client, anonClient()]) {
      const claimed = await client.rpc('claim_notifications', {
        p_school_id: schoolA.id,
        p_items: [item(freshB.invoice, 'paid')],
      });
      expect(claimed.error?.code).toBe(PERMISSION_DENIED);

      const finished = await client.rpc('finish_notification', {
        p_school_id: schoolA.id,
        p_id: rowA.id,
        p_status: 'sent',
      });
      expect(finished.error?.code).toBe(PERMISSION_DENIED);
    }
    expect((await logsOf(rowA.invoice_id))[0]?.status).toBe('queued');
  });

  it('a reserva com outra escola não acha a cobrança e não grava nada', async () => {
    const result = await claim(schoolB.id, [item({ id: rowA.invoice_id } as Invoice, 'paid')]);
    expect(result.claimed).toEqual([]);
    expect(result.skipped.map((s) => s.reason)).toEqual(['invoice_not_found']);

    const cross = await claim(schoolA.id, [item(freshB.invoice, 'invoice_created')]);
    expect(cross.skipped.map((s) => s.reason)).toEqual(['invoice_not_found']);
    expect(await logsOf(freshB.invoice.id)).toEqual([]);
  });

  it('o resultado do envio com outra escola não muda a linha', async () => {
    expect(await finish(schoolB.id, rowA.id, 'sent')).toBe(false);
    expect((await logsOf(rowA.invoice_id))[0]?.status).toBe('queued');
  });

  it('painel: coach, dono de outra escola e sem login recebem 42501', async () => {
    for (const client of [userC.client, userB.client, anonClient()]) {
      const res = await client.rpc('notification_failures', { p_school_id: schoolA.id });
      expect(res.error?.code).toBe(PERMISSION_DENIED);
    }
  });
});

// ---------------------------------------------------------------------------
// Trava
// ---------------------------------------------------------------------------

describe('trava: um envio por cobrança, tipo e canal', () => {
  it('a segunda reserva do mesmo item não grava e volta como already_claimed', async () => {
    const { invoice, student } = await freshInvoice();
    const first = await claim(schoolA.id, [item(invoice, 'due_today')]);
    expect(first.claimed).toHaveLength(1);
    expect(first.claimed[0]).toMatchObject({
      invoice_id: invoice.id,
      guardian_id: student.guardian_id,
      kind: 'due_today',
      channel: 'whatsapp',
    });

    const second = await claim(schoolA.id, [item(invoice, 'due_today')]);
    expect(second.claimed).toEqual([]);
    expect(second.skipped).toEqual([
      { invoice_id: invoice.id, kind: 'due_today', channel: 'whatsapp', reason: 'already_claimed' },
    ]);

    const rows = await logsOf(invoice.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      school_id: schoolA.id,
      guardian_id: student.guardian_id,
      status: 'queued',
    });
  });

  it('5 reservas iguais ao mesmo tempo: uma linha por item e cada item reservado uma vez', async () => {
    const { invoice } = await freshInvoice({ email: 'responsavel.ntf@example.test' });
    const items = [
      item(invoice, 'reminder_before', 'whatsapp'),
      item(invoice, 'reminder_before', 'email'),
      item(invoice, 'due_today', 'whatsapp'),
    ];
    const results = await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        // Ordens diferentes: a função percorre sempre na mesma ordem (sem travar em ciclo).
        claim(schoolA.id, i % 2 === 0 ? items : [...items].reverse()),
      ),
    );
    const claimed = results.flatMap((r) => r.claimed);
    expect(claimed).toHaveLength(3);
    expect(claimed.map((c) => `${c.kind}/${c.channel}`).sort()).toEqual([
      'due_today/whatsapp',
      'reminder_before/email',
      'reminder_before/whatsapp',
    ]);
    expect(results.flatMap((r) => r.skipped).every((s) => s.reason === 'already_claimed')).toBe(
      true,
    );
    expect(await logsOf(invoice.id)).toHaveLength(3);
  });

  it('e-mail só para responsável com e-mail', async () => {
    const without = await freshInvoice();
    const noEmail = await claim(schoolA.id, [item(without.invoice, 'invoice_created', 'email')]);
    expect(noEmail.skipped.map((s) => s.reason)).toEqual(['no_email']);
    expect(await logsOf(without.invoice.id)).toEqual([]);

    const withEmail = await freshInvoice({ email: 'outro.ntf@example.test' });
    const ok = await claim(schoolA.id, [item(withEmail.invoice, 'invoice_created', 'email')]);
    expect(ok.claimed).toHaveLength(1);
  });

  it('lista inválida ou com mais de 500 itens é recusada sem gravar nada', async () => {
    const { invoice } = await freshInvoice();
    for (const items of [
      { invoice_id: invoice.id },
      Array.from({ length: 501 }, () => item(invoice, 'paid')),
      null,
    ]) {
      const res = await admin.rpc('claim_notifications', {
        p_school_id: schoolA.id,
        p_items: items,
      });
      expect(res.error?.hint).toBe('notification_items_invalid');
    }
    expect(await logsOf(invoice.id)).toEqual([]);
  });

  it('tipo ou canal fora da lista: o check recusa e nada da reserva fica gravado', async () => {
    const { invoice } = await freshInvoice();
    const res = await admin.rpc('claim_notifications', {
      p_school_id: schoolA.id,
      p_items: [
        item(invoice, 'invoice_created'),
        { invoice_id: invoice.id, kind: 'reminder_after', channel: 'whatsapp' },
      ],
    });
    expect(res.error?.code).toBe('23514');
    expect(await logsOf(invoice.id)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Pagamento, cancelamento e baixa desfeita
// ---------------------------------------------------------------------------

describe('pagamento e cancelamento interrompem os lembretes', () => {
  it('cobrança em aberto: lembrete sim, "paid" não', async () => {
    const { invoice } = await freshInvoice();
    const result = await claim(schoolA.id, [item(invoice, 'paid'), item(invoice, 'due_today')]);
    expect(result.claimed.map((c) => c.kind)).toEqual(['due_today']);
    expect(result.skipped.map((s) => [s.kind, s.reason])).toEqual([['paid', 'invoice_not_paid']]);
  });

  it('paga por fora (paid_manual): lembrete recusado, "paid" reservado', async () => {
    const { invoice } = await freshInvoice();
    const paid = await userA.client.rpc('mark_invoice_paid_manual', { p_invoice_id: invoice.id });
    expect(paid.error).toBeNull();

    const result = await claim(schoolA.id, [item(invoice, 'due_today'), item(invoice, 'paid')]);
    expect(result.claimed.map((c) => c.kind)).toEqual(['paid']);
    expect(result.skipped.map((s) => [s.kind, s.reason])).toEqual([
      ['due_today', 'invoice_not_open'],
    ]);
  });

  it('paga pelo provedor (paid): lembrete recusado, "paid" reservado', async () => {
    const { invoice } = await freshInvoice();
    // A baixa pelo provedor exige a cobrança no provedor; aqui só a situação importa, então ela
    // vai pelo mesmo caminho do webhook (record_payment_event) com um Pix fictício.
    const chargeId = `fake_${invoice.id}`;
    const attach = await admin
      .from('invoices')
      .update({ provider: 'fake', provider_charge_id: chargeId, pix_copy_paste: 'PIX-TESTE' })
      .eq('id', invoice.id);
    expect(attach.error).toBeNull();
    const event = await admin.rpc('record_payment_event', {
      p_provider: 'fake',
      p_provider_event_id: `evt_ntf_${invoice.id}`,
      p_type: 'charge.paid',
      p_provider_charge_id: chargeId,
      p_amount_cents: invoice.amount_cents,
      p_occurred_at: new Date().toISOString(),
      p_body_sha256: '0'.repeat(64),
    });
    expect((event.data as { outcome: string }).outcome).toBe('paid');

    const result = await claim(schoolA.id, [item(invoice, 'overdue_1'), item(invoice, 'paid')]);
    expect(result.claimed.map((c) => c.kind)).toEqual(['paid']);
    expect(result.skipped.map((s) => [s.kind, s.reason])).toEqual([
      ['overdue_1', 'invoice_not_open'],
    ]);
  });

  it('cancelada: nem lembrete nem "paid"', async () => {
    const { invoice } = await freshInvoice();
    const cancelled = await userA.client.rpc('cancel_invoice', { p_invoice_id: invoice.id });
    expect(cancelled.error).toBeNull();

    const result = await claim(schoolA.id, [
      item(invoice, 'reminder_before'),
      item(invoice, 'paid'),
    ]);
    expect(result.claimed).toEqual([]);
    expect(result.skipped.map((s) => s.reason).sort()).toEqual([
      'invoice_not_open',
      'invoice_not_paid',
    ]);
    expect(await logsOf(invoice.id)).toEqual([]);
  });

  it('baixa desfeita: volta a reservar os tipos que faltam e trava os que já saíram', async () => {
    const { invoice } = await freshInvoice();
    expect((await claim(schoolA.id, [item(invoice, 'reminder_before')])).claimed).toHaveLength(1);

    expect(
      (await userA.client.rpc('mark_invoice_paid_manual', { p_invoice_id: invoice.id })).error,
    ).toBeNull();
    const whilePaid = await claim(schoolA.id, [item(invoice, 'due_today')]);
    expect(whilePaid.skipped.map((s) => s.reason)).toEqual(['invoice_not_open']);

    expect(
      (await userA.client.rpc('undo_manual_payment', { p_invoice_id: invoice.id })).error,
    ).toBeNull();
    const reopened = await claim(schoolA.id, [
      item(invoice, 'reminder_before'),
      item(invoice, 'due_today'),
    ]);
    expect(reopened.claimed.map((c) => c.kind)).toEqual(['due_today']);
    expect(reopened.skipped.map((s) => [s.kind, s.reason])).toEqual([
      ['reminder_before', 'already_claimed'],
    ]);
    expect((await logsOf(invoice.id)).map((r) => r.kind)).toEqual(['due_today', 'reminder_before']);
  });
});

// ---------------------------------------------------------------------------
// Resultado do envio
// ---------------------------------------------------------------------------

describe('resultado do envio: só sai de queued, uma vez', () => {
  it('queued → sent; depois não muda mais', async () => {
    const { invoice } = await freshInvoice();
    const [claimed] = (await claim(schoolA.id, [item(invoice, 'due_today')])).claimed;
    if (!claimed) throw new Error('não reservou');

    expect(await finish(schoolA.id, claimed.id, 'sent')).toBe(true);
    expect(await finish(schoolA.id, claimed.id, 'failed')).toBe(false);
    expect(await finish(schoolA.id, claimed.id, 'sent')).toBe(false);

    const [row] = await logsOf(invoice.id);
    expect(row?.status).toBe('sent');
    expect(Date.parse(row!.updated_at)).toBeGreaterThanOrEqual(Date.parse(row!.created_at));
  });

  it('queued → failed; depois não muda mais', async () => {
    const { invoice } = await freshInvoice();
    const [claimed] = (await claim(schoolA.id, [item(invoice, 'due_today')])).claimed;
    expect(await finish(schoolA.id, claimed!.id, 'failed')).toBe(true);
    expect(await finish(schoolA.id, claimed!.id, 'sent')).toBe(false);
    expect((await logsOf(invoice.id))[0]?.status).toBe('failed');
  });

  it('resultado fora da lista é recusado', async () => {
    const { invoice } = await freshInvoice();
    const [claimed] = (await claim(schoolA.id, [item(invoice, 'due_today')])).claimed;
    for (const status of ['queued', 'delivered', null]) {
      const res = await admin.rpc('finish_notification', {
        p_school_id: schoolA.id,
        p_id: claimed!.id,
        p_status: status,
      });
      expect(res.error?.hint).toBe('notification_status_invalid');
    }
    expect((await logsOf(invoice.id))[0]?.status).toBe('queued');
  });
});

// ---------------------------------------------------------------------------
// Painel "quem não recebeu"
// ---------------------------------------------------------------------------

describe('painel "quem não recebeu"', () => {
  let painelOwner: TestUser;
  let painelAdmin: TestUser;
  let school: School;
  let group: ClassGroup;
  const fresh = (name: string, email?: string) =>
    freshInvoice({ owner: painelOwner, school, group, name, email });

  beforeAll(async () => {
    [painelOwner, painelAdmin] = await Promise.all([
      createTestUser('ntf-painel'),
      createTestUser('ntf-painel-e'),
    ]);
    school = await createSchool(painelOwner, 'Escola painel notificações (teste)');
    schoolIds.push(school.id);
    await addMember(painelOwner, school.id, painelAdmin, 'admin');
    group = await createClassGroup(painelOwner, school.id, { name: 'Painel (teste)' });
  });

  async function round(invoice: Invoice, kind: Kind, statuses: Partial<Record<Channel, string>>) {
    const channels = Object.keys(statuses) as Channel[];
    const result = await claim(
      school.id,
      channels.map((channel) => item(invoice, kind, channel)),
    );
    expect(result.claimed).toHaveLength(channels.length);
    for (const claimed of result.claimed) {
      const status = statuses[claimed.channel];
      if (status !== 'queued') await finish(school.id, claimed.id, status!);
    }
  }

  it('lista quem teve a última rodada sem nenhum canal enviado, e só isso', async () => {
    // 1. Última rodada falhou nos dois canais: aparece.
    const failedBoth = await fresh('Aluno falhou (teste)', 'falhou.ntf@example.test');
    await round(failedBoth.invoice, 'invoice_created', { whatsapp: 'sent' });
    await round(failedBoth.invoice, 'due_today', { whatsapp: 'failed', email: 'failed' });

    // 2. Falhou antes, mas a última chegou: não aparece.
    const recovered = await fresh('Aluno recuperou (teste)');
    await round(recovered.invoice, 'invoice_created', { whatsapp: 'failed' });
    await round(recovered.invoice, 'due_today', { whatsapp: 'sent' });

    // 3. WhatsApp falhou e o e-mail chegou: recebeu, não aparece.
    const oneChannel = await fresh('Aluno e-mail (teste)', 'email.ntf@example.test');
    await round(oneChannel.invoice, 'due_today', { whatsapp: 'failed', email: 'sent' });

    // 4. Envio em andamento (queued há menos de 15 min): ainda não é falha.
    const inFlight = await fresh('Aluno enviando (teste)');
    await round(inFlight.invoice, 'due_today', { whatsapp: 'queued' });

    // 5. Lembrete falhou, mas a cobrança foi paga depois: não serve mais, não aparece.
    const paidLater = await fresh('Aluno pagou (teste)');
    await round(paidLater.invoice, 'due_today', { whatsapp: 'failed' });
    expect(
      (
        await painelOwner.client.rpc('mark_invoice_paid_manual', {
          p_invoice_id: paidLater.invoice.id,
        })
      ).error,
    ).toBeNull();

    // 6. O aviso de pagamento confirmado falhou: aparece.
    const paidFailed = await fresh('Aluno aviso pago (teste)');
    expect(
      (
        await painelOwner.client.rpc('mark_invoice_paid_manual', {
          p_invoice_id: paidFailed.invoice.id,
        })
      ).error,
    ).toBeNull();
    await round(paidFailed.invoice, 'paid', { whatsapp: 'failed' });

    for (const user of [painelOwner, painelAdmin]) {
      const items = await failures(user, school.id);
      expect(items.map((i) => i.invoice_id)).toEqual([
        paidFailed.invoice.id,
        failedBoth.invoice.id,
      ]);

      const [paidItem, dueItem] = items as [Failure, Failure];
      expect(paidItem).toMatchObject({
        guardian_id: paidFailed.student.guardian_id,
        student_name: 'Aluno aviso pago (teste)',
        kind: 'paid',
        channels: ['whatsapp'],
        invoice_status: 'paid_manual',
        amount_cents: paidFailed.invoice.amount_cents,
      });
      expect(dueItem).toMatchObject({
        guardian_id: failedBoth.student.guardian_id,
        guardian_name: 'Responsável notificação (teste)',
        student_name: 'Aluno falhou (teste)',
        kind: 'due_today',
        channels: ['email', 'whatsapp'],
        due_date: failedBoth.invoice.due_date,
        amount_cents: failedBoth.invoice.amount_cents,
        invoice_status: 'pending',
      });
      expect(dueItem.guardian_phone).toMatch(/^\+55\d{10,11}$/);
    }
  });

  it('não traz nada de outra escola', async () => {
    const items = await failures(userA, schoolA.id);
    const otherInvoices = new Set(
      (await failures(painelOwner, school.id)).map((i) => i.invoice_id),
    );
    expect(items.some((i) => otherInvoices.has(i.invoice_id))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// O job send-reminders contra o banco (store de verdade, sender fake)
// ---------------------------------------------------------------------------

describe('send-reminders no banco', () => {
  const store = supabaseNotificationStore(admin);
  let jobOwner: TestUser;
  let school: School;
  let group: ClassGroup;
  const EMAIL = 'job.ntf@example.test';

  beforeAll(async () => {
    jobOwner = await createTestUser('ntf-job');
    school = await createSchool(jobOwner, 'Escola job notificações (teste)');
    schoolIds.push(school.id);
    group = await createClassGroup(jobOwner, school.id, { name: 'Job (teste)' });
  });

  const fresh = (email?: string) =>
    freshInvoice({ owner: jobOwner, school, group, name: 'Aluno job (teste)', email });

  function run(sender: FakeNotificationSender, entries: JobLogEntry[] = []) {
    return sendReminders(store, sender, {
      schoolIds: [school.id],
      log: (entry) => void entries.push(entry),
    });
  }

  it('dois jobs ao mesmo tempo: cada mensagem sai uma vez', async () => {
    const first = await fresh(EMAIL);
    const second = await fresh();
    const sender = new FakeNotificationSender();
    const summaries = await Promise.all([run(sender), run(sender), run(sender)]);

    expect(summaries.reduce((sum, s) => sum + s.changed, 0)).toBe(3);
    expect(sender.sent).toHaveLength(3);
    const firstRows = await logsOf(first.invoice.id);
    expect(firstRows.map((r) => `${r.channel}/${r.status}`)).toEqual([
      'email/sent',
      'whatsapp/sent',
    ]);
    expect((await logsOf(second.invoice.id)).map((r) => r.status)).toEqual(['sent']);
    expect(new Set(sender.sent.map((m) => m.notificationId)).size).toBe(3);

    // E rodando de novo depois, nada sai.
    expect((await run(sender)).changed).toBe(0);
    expect(sender.sent).toHaveLength(3);
  });

  it('o texto sai com os dados certos e o log não leva nenhum deles', async () => {
    const { invoice } = await fresh(EMAIL);
    const sender = new FakeNotificationSender();
    const entries: JobLogEntry[] = [];
    await run(sender, entries);
    const mine = sender.sent.filter((m) => m.channel === 'whatsapp');
    expect(mine).toHaveLength(1);
    expect(mine[0]!.text).toMatch(
      /^Oi, Responsável! Aqui é da Escola job notificações \(teste\)\. /,
    );
    expect(mine[0]!.to).toMatch(/^\+55\d{10,11}$/);

    const logged = JSON.stringify(entries);
    expect(logged).toContain(school.id);
    for (const secret of [
      mine[0]!.to,
      EMAIL,
      'Responsável',
      'Aluno job',
      'Escola job',
      'mensalidade',
    ]) {
      expect(logged).not.toContain(secret);
    }
    expect((await logsOf(invoice.id)).every((r) => r.status === 'sent')).toBe(true);
  });

  it('paga por fora: o lembrete não sai e o aviso de pago sai uma vez', async () => {
    const { invoice } = await fresh();
    const paid = await jobOwner.client.rpc('mark_invoice_paid_manual', {
      p_invoice_id: invoice.id,
    });
    expect(paid.error).toBeNull();
    const sender = new FakeNotificationSender();
    await Promise.all([run(sender), run(sender)]);
    await run(sender);
    expect((await logsOf(invoice.id)).map((r) => `${r.kind}/${r.status}`)).toEqual(['paid/sent']);
    expect(sender.sent.filter((m) => m.text.includes('Recebemos o pagamento'))).toHaveLength(1);
  });

  it('cancelada: nada sai', async () => {
    const { invoice } = await fresh();
    expect(
      (await jobOwner.client.rpc('cancel_invoice', { p_invoice_id: invoice.id })).error,
    ).toBeNull();
    await run(new FakeNotificationSender());
    expect(await logsOf(invoice.id)).toEqual([]);
  });

  it('aviso do webhook dentro do horário, e o job depois não repete', async () => {
    const { invoice } = await fresh();
    expect(
      (await jobOwner.client.rpc('mark_invoice_paid_manual', { p_invoice_id: invoice.id })).error,
    ).toBeNull();
    const sender = new FakeNotificationSender();
    const log = () => undefined;
    // 15:00 UTC = 12:00 em São Paulo (o fuso padrão da escola).
    const noon = new Date();
    noon.setUTCHours(15, 0, 0, 0);
    const result = await notifyPaid(store, sender, {
      schoolId: school.id,
      invoiceId: invoice.id,
      now: noon,
      log,
    });
    expect(result).toBe('sent');
    await run(sender);
    expect((await logsOf(invoice.id)).map((r) => r.kind)).toEqual(['paid']);
    expect(sender.sent.filter((m) => m.text.includes('Recebemos o pagamento'))).toHaveLength(1);
  });

  it('aviso do webhook fora do horário não reserva nada', async () => {
    const { invoice } = await fresh();
    expect(
      (await jobOwner.client.rpc('mark_invoice_paid_manual', { p_invoice_id: invoice.id })).error,
    ).toBeNull();
    // 05:00 UTC = 02:00 em São Paulo.
    const night = new Date();
    night.setUTCHours(5, 0, 0, 0);
    const result = await notifyPaid(store, new FakeNotificationSender(), {
      schoolId: school.id,
      invoiceId: invoice.id,
      now: night,
      log: () => undefined,
    });
    expect(result).toBe('outside_hours');
    expect(await logsOf(invoice.id)).toEqual([]);
  });

  it('envio que falha fica failed, não é repetido e aparece no painel', async () => {
    const { invoice, student } = await fresh();
    const failing = new FakeNotificationSender({ failChannels: ['whatsapp'] });
    await run(failing);
    await run(new FakeNotificationSender());
    expect((await logsOf(invoice.id)).map((r) => r.status)).toEqual(['failed']);
    const items = await failures(jobOwner, school.id);
    expect(items.map((i) => i.guardian_id)).toContain(student.guardian_id);
  });
});

// ---------------------------------------------------------------------------
// Volume
// ---------------------------------------------------------------------------

describe('volume', () => {
  it('600 linhas no log: reserva em lotes e painel em menos de 3 s', async () => {
    const owner = await createTestUser('ntf-vol');
    const school = await createSchool(owner, 'Escola volume notificações (teste)');
    schoolIds.push(school.id);
    const group = await createClassGroup(owner, school.id, { name: 'Volume (teste)' });
    const firstMonth = addMonths(month, -11);

    const students: Student[] = [];
    for (let batch = 0; batch < 5; batch++) {
      students.push(
        ...(await Promise.all(
          Array.from({ length: 10 }, (_, index) =>
            createStudent(owner, school.id, group.id, {
              p_name: `Aluno volume ${batch * 10 + index + 1} (teste)`,
            }),
          ),
        )),
      );
    }
    await consentGuardians(school.id);
    const rows = [];
    for (const student of students) {
      const plan = await adminInsertPlan(student, { start_month: firstMonth, due_day: 10 });
      for (let m = 0; m < 12; m++) {
        const ref = addMonths(firstMonth, m);
        rows.push(invoiceRow(student, plan, { reference_month: ref, due_date: lastDayOf(ref) }));
      }
    }
    const inserted = await admin.from('invoices').insert(rows).select('id');
    expect(inserted.error).toBeNull();
    const invoiceIds = (inserted.data as { id: string }[]).map((r) => r.id);
    expect(invoiceIds).toHaveLength(600);

    const items = invoiceIds.map((id) => ({
      invoice_id: id,
      kind: 'overdue_1',
      channel: 'whatsapp',
    }));
    let started = performance.now();
    const first = await claim(school.id, items.slice(0, 500) as Item[]);
    const second = await claim(school.id, items.slice(500) as Item[]);
    expect(performance.now() - started).toBeLessThan(5000);
    const claimed = [...first.claimed, ...second.claimed];
    expect(claimed).toHaveLength(600);

    for (let i = 0; i < claimed.length; i += 25) {
      await Promise.all(claimed.slice(i, i + 25).map((c) => finish(school.id, c.id, 'failed')));
    }

    started = performance.now();
    const items2 = await failures(owner, school.id);
    expect(performance.now() - started).toBeLessThan(3000);
    // Uma linha por responsável (50), com a rodada mais recente de cada um.
    expect(items2).toHaveLength(50);
    expect(new Set(items2.map((i) => i.guardian_id)).size).toBe(50);
  }, 240_000);
});
