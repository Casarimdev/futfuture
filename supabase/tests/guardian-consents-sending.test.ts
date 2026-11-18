import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  addMonths,
  admin,
  adminInsertInvoice,
  adminInsertPlan,
  cleanup,
  createClassGroup,
  createSchool,
  createStudent,
  createTestUser,
  currentMonth,
  fakePhone,
  giveGuardianConsent,
  invoiceRow,
  lastDayOf,
  type ClassGroup,
  type School,
  type TestUser,
} from './helpers';

// Tarefa 17, bloco 5: envio automático sem consentimento de WhatsApp. A linha fica 'skipped'
// (não sai), o e-mail segue, os painéis separam "ainda não autorizou" das falhas e o comunicado
// continua na página do responsável.

let owner: TestUser;
let school: School;
let group: ClassGroup;
const schoolIds: string[] = [];
const month = currentMonth();

/** Fuso `Etc/GMT±N` em que agora é `hour` horas: o comunicado criado agora sai na hora. */
function zoneWhereHourIs(hour: number): string {
  let offset = (((hour - new Date().getUTCHours()) % 24) + 24) % 24;
  if (offset > 14) offset -= 24;
  if (offset === 0) return 'Etc/GMT';
  return offset > 0 ? `Etc/GMT-${offset}` : `Etc/GMT+${-offset}`;
}

async function linkFor(guardianId: string): Promise<string> {
  const { data, error } = await admin
    .rpc('issue_guardian_link', { p_guardian_id: guardianId })
    .single<{ token: string }>();
  if (error) throw error;
  return data.token;
}

async function withInvoice(name: string, email: string | null) {
  const student = await createStudent(owner, school.id, group.id, {
    p_name: `Aluno ${name} (teste)`,
    p_guardian_name: `Responsável ${name} (teste)`,
    p_guardian_phone: fakePhone(),
    ...(email ? { p_guardian_email: email } : {}),
  });
  const plan = await adminInsertPlan(student, { start_month: addMonths(month, -1), due_day: 28 });
  const invoice = await adminInsertInvoice(
    invoiceRow(student, plan, { reference_month: month, due_date: lastDayOf(month) }),
  );
  return { student, invoice };
}

async function claim(invoiceId: string) {
  const { data, error } = await admin.rpc('claim_notifications', {
    p_school_id: school.id,
    p_items: [
      { invoice_id: invoiceId, kind: 'due_today', channel: 'whatsapp' },
      { invoice_id: invoiceId, kind: 'due_today', channel: 'email' },
    ],
  });
  if (error) throw error;
  return data as {
    claimed: { id: string; channel: string }[];
    skipped: { channel: string; reason: string }[];
  };
}

async function logOf(invoiceId: string) {
  const { data, error } = await admin
    .from('notification_log')
    .select('channel, status')
    .eq('invoice_id', invoiceId)
    .order('channel');
  if (error) throw error;
  return data;
}

async function failures() {
  const { data, error } = await owner.client.rpc('notification_failures', {
    p_school_id: school.id,
  });
  if (error) throw error;
  return (data as { items: { guardian_id: string; reason: string }[] }).items;
}

beforeAll(async () => {
  owner = await createTestUser('cons-envio');
  school = await createSchool(owner, 'Escola envio consentimento (teste)');
  schoolIds.push(school.id);
  const tz = await admin
    .from('schools')
    .update({ timezone: zoneWhereHourIs(12) })
    .eq('id', school.id);
  if (tz.error) throw tz.error;
  group = await createClassGroup(owner, school.id, { name: 'Sub-11 consentimento (teste)' });
});

afterAll(async () => {
  await cleanup(schoolIds);
});

describe('lembretes', () => {
  it('sem consentimento: o WhatsApp fica skipped e o e-mail sai; a segunda reserva não repete', async () => {
    const { invoice } = await withInvoice('SemWhats', 'sem.whats@example.test');
    const first = await claim(invoice.id);
    expect(first.claimed.map((c) => c.channel)).toEqual(['email']);
    expect(first.skipped).toEqual([
      expect.objectContaining({ channel: 'whatsapp', reason: 'no_whatsapp_consent' }),
    ]);
    expect(await logOf(invoice.id)).toEqual([
      { channel: 'email', status: 'queued' },
      { channel: 'whatsapp', status: 'skipped' },
    ]);
    const second = await claim(invoice.id);
    expect(second.claimed).toEqual([]);
    expect(second.skipped.map((s) => s.reason)).toEqual(['already_claimed', 'already_claimed']);
  });

  it('com consentimento: os dois canais saem', async () => {
    const { student, invoice } = await withInvoice('ComWhats', 'com.whats@example.test');
    await giveGuardianConsent(student.guardian_id, { whatsapp: true });
    const result = await claim(invoice.id);
    expect(result.claimed.map((c) => c.channel).sort()).toEqual(['email', 'whatsapp']);
  });

  it('a linha skipped não passa a sent nem failed', async () => {
    const { invoice } = await withInvoice('SemResultado', null);
    await claim(invoice.id);
    const { data } = await admin
      .from('notification_log')
      .select('id')
      .eq('invoice_id', invoice.id)
      .eq('status', 'skipped')
      .single<{ id: string }>();
    const finish = await admin.rpc('finish_notification', {
      p_school_id: school.id,
      p_id: data!.id,
      p_status: 'sent',
    });
    expect(finish.error).toBeNull();
    expect(await logOf(invoice.id)).toEqual([{ channel: 'whatsapp', status: 'skipped' }]);
  });
});

