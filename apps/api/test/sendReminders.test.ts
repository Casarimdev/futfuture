import { addDays, notificationKey, type NotificationInvoiceStatus } from '@futfuture/shared';
import { describe, expect, it } from 'vitest';
import { createNotificationSender } from '../src/notifications/config';
import { FakeNotificationSender } from '../src/notifications/fakeSender';
import { paymentLinkFor } from '../src/notifications/paymentLink';
import type { JobLogEntry } from '../src/system/jobs/generateMonthlyInvoices';
import { parseJobArgs } from '../src/system/jobs/run';
import { notifyPaid, sendReminders } from '../src/system/notifications/sendReminders';
import type {
  ClaimItem,
  ClaimResult,
  NotificationCandidate,
  NotificationSchool,
  NotificationStore,
} from '../src/system/notifications/store';
import { StoreError } from '../src/system/storeError';

const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const INVOICE = '11111111-1111-4111-8111-111111111111';
const GUARDIAN = '22222222-2222-4222-8222-222222222222';
const DUE = '2026-12-10';

// Dados fictícios que não podem aparecer em log.
const GUARDIAN_NAME = 'Responsável Fictícia Souza';
const PHONE = '+5512991234567';
const EMAIL = 'responsavel.ficticia@example.test';
const STUDENT_NAME = 'Aluno Fictício Souza';
const SCHOOL_NAME = 'Escolinha Fictícia FC';

interface StoredInvoice {
  id: string;
  schoolId: string;
  status: NotificationInvoiceStatus;
  dueDate: string;
  amountCents: number;
  paidAmountCents: number | null;
  paidAt: string | null;
  guardianEmail: string | null;
}

interface StoredLog {
  id: string;
  schoolId: string;
  invoiceId: string;
  kind: string;
  channel: string;
  status: 'queued' | 'sent' | 'failed';
}

/**
 * Loja em memória com as mesmas regras da claim_notifications e da finish_notification:
 * trava por (cobrança, tipo, canal), lembrete só em aberta, `paid` só em paga, e-mail só com
 * e-mail, resultado só a partir de queued.
 */
class MemoryNotificationStore implements NotificationStore {
  logs: StoredLog[] = [];
  failLoad = new Set<string>();
  seq = 0;

  constructor(
    readonly schools: NotificationSchool[],
    readonly invoices: StoredInvoice[],
  ) {}

  async listSchools(ids: readonly string[] | null) {
    return this.schools.filter((s) => ids === null || ids.includes(s.id));
  }

  async loadCandidates(
    schoolId: string,
    options: { today: string; paidSince: Date; invoiceIds?: readonly string[] },
  ): Promise<NotificationCandidate[]> {
    if (this.failLoad.has(schoolId)) throw new StoreError('57014');
    return this.invoices
      .filter((i) => i.schoolId === schoolId)
      .filter((i) => !options.invoiceIds || options.invoiceIds.includes(i.id))
      .filter((i) =>
        i.status === 'pending' || i.status === 'overdue'
          ? i.dueDate >= addDays(options.today, -21)
          : (i.status === 'paid' || i.status === 'paid_manual') &&
            i.paidAt !== null &&
            Date.parse(i.paidAt) >= options.paidSince.getTime(),
      )
      .map((i) => ({
        id: i.id,
        status: i.status,
        dueDate: i.dueDate,
        amountCents: i.amountCents,
        paidAmountCents: i.paidAmountCents,
        paidAt: i.paidAt,
        studentName: STUDENT_NAME,
        guardianId: GUARDIAN,
        guardianName: GUARDIAN_NAME,
        guardianPhone: PHONE,
        guardianEmail: i.guardianEmail,
        logged: new Set(
          this.logs
            .filter((l) => l.invoiceId === i.id)
            .map((l) => notificationKey(l.kind as never, l.channel as never)),
        ),
      }));
  }

  async claim(schoolId: string, items: readonly ClaimItem[]): Promise<ClaimResult> {
    const result: ClaimResult = { claimed: [], skipped: [] };
    for (const item of items) {
      const invoice = this.invoices.find((i) => i.id === item.invoiceId && i.schoolId === schoolId);
      const open = invoice?.status === 'pending' || invoice?.status === 'overdue';
      const paid = invoice?.status === 'paid' || invoice?.status === 'paid_manual';
      let reason: string | null = null;
      if (!invoice) reason = 'invoice_not_found';
      else if (item.kind === 'paid' && !paid) reason = 'invoice_not_paid';
      else if (item.kind !== 'paid' && !open) reason = 'invoice_not_open';
      else if (item.channel === 'email' && !invoice.guardianEmail) reason = 'no_email';
      else if (
        this.logs.some(
          (l) =>
            l.invoiceId === item.invoiceId && l.kind === item.kind && l.channel === item.channel,
        )
      )
        reason = 'already_claimed';
      if (reason) {
        result.skipped.push({ ...item, reason });
        continue;
      }
      const id = `log-${++this.seq}`;
      this.logs.push({ id, schoolId, ...item, status: 'queued' });
      result.claimed.push({ ...item, id, guardianId: GUARDIAN });
    }
    return result;
  }

  async finish(schoolId: string, id: string, status: 'sent' | 'failed') {
    const log = this.logs.find((l) => l.id === id && l.schoolId === schoolId);
    if (!log || log.status !== 'queued') return false;
    log.status = status;
    return true;
  }
}

function invoice(overrides: Partial<StoredInvoice> = {}): StoredInvoice {
  return {
    id: INVOICE,
    schoolId: A,
    status: 'pending',
    dueDate: DUE,
    amountCents: 15000,
    paidAmountCents: null,
    paidAt: null,
    guardianEmail: null,
    ...overrides,
  };
}

function setup(invoices: StoredInvoice[] = [invoice()]) {
  const store = new MemoryNotificationStore(
    [
      { id: A, name: SCHOOL_NAME, timezone: 'America/Sao_Paulo' },
      { id: B, name: 'Outra Escola Fictícia', timezone: 'America/Sao_Paulo' },
    ],
    invoices,
  );
  const sender = new FakeNotificationSender();
  const entries: JobLogEntry[] = [];
  return { store, sender, entries, log: (entry: JobLogEntry) => void entries.push(entry) };
}

/** 09:00 em São Paulo do dia `date`. */
function at(date: string, time = '12:00'): Date {
  return new Date(`${date}T${time}:00Z`);
}