describe('painel "quem não recebeu"', () => {
  it('"ainda não autorizou" separado da falha; quem autoriza depois sai da lista', async () => {
    const noConsent = await withInvoice('PainelSem', null);
    await claim(noConsent.invoice.id);
    const failedOne = await withInvoice('PainelFalha', null);
    await giveGuardianConsent(failedOne.student.guardian_id, { whatsapp: true });
    const claimed = await claim(failedOne.invoice.id);
    const finish = await admin.rpc('finish_notification', {
      p_school_id: school.id,
      p_id: claimed.claimed[0]!.id,
      p_status: 'failed',
    });
    if (finish.error) throw finish.error;

    let items = await failures();
    const reasonOf = (guardianId: string) =>
      items.find((item) => item.guardian_id === guardianId)?.reason;
    expect(reasonOf(noConsent.student.guardian_id)).toBe('without_consent');
    expect(reasonOf(failedOne.student.guardian_id)).toBe('failed');

    await giveGuardianConsent(noConsent.student.guardian_id, { whatsapp: true });
    items = await failures();
    expect(reasonOf(noConsent.student.guardian_id)).toBeUndefined();
    expect(reasonOf(failedOne.student.guardian_id)).toBe('failed');
  });
});

describe('comunicados', () => {
  it('sem consentimento: skipped, não sai, aparece nos envios e na página depois do aceite', async () => {
    const without = await createStudent(owner, school.id, group.id, {
      p_name: 'Aluno comunicado sem (teste)',
      p_guardian_name: 'Responsável comunicado sem (teste)',
      p_guardian_phone: fakePhone(),
    });
    const withConsent = await createStudent(owner, school.id, group.id, {
      p_name: 'Aluno comunicado com (teste)',
      p_guardian_name: 'Responsável comunicado com (teste)',
      p_guardian_phone: fakePhone(),
    });
    await giveGuardianConsent(withConsent.guardian_id, { whatsapp: true });

    const created = await owner.client.rpc('create_announcement', {
      p_school_id: school.id,
      p_request_id: randomUUID(),
      p_title: 'Comunicado consentimento',
      p_body: 'Texto do comunicado.',
      p_class_group_ids: [group.id],
    });
    if (created.error) throw created.error;
    const id = (created.data as { id: string }).id;
    const reserved = await owner.client.rpc('claim_announcement', { p_id: id });
    if (reserved.error) throw reserved.error;
    const claimedIds = (reserved.data as { claimed: { guardian_id: string }[] }).claimed.map(
      (c) => c.guardian_id,
    );
    expect(claimedIds).toContain(withConsent.guardian_id);
    expect(claimedIds).not.toContain(without.guardian_id);

    const { data: rows } = await admin
      .from('notification_log')
      .select('status')
      .eq('announcement_id', id)
      .eq('guardian_id', without.guardian_id);
    expect(rows).toEqual([{ status: 'skipped' }]);

    const deliveries = await owner.client.rpc('announcement_deliveries', { p_id: id });
    if (deliveries.error) throw deliveries.error;
    const summary = deliveries.data as {
      not_received: { guardian_id: string }[];
      without_consent: { guardian_id: string }[];
    };
    expect(summary.without_consent.map((g) => g.guardian_id)).toContain(without.guardian_id);
    expect(summary.not_received.map((g) => g.guardian_id)).not.toContain(without.guardian_id);

    // A página mostra o comunicado depois do aceite dos termos, mesmo sem o WhatsApp.
    await giveGuardianConsent(without.guardian_id);
    const page = await admin.rpc('guardian_page_announcements', {
      p_token: await linkFor(without.guardian_id),
    });
    expect((page.data as { items: { id: string }[] }).items.map((i) => i.id)).toEqual([id]);
  });
});