describe('send-reminders: o mesmo job rodando todo dia', () => {
  it('uma cobrança gera exatamente os lembretes previstos, um de cada, no seu dia', async () => {
    const { store, sender, log } = setup();
    const days: string[] = [];
    for (let day = addDays(DUE, -10); day <= addDays(DUE, 30); day = addDays(day, 1)) {
      const before = sender.sent.length;
      await sendReminders(store, sender, { now: at(day), log });
      // Segunda rodada no mesmo dia: nada sai de novo.
      await sendReminders(store, sender, { now: at(day, '15:00'), log });
      if (sender.sent.length > before) days.push(day);
    }
    expect(store.logs.map((l) => `${l.kind}/${l.channel}/${l.status}`)).toEqual([
      'invoice_created/whatsapp/sent',
      'reminder_before/whatsapp/sent',
      'due_today/whatsapp/sent',
      'overdue_1/whatsapp/sent',
      'overdue_7/whatsapp/sent',
      'overdue_15/whatsapp/sent',
    ]);
    expect(days).toEqual([
      '2026-11-30',
      '2026-12-07',
      '2026-12-10',
      '2026-12-11',
      '2026-12-17',
      '2026-12-25',
    ]);
    expect(sender.sent.every((m) => m.to === PHONE && m.channel === 'whatsapp')).toBe(true);
    expect(sender.sent[2]?.text).toBe(
      'Oi, Responsável! Aqui é da Escolinha Fictícia FC. A mensalidade de dezembro de Aluno vence hoje, no valor de R$\u00a0150,00. Se já pagou, pode desconsiderar. Qualquer dúvida, é só falar.',
    );
  });

  it('dois jobs ao mesmo tempo não mandam a mesma mensagem duas vezes', async () => {
    const { store, sender, log } = setup();
    await Promise.all([
      sendReminders(store, sender, { now: at(DUE), log }),
      sendReminders(store, sender, { now: at(DUE), log }),
    ]);
    expect(sender.sent).toHaveLength(1);
    expect(store.logs).toHaveLength(1);
  });

  it('com e-mail, sai pelos dois canais, com assunto no e-mail', async () => {
    const { store, sender, log } = setup([invoice({ guardianEmail: EMAIL })]);
    await sendReminders(store, sender, { now: at(DUE), log });
    expect(sender.sent.map((m) => [m.channel, m.to, m.subject])).toEqual([
      ['email', EMAIL, 'A mensalidade de dezembro vence hoje'],
      ['whatsapp', PHONE, undefined],
    ]);
  });

  it('pagamento confirmado interrompe os lembretes e manda o aviso uma vez', async () => {
    const stored = invoice();
    const { store, sender, log } = setup([stored]);
    await sendReminders(store, sender, { now: at(DUE), log });
    Object.assign(stored, {
      status: 'paid',
      paidAmountCents: 15000,
      paidAt: at(addDays(DUE, 1)).toISOString(),
    });
    for (let day = addDays(DUE, 1); day <= addDays(DUE, 30); day = addDays(day, 1)) {
      await sendReminders(store, sender, { now: at(day), log });
    }
    expect(store.logs.map((l) => l.kind)).toEqual(['due_today', 'paid']);
    expect(sender.sent[1]?.text).toContain('Recebemos o pagamento da mensalidade de dezembro');
  });

  it('pago por fora também interrompe e avisa', async () => {
    const stored = invoice();
    const { store, sender, log } = setup([stored]);
    await sendReminders(store, sender, { now: at(addDays(DUE, -3)), log });
    Object.assign(stored, {
      status: 'paid_manual',
      paidAmountCents: 15000,
      paidAt: at(addDays(DUE, -2)).toISOString(),
    });
    for (let day = addDays(DUE, -2); day <= addDays(DUE, 30); day = addDays(day, 1)) {
      await sendReminders(store, sender, { now: at(day), log });
    }
    expect(store.logs.map((l) => l.kind)).toEqual(['reminder_before', 'paid']);
  });

  it('cancelada interrompe sem aviso', async () => {
    const stored = invoice();
    const { store, sender, log } = setup([stored]);
    await sendReminders(store, sender, { now: at(addDays(DUE, -3)), log });
    stored.status = 'cancelled';
    for (let day = addDays(DUE, -2); day <= addDays(DUE, 30); day = addDays(day, 1)) {
      await sendReminders(store, sender, { now: at(day), log });
    }
    expect(store.logs.map((l) => l.kind)).toEqual(['reminder_before']);
    expect(sender.sent).toHaveLength(1);
  });

  it('baixa desfeita volta a receber o que falta, sem repetir o que já saiu', async () => {
    const stored = invoice();
    const { store, sender, log } = setup([stored]);
    await sendReminders(store, sender, { now: at(DUE), log });
    // Pago por fora no dia 1, desfeito no dia 8.
    Object.assign(stored, {
      status: 'paid_manual',
      paidAmountCents: 15000,
      paidAt: at(addDays(DUE, 1)).toISOString(),
    });
    for (let day = addDays(DUE, 1); day < addDays(DUE, 8); day = addDays(day, 1)) {
      await sendReminders(store, sender, { now: at(day), log });
    }
    Object.assign(stored, { status: 'overdue', paidAmountCents: null, paidAt: null });
    for (let day = addDays(DUE, 8); day <= addDays(DUE, 30); day = addDays(day, 1)) {
      await sendReminders(store, sender, { now: at(day), log });
    }
    expect(store.logs.map((l) => l.kind)).toEqual(['due_today', 'paid', 'overdue_7', 'overdue_15']);
  });

  it('envio que falha fica failed e não é repetido', async () => {
    const { store, log } = setup([invoice({ guardianEmail: EMAIL })]);
    const sender = new FakeNotificationSender({ failChannels: ['whatsapp'] });
    const first = await sendReminders(store, sender, { now: at(DUE), log });
    await sendReminders(store, sender, { now: at(DUE, '15:00'), log });
    expect(first).toMatchObject({ changed: 1, refused: 1 });
    expect(store.logs.map((l) => `${l.channel}/${l.status}`)).toEqual([
      'email/sent',
      'whatsapp/failed',
    ]);
    expect(sender.sent).toHaveLength(1);
  });

  it('dias contados no fuso da escola: 23h30 em São Paulo ainda é o dia do vencimento', async () => {
    const { store, sender, log } = setup();
    await sendReminders(store, sender, { now: new Date('2026-12-11T02:30:00Z'), log });
    expect(store.logs.map((l) => l.kind)).toEqual(['due_today']);
  });

  it('cobrança de outra escola não entra', async () => {
    const { store, sender, log } = setup([invoice({ schoolId: B })]);
    await sendReminders(store, sender, { now: at(DUE), schoolIds: [A], log });
    expect(sender.sent).toEqual([]);
  });

  it('escola com erro não impede as outras', async () => {
    const { store, sender, log, entries } = setup([
      invoice(),
      invoice({ id: '33333333-3333-4333-8333-333333333333', schoolId: B }),
    ]);
    store.failLoad.add(A);
    const summary = await sendReminders(store, sender, { now: at(DUE), log });
    expect(summary).toMatchObject({ schools: 2, schoolsFailed: 1, changed: 1 });
    expect(entries).toContainEqual({ job: 'send-reminders', school_id: A, error: '57014' });
  });

  it('acima do limite por rodada, o resto fica para a próxima', async () => {
    const invoices = Array.from({ length: 3 }, (_, i) =>
      invoice({ id: `4444444${i}-4444-4444-8444-444444444444` }),
    );
    const { store, sender, log, entries } = setup(invoices);
    await sendReminders(store, sender, { now: at(DUE), log, perRun: 2 });
    expect(sender.sent).toHaveLength(2);
    expect(entries).toContainEqual(expect.objectContaining({ school_id: A, more: 1 }));
    await sendReminders(store, sender, { now: at(DUE, '15:00'), log, perRun: 2 });
    expect(sender.sent).toHaveLength(3);
  });
});

describe('link de pagamento', () => {
  it('hoje paymentLinkFor devolve null e a mensagem sai sem link', async () => {
    expect(
      await paymentLinkFor({ schoolId: A, guardianId: GUARDIAN, invoiceId: INVOICE }),
    ).toBeNull();
    const { store, sender, log } = setup();
    await sendReminders(store, sender, { now: at(DUE), log });
    expect(sender.sent[0]?.text).not.toMatch(/https?:/);
    expect(sender.sent[0]?.text.endsWith('Qualquer dúvida, é só falar.')).toBe(true);
  });

  it('com link (tarefa 17), o link vai no fim do lembrete e recebe os ids certos', async () => {
    const { store, sender, log } = setup();
    const calls: unknown[] = [];
    await sendReminders(store, sender, {
      now: at(DUE),
      log,
      paymentLink: async (input) => {
        calls.push(input);
        return 'https://futfuture.example/r/token-ficticio';
      },
    });
    expect(calls).toEqual([{ schoolId: A, guardianId: GUARDIAN, invoiceId: INVOICE }]);
    expect(
      sender.sent[0]?.text.endsWith('acesse: https://futfuture.example/r/token-ficticio'),
    ).toBe(true);
  });
});

describe('log sem dado pessoal', () => {
  it('nenhuma linha leva nome, telefone, e-mail, link ou texto', async () => {
    const stored = invoice({ guardianEmail: EMAIL });
    const { store, log, entries } = setup([stored]);
    const sender = new FakeNotificationSender({ failChannels: ['email'] });
    await sendReminders(store, sender, {
      now: at(DUE),
      log,
      paymentLink: async () => 'https://futfuture.example/r/token-ficticio',
    });
    const text = JSON.stringify(entries);
    for (const secret of [
      GUARDIAN_NAME,
      'Responsável',
      PHONE,
      PHONE.slice(1),
      EMAIL,
      STUDENT_NAME,
      SCHOOL_NAME,
      'token-ficticio',
      'mensalidade',
    ]) {
      expect(text).not.toContain(secret);
    }
    expect(entries).toContainEqual(
      expect.objectContaining({ channel: 'email', code: 'fake_failure' }),
    );
  });
});

describe('aviso de pago na hora (webhook)', () => {
  function paidSetup() {
    return setup([
      invoice({ status: 'paid', paidAmountCents: 15000, paidAt: at(DUE).toISOString() }),
    ]);
  }

  it('entre 08:00 e 21:00 no fuso da escola manda na hora', async () => {
    const { store, sender, log } = paidSetup();
    // 12:00 UTC = 09:00 em São Paulo.
    expect(
      await notifyPaid(store, sender, { schoolId: A, invoiceId: INVOICE, now: at(DUE), log }),
    ).toBe('sent');
    expect(store.logs.map((l) => l.kind)).toEqual(['paid']);
  });

  it('fora do horário não reserva nada; o job seguinte manda', async () => {
    const { store, sender, log } = paidSetup();
    // 01:00 UTC do dia 11 = 22:00 do dia 10 em São Paulo.
    const night = new Date('2026-12-11T01:00:00Z');
    expect(
      await notifyPaid(store, sender, { schoolId: A, invoiceId: INVOICE, now: night, log }),
    ).toBe('outside_hours');
    expect(store.logs).toEqual([]);

    await sendReminders(store, sender, { now: at(addDays(DUE, 1)), log });
    expect(store.logs.map((l) => l.kind)).toEqual(['paid']);
    expect(sender.sent).toHaveLength(1);
  });

  it('só o aviso de pago daquela cobrança, nunca um lembrete', async () => {
    const other = invoice({ id: '55555555-5555-4555-8555-555555555555' });
    const { store, sender, log } = setup([
      invoice({ status: 'paid', paidAmountCents: 15000, paidAt: at(DUE).toISOString() }),
      other,
    ]);
    await notifyPaid(store, sender, { schoolId: A, invoiceId: INVOICE, now: at(DUE), log });
    await notifyPaid(store, sender, { schoolId: A, invoiceId: other.id, now: at(DUE), log });
    expect(store.logs.map((l) => `${l.invoiceId}/${l.kind}`)).toEqual([`${INVOICE}/paid`]);
  });

  it('o aviso repetido (webhook e depois o job) sai uma vez', async () => {
    const { store, sender, log } = paidSetup();
    await notifyPaid(store, sender, { schoolId: A, invoiceId: INVOICE, now: at(DUE), log });
    await sendReminders(store, sender, { now: at(DUE, '15:00'), log });
    expect(sender.sent).toHaveLength(1);
  });
});

describe('configuração', () => {
  it('só aceita o fake, e nunca em produção', () => {
    expect(() => createNotificationSender({})).toThrow(/NOTIFICATION_SENDER/);
    expect(() => createNotificationSender({ NOTIFICATION_SENDER: 'twilio' })).toThrow(
      /NOTIFICATION_SENDER/,
    );
    expect(() =>
      createNotificationSender({ NOTIFICATION_SENDER: 'fake', NODE_ENV: 'production' }),
    ).toThrow(/produção/);
    expect(createNotificationSender({ NOTIFICATION_SENDER: 'fake' }).name).toBe('fake');
  });

  it('NOTIFICATION_FAKE_FAIL faz o fake falhar no canal', async () => {
    const sender = createNotificationSender({
      NOTIFICATION_SENDER: 'fake',
      NOTIFICATION_FAKE_FAIL: 'email',
    });
    const message = { to: EMAIL, text: 'x', notificationId: 'n' };
    await expect(sender.send({ ...message, channel: 'email' })).rejects.toThrow('fake_failure');
    await expect(sender.send({ ...message, channel: 'whatsapp' })).resolves.toBeUndefined();
    expect(() =>
      createNotificationSender({ NOTIFICATION_SENDER: 'fake', NOTIFICATION_FAKE_FAIL: 'sms' }),
    ).toThrow(/NOTIFICATION_FAKE_FAIL/);
  });

  it('o comando aceita send-reminders', () => {
    expect(parseJobArgs(['send-reminders', '--all'])).toEqual({
      job: 'send-reminders',
      schoolIds: null,
    });
    expect(parseJobArgs(['send-reminders', '--school', A])).toEqual({
      job: 'send-reminders',
      schoolIds: [A],
    });
  });
});
