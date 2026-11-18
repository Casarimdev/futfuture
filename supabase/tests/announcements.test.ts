import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SENDING_TIME_CASES } from '../../packages/shared/test/fixtures/sendingTimeCases';
import {
  CHECK_VIOLATION,
  PERMISSION_DENIED,
  addMember,
  addMonths,
  admin,
  adminInsertInvoice,
  adminInsertPlan,
  anonClient,
  cleanup,
  createClassGroup,
  createSchool,
  consentGuardians,
  createStudent,
  giveGuardianConsent,
  createTestUser,
  currentMonth,
  fakePhone,
  importRow,
  importStudents,
  invoiceRow,
  lastDayOf,
  type ClassGroup,
  type School,
  type Student,
  type TestUser,
} from './helpers';

// Tarefa 16: comunicados (announcements), a trava "o mesmo comunicado não chega duas vezes ao
// mesmo responsável" (claim_announcement + notification_log_announcement_once), cancelar o
// agendado, o resultado do envio e o resumo dos envios, contra o banco de dev.
// A: owner da escola A. E: admin da escola A. C: coach da escola A. B: owner da escola B.
// S: owner da escola S, num fuso em que agora é madrugada (o comunicado fica agendado).

const NOT_FOUND = 'P0002';
const ROCKET = String.fromCodePoint(0x1f680); // 2 unidades no JavaScript, 1 letra no Postgres

let userA: TestUser;
let userB: TestUser;
let userC: TestUser;
let userE: TestUser;
let userS: TestUser;
let schoolA: School;
let schoolB: School;
let schoolS: School;
let g1: ClassGroup;
let g2: ClassGroup;
let g3: ClassGroup;
let gEmpty: ClassGroup;
let gArchived: ClassGroup;
let groupB: ClassGroup;
let groupS: ClassGroup;
const schoolIds: string[] = [];
/** Fuso da escola S (madrugada agora), calculado uma vez no início. */
let zoneS: string;

type Status = 'scheduled' | 'sent' | 'cancelled';
type Channel = 'whatsapp' | 'email';

interface AnnouncementRow {
  id: string;
  created_at: string;
  school_id: string;
  request_id: string;
  title: string;
  body: string;
  class_group_ids: string[];
  created_by: string | null;
  send_at: string;
  status: Status;
  sent_at: string | null;
  cancelled_at: string | null;
  cancelled_by: string | null;
}

interface Created {
  id: string;
  status: Status;
  send_at: string;
  duplicate: boolean;
}

interface ClaimedDelivery {
  id: string;
  guardian_id: string;
  channel: Channel;
  class_group_ids: string[];
}

interface ClaimResult {
  status: Status;
  claimed: ClaimedDelivery[];
}

interface LogRow {
  id: string;
  school_id: string;
  invoice_id: string | null;
  announcement_id: string | null;
  guardian_id: string;
  kind: string;
  channel: Channel;
  status: 'queued' | 'sent' | 'failed';
}

interface Deliveries {
  total: number;
  reached: number;
  in_flight: number;
  not_received: { guardian_id: string; name: string; phone: string }[];
}

/**
 * Fuso `Etc/GMT±N` em que agora é `hour` horas (o Postgres e o Intl aceitam). Usado na criação
 * da escola, antes dos alunos: as matrículas nascem com o "hoje" desse fuso.
 */
function zoneWhereHourIs(hour: number): string {
  let offset = (((hour - new Date().getUTCHours()) % 24) + 24) % 24;
  if (offset > 14) offset -= 24;
  if (offset === 0) return 'Etc/GMT';
  // Nos nomes Etc, o sinal é invertido: Etc/GMT-3 é UTC+3.
  return offset > 0 ? `Etc/GMT-${offset}` : `Etc/GMT+${-offset}`;
}

async function setTimezone(school: School, timeZone: string): Promise<void> {
  const { error } = await admin.from('schools').update({ timezone: timeZone }).eq('id', school.id);
  if (error) throw error;
}

function callCreate(user: TestUser, schoolId: string, overrides: Record<string, unknown> = {}) {
  return user.client.rpc('create_announcement', {
    p_school_id: schoolId,
    p_request_id: randomUUID(),
    p_title: 'Treino de sábado (teste)',
    p_body: 'Texto do comunicado fictício.\n\nSegunda linha (teste).',
    p_class_group_ids: [],
    ...overrides,
  });
}

async function create(
  user: TestUser,
  schoolId: string,
  overrides: Record<string, unknown> = {},
): Promise<Created> {
  const { data, error } = await callCreate(user, schoolId, overrides);
  if (error) throw error;
  return data as Created;
}

async function claimAs(client: TestUser['client'], id: string): Promise<ClaimResult> {
  const { data, error } = await client.rpc('claim_announcement', { p_id: id });
  if (error) throw error;
  return data as ClaimResult;
}

async function finishAs(client: TestUser['client'], id: string, status: string): Promise<boolean> {
  const { data, error } = await client.rpc('finish_announcement_delivery', {
    p_id: id,
    p_status: status,
  });
  if (error) throw error;
  return data as boolean;
}

async function adminGetAnnouncement(id: string): Promise<AnnouncementRow | null> {
  const { data, error } = await admin.from('announcements').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  return data as AnnouncementRow | null;
}

async function adminCountByRequest(schoolId: string, requestId: string): Promise<number> {
  const { count, error } = await admin
    .from('announcements')
    .select('id', { count: 'exact', head: true })
    .eq('school_id', schoolId)
    .eq('request_id', requestId);
  if (error) throw error;
  return count ?? 0;
}

async function logsOf(announcementId: string): Promise<LogRow[]> {
  const { data, error } = await admin
    .from('notification_log')
    .select('*')
    .eq('announcement_id', announcementId)
    .order('guardian_id')
    .order('channel');
  if (error) throw error;
  return data as LogRow[];
}

async function deliveriesAs(user: TestUser, id: string): Promise<Deliveries> {
  const { data, error } = await user.client.rpc('announcement_deliveries', { p_id: id });
  if (error) throw error;
  return data as Deliveries;
}

function key(row: { guardian_id: string; channel: string }): string {
  return `${row.guardian_id}/${row.channel}`;
}

// Responsáveis da escola A:
//   G1 (com e-mail): dois filhos na g1.
//   G2 (sem e-mail): um filho na g1 e outro na g2.
//   G3: um filho só na g3 (turma não escolhida).
//   G4: filho inativo (estava na g1).
//   G5: filho que saiu da g1 hoje (matrícula encerrada), ainda ativo.
//   G6: filho sem turma.
const phones = {
  g1: fakePhone(),
  g2: fakePhone(),
  g3: fakePhone(),
  g4: fakePhone(),
  g5: fakePhone(),
  g6: fakePhone(),
};
const guardian: Record<keyof typeof phones, string> = {
  g1: '',
  g2: '',
  g3: '',
  g4: '',
  g5: '',
  g6: '',
};

async function kid(
  classGroup: ClassGroup | null,
  phoneKey: keyof typeof phones,
  name: string,
  extra: Record<string, unknown> = {},
): Promise<Student> {
  const student = await createStudent(userA, schoolA.id, classGroup?.id ?? '', {
    p_name: `${name} (teste)`,
    p_guardian_name: `Responsável ${phoneKey.toUpperCase()} comunicado (teste)`,
    p_guardian_phone: phones[phoneKey],
    p_class_group_id: classGroup?.id ?? null,
    ...extra,
  });
  guardian[phoneKey] = student.guardian_id;
  await consentGuardians(schoolA.id);
  return student;
}

beforeAll(async () => {
  [userA, userB, userC, userE, userS] = await Promise.all([
    createTestUser('ann-a'),
    createTestUser('ann-b'),
    createTestUser('ann-c'),
    createTestUser('ann-e'),
    createTestUser('ann-s'),
  ]);
  schoolA = await createSchool(userA, 'Escola comunicados A (teste)');
  schoolIds.push(schoolA.id);
  schoolB = await createSchool(userB, 'Escola comunicados B (teste)');
  schoolIds.push(schoolB.id);
  schoolS = await createSchool(userS, 'Escola comunicados S (teste)');
  schoolIds.push(schoolS.id);
  // A e B: meio-dia (sai na hora). S: 3 da manhã (fica para as 08:00).
  await setTimezone(schoolA, zoneWhereHourIs(12));
  await setTimezone(schoolB, zoneWhereHourIs(12));
  zoneS = zoneWhereHourIs(3);
  await setTimezone(schoolS, zoneS);
  await addMember(userA, schoolA.id, userC, 'coach');
  await addMember(userA, schoolA.id, userE, 'admin');

  g1 = await createClassGroup(userA, schoolA.id, { name: 'Sub-11 comunicados (teste)' });
  g2 = await createClassGroup(userA, schoolA.id, { name: 'Sub-13 comunicados (teste)' });
  g3 = await createClassGroup(userA, schoolA.id, { name: 'Sub-15 comunicados (teste)' });
  gEmpty = await createClassGroup(userA, schoolA.id, { name: 'Turma vazia comunicados (teste)' });
  gArchived = await createClassGroup(userA, schoolA.id, { name: 'Arquivada comunicados (teste)' });
  groupB = await createClassGroup(userB, schoolB.id, { name: 'Sub-11 comunicados B (teste)' });
  groupS = await createClassGroup(userS, schoolS.id, { name: 'Sub-11 comunicados S (teste)' });

  await kid(g1, 'g1', 'Aluno G1 um', { p_guardian_email: 'g1.comunicado@example.test' });
  await kid(g1, 'g1', 'Aluno G1 dois');
  await kid(g1, 'g2', 'Aluno G2 um');
  await kid(g2, 'g2', 'Aluno G2 dois');
  await kid(g3, 'g3', 'Aluno G3');
  const inactive = await kid(g1, 'g4', 'Aluno G4 inativo');
  const leaving = await kid(g1, 'g5', 'Aluno G5 saiu');
  await kid(null, 'g6', 'Aluno G6 sem turma');

  const deactivated = await userA.client.rpc('deactivate_student', {
    p_student_id: inactive.id,
    p_cancel_open_invoices: false,
  });
  if (deactivated.error) throw deactivated.error;
  const removed = await userA.client.rpc('remove_student_from_class_group', {
    p_student_id: leaving.id,
    p_class_group_id: g1.id,
  });
  if (removed.error) throw removed.error;

  const archived = await userA.client.rpc('archive_class_group', {
    p_class_group_id: gArchived.id,
  });
  if (archived.error) throw archived.error;

  await createStudent(userB, schoolB.id, groupB.id, { p_name: 'Aluno B comunicado (teste)' });
  await createStudent(userS, schoolS.id, groupS.id, { p_name: 'Aluno S comunicado (teste)' });
  // Tarefa 17: o WhatsApp automático só sai com consentimento; estes testes esperam o envio.
  await Promise.all([schoolA, schoolB, schoolS].map((school) => consentGuardians(school.id)));
});

afterAll(async () => {
  await cleanup(schoolIds);
});

// ---------------------------------------------------------------------------
// Horário de envio: os mesmos casos de shared (nextSendingTime)
// ---------------------------------------------------------------------------

describe('announcement_send_at: mesma regra do shared', () => {
  for (const c of SENDING_TIME_CASES) {
    it(c.label, async () => {
      const { data, error } = await admin.rpc('announcement_send_at', {
        p_timezone: c.timeZone,
        p_now: c.now,
      });
      expect(error).toBeNull();
      expect(new Date(data as string).toISOString()).toBe(c.expected);
    });
  }
});

// ---------------------------------------------------------------------------
// Isolamento e acesso
// ---------------------------------------------------------------------------

describe('isolamento e papéis', () => {
  let sent: Created;
  let scheduled: Created;
  let cancelled: Created;
  let sentRow: AnnouncementRow;
  let delivery: ClaimedDelivery;

  beforeAll(async () => {
    sent = await create(userA, schoolA.id, { p_class_group_ids: [g1.id] });
    const claimed = await claimAs(userA.client, sent.id);
    [delivery] = claimed.claimed as [ClaimedDelivery];
    sentRow = (await adminGetAnnouncement(sent.id))!;
    scheduled = await create(userA, schoolA.id, { p_class_group_ids: [g2.id] });
    cancelled = await create(userE, schoolA.id, { p_class_group_ids: [g2.id] });
    const { error } = await userE.client.rpc('cancel_announcement', { p_id: cancelled.id });
    if (error) throw error;
  });

  it('dono e admin leem todos os comunicados da escola', async () => {
    for (const user of [userA, userE]) {
      const { data, error } = await user.client
        .from('announcements')
        .select('id, status')
        .in('id', [sent.id, scheduled.id, cancelled.id])
        .order('id');
      expect(error).toBeNull();
      expect(data).toHaveLength(3);
    }
  });

  it('o treinador lê só o enviado, com título, texto, turmas e datas', async () => {
    const { data, error } = await userC.client
      .from('announcements')
      .select('id, title, body, class_group_ids, sent_at, status')
      .in('id', [sent.id, scheduled.id, cancelled.id]);
    expect(error).toBeNull();
    expect(data).toEqual([
      {
        id: sent.id,
        title: sentRow.title,
        body: sentRow.body,
        class_group_ids: [g1.id],
        sent_at: sentRow.sent_at,
        status: 'sent',
      },
    ]);
  });

  it('o dono de outra escola não lê nada; sem login, 42501', async () => {
    const read = await userB.client
      .from('announcements')
      .select('id')
      .in('id', [sent.id, scheduled.id, cancelled.id]);
    expect(read.error).toBeNull();
    expect(read.data).toEqual([]);
    const anon = await anonClient().from('announcements').select('id');
    expect(anon.error?.code).toBe(PERMISSION_DENIED);
  });

  it('ninguém do app insere, altera ou apaga direto (nem o dono)', async () => {
    for (const user of [userA, userE, userC, userB]) {
      const insert = await user.client.from('announcements').insert({
        school_id: schoolA.id,
        request_id: randomUUID(),
        title: 'Direto (teste)',
        body: 'Direto (teste).',
        send_at: new Date().toISOString(),
      });
      expect(insert.error?.code).toBe(PERMISSION_DENIED);
      const update = await user.client
        .from('announcements')
        .update({ title: 'Mudou (teste)' })
        .eq('id', sent.id);
      expect(update.error?.code).toBe(PERMISSION_DENIED);
      const remove = await user.client.from('announcements').delete().eq('id', sent.id);
      expect(remove.error?.code).toBe(PERMISSION_DENIED);
    }
    expect(await adminGetAnnouncement(sent.id)).toEqual(sentRow);
  });

  it('o treinador, o dono de outra escola e quem está sem login não criam', async () => {
    for (const client of [userC.client, userB.client, anonClient()]) {
      const requestId = randomUUID();
      const { error } = await client.rpc('create_announcement', {
        p_school_id: schoolA.id,
        p_request_id: requestId,
        p_title: 'Não pode (teste)',
        p_body: 'Não pode (teste).',
        p_class_group_ids: [],
      });
      expect(error?.code).toBe(PERMISSION_DENIED);
      expect(await adminCountByRequest(schoolA.id, requestId)).toBe(0);
    }
  });

  it('cancelar: o treinador recebe 42501, outra escola "não encontrado"', async () => {
    const coach = await userC.client.rpc('cancel_announcement', { p_id: scheduled.id });
    expect(coach.error?.code).toBe(PERMISSION_DENIED);
    const other = await userB.client.rpc('cancel_announcement', { p_id: scheduled.id });
    expect(other.error?.code).toBe(NOT_FOUND);
    expect(other.error?.hint).toBe('announcement_not_found');
    const anon = await anonClient().rpc('cancel_announcement', { p_id: scheduled.id });
    expect(anon.error?.code).toBe(PERMISSION_DENIED);
    expect((await adminGetAnnouncement(scheduled.id))?.status).toBe('scheduled');
  });

  it('reservar: o treinador recebe 42501, outra escola "não encontrado"', async () => {
    const coach = await userC.client.rpc('claim_announcement', { p_id: scheduled.id });
    expect(coach.error?.code).toBe(PERMISSION_DENIED);
    const other = await userB.client.rpc('claim_announcement', { p_id: scheduled.id });
    expect(other.error?.code).toBe(NOT_FOUND);
    const anon = await anonClient().rpc('claim_announcement', { p_id: scheduled.id });
    expect(anon.error?.code).toBe(PERMISSION_DENIED);
    expect((await adminGetAnnouncement(scheduled.id))?.status).toBe('scheduled');
    expect(await logsOf(scheduled.id)).toEqual([]);
  });

  it('announcement_recipients direto: 42501 para o treinador, outra escola e o próprio dono', async () => {
    for (const client of [userC.client, userB.client, userA.client, anonClient()]) {
      const { data, error } = await client.rpc('announcement_recipients', {
        p_school_id: schoolA.id,
        p_class_group_ids: [g1.id],
        p_day: new Date().toISOString().slice(0, 10),
      });
      expect(error?.code).toBe(PERMISSION_DENIED);
      expect(data).toBeNull();
    }
  });

  it('prévia: dono e admin contam; treinador, outra escola e sem login recebem 42501', async () => {
    for (const user of [userA, userE]) {
      const { data, error } = await user.client.rpc('announcement_recipient_count', {
        p_school_id: schoolA.id,
        p_class_group_ids: [g1.id, g2.id],
      });
      expect(error).toBeNull();
      expect(data).toBe(2);
    }
    for (const client of [userC.client, userB.client, anonClient()]) {
      const { data, error } = await client.rpc('announcement_recipient_count', {
        p_school_id: schoolA.id,
        p_class_group_ids: [g1.id],
      });
      expect(error?.code).toBe(PERMISSION_DENIED);
      expect(data).toBeNull();
    }
  });

  it('a prévia com turma de outra escola não conta ninguém de lá', async () => {
    const { data, error } = await userA.client.rpc('announcement_recipient_count', {
      p_school_id: schoolA.id,
      p_class_group_ids: [groupB.id],
    });
    expect(error).toBeNull();
    expect(data).toBe(0);
  });

  it('linhas do envio: dono e admin leem; treinador e outra escola não', async () => {
    for (const user of [userA, userE]) {
      const read = await user.client
        .from('notification_log')
        .select('id')
        .eq('announcement_id', sent.id);
      expect(read.data?.length).toBeGreaterThan(0);
    }
    for (const user of [userC, userB]) {
      const read = await user.client
        .from('notification_log')
        .select('id')
        .eq('announcement_id', sent.id);
      expect(read.error).toBeNull();
      expect(read.data).toEqual([]);
    }
  });

  it('resumo dos envios: treinador e sem login 42501; outra escola "não encontrado"', async () => {
    for (const client of [userC.client, anonClient()]) {
      const res = await client.rpc('announcement_deliveries', { p_id: sent.id });
      expect(res.error?.code).toBe(PERMISSION_DENIED);
    }
    const other = await userB.client.rpc('announcement_deliveries', { p_id: sent.id });
    expect(other.error?.code).toBe(NOT_FOUND);
  });

  it('resultado do envio: treinador e outra escola recebem 42501 e a linha não muda', async () => {
    for (const client of [userC.client, userB.client, anonClient()]) {
      const res = await client.rpc('finish_announcement_delivery', {
        p_id: delivery.id,
        p_status: 'sent',
      });
      expect(res.error?.code).toBe(PERMISSION_DENIED);
    }
    const [row] = (await logsOf(sent.id)).filter((l) => l.id === delivery.id);
    expect(row?.status).toBe('queued');
  });
});

// ---------------------------------------------------------------------------
// Criar: regras e recusas
// ---------------------------------------------------------------------------

describe('criar: texto, turmas e destinatários', () => {
  const refusals: {
    label: string;
    overrides: () => Record<string, unknown>;
    code: string;
    hint?: string;
  }[] = [
    {
      label: 'título com 81 letras',
      overrides: () => ({ p_title: 'a'.repeat(81) }),
      code: CHECK_VIOLATION,
    },
    { label: 'título vazio', overrides: () => ({ p_title: '' }), code: CHECK_VIOLATION },
    {
      label: 'título com quebra de linha',
      overrides: () => ({ p_title: 'Um\nDois' }),
      code: CHECK_VIOLATION,
    },
    {
      label: 'título com espaço duplo',
      overrides: () => ({ p_title: 'Um  dois' }),
      code: CHECK_VIOLATION,
    },
    {
      label: 'texto com 1501 letras',
      overrides: () => ({ p_body: 'b'.repeat(1501) }),
      code: CHECK_VIOLATION,
    },
    { label: 'texto vazio', overrides: () => ({ p_body: '' }), code: CHECK_VIOLATION },
    {
      label: 'texto com espaço na ponta',
      overrides: () => ({ p_body: ' Texto' }),
      code: CHECK_VIOLATION,
    },
    { label: 'texto com \\r', overrides: () => ({ p_body: 'Um\r\nDois' }), code: CHECK_VIOLATION },
    { label: 'texto com tab', overrides: () => ({ p_body: 'Um\tDois' }), code: CHECK_VIOLATION },
    {
      label: 'texto com caractere de controle',
      overrides: () => ({ p_body: `Um${String.fromCharCode(7)}Dois` }),
      code: CHECK_VIOLATION,
    },
    {
      label: 'título nulo',
      overrides: () => ({ p_title: null }),
      code: '22023',
      hint: 'announcement_invalid',
    },
    {
      label: 'mais de 50 turmas',
      overrides: () => ({ p_class_group_ids: Array.from({ length: 51 }, () => randomUUID()) }),
      code: '22023',
      hint: 'announcement_invalid',
    },
    {
      label: 'turma arquivada',
      overrides: () => ({ p_class_group_ids: [g1.id, gArchived.id] }),
      code: 'P0001',
      hint: 'class_group_archived',
    },
    {
      label: 'turma de outra escola',
      overrides: () => ({ p_class_group_ids: [groupB.id] }),
      code: NOT_FOUND,
      hint: 'class_group_not_found',
    },
    {
      label: 'turma sem alunos',
      overrides: () => ({ p_class_group_ids: [gEmpty.id] }),
      code: 'P0001',
      hint: 'announcement_no_recipients',
    },
  ];

  for (const r of refusals) {
    it(`recusa ${r.label} e não grava nada`, async () => {
      const requestId = randomUUID();
      const { data, error } = await callCreate(userA, schoolA.id, {
        p_request_id: requestId,
        ...r.overrides(),
      });
      expect(data).toBeNull();
      expect(error?.code).toBe(r.code);
      if (r.hint) expect(error?.hint).toBe(r.hint);
      expect(await adminCountByRequest(schoolA.id, requestId)).toBe(0);
    });
  }

  it('aceita título de 80 e texto de 1500 com emoji (conta por letra, não por unidade)', async () => {
    const title = `${ROCKET}${'t'.repeat(79)}`;
    const body = `${ROCKET.repeat(750)}\n${'b'.repeat(749)}`;
    expect(title.length).toBe(81); // no JavaScript, o emoji vale 2
    const created = await create(userA, schoolA.id, { p_title: title, p_body: body });
    const row = await adminGetAnnouncement(created.id);
    expect(row?.title).toBe(title);
    expect(row?.body).toBe(body);
    expect(row?.created_by).toBe(userA.id);
    expect(row?.class_group_ids).toEqual([]);
  });

  it('turma repetida vira uma só; no horário, nasce agendado para agora', async () => {
    const created = await create(userE, schoolA.id, { p_class_group_ids: [g1.id, g1.id] });
    expect(created).toMatchObject({ status: 'scheduled', duplicate: false });
    const row = (await adminGetAnnouncement(created.id))!;
    expect(row.class_group_ids).toEqual([g1.id]);
    expect(row.created_by).toBe(userE.id);
    // Hora do banco dos dois lados (o relógio desta máquina pode estar adiantado): no horário,
    // send_at é o mesmo now() da transação que gravou created_at.
    expect(new Date(row.send_at).toISOString()).toBe(new Date(row.created_at).toISOString());
  });

  it('o mesmo pedido duas vezes devolve o mesmo comunicado', async () => {
    const requestId = randomUUID();
    const first = await create(userA, schoolA.id, { p_request_id: requestId });
    const second = await create(userA, schoolA.id, {
      p_request_id: requestId,
      p_title: 'Outro título (teste)',
    });
    expect(second).toMatchObject({ id: first.id, duplicate: true });
    expect(await adminCountByRequest(schoolA.id, requestId)).toBe(1);
    expect((await adminGetAnnouncement(first.id))?.title).toBe('Treino de sábado (teste)');
  });

  it('o mesmo pedido 4 vezes ao mesmo tempo cria um comunicado só', async () => {
    const requestId = randomUUID();
    const results = await Promise.all(
      Array.from({ length: 4 }, () => callCreate(userA, schoolA.id, { p_request_id: requestId })),
    );
    for (const r of results) expect(r.error).toBeNull();
    const ids = new Set(results.map((r) => (r.data as Created).id));
    expect(ids.size).toBe(1);
    expect(results.filter((r) => !(r.data as Created).duplicate)).toHaveLength(1);
    expect(await adminCountByRequest(schoolA.id, requestId)).toBe(1);
  });

  it('o mesmo pedido de outra pessoa é recusado', async () => {
    const requestId = randomUUID();
    await create(userA, schoolA.id, { p_request_id: requestId });
    const { error } = await callCreate(userE, schoolA.id, { p_request_id: requestId });
    expect(error?.hint).toBe('announcement_invalid');
    expect(await adminCountByRequest(schoolA.id, requestId)).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// Trava: uma vez por responsável e canal
// ---------------------------------------------------------------------------

describe('trava: o comunicado chega uma vez a cada responsável', () => {
  it('turmas g1 e g2: G1 (2 filhos na g1) e G2 (filhos na g1 e na g2) recebem uma vez', async () => {
    const created = await create(userA, schoolA.id, { p_class_group_ids: [g2.id, g1.id] });
    const result = await claimAs(userA.client, created.id);
    expect(result.status).toBe('sent');

    const expected = [
      { guardian_id: guardian.g1, channel: 'email', class_group_ids: [g1.id] },
      { guardian_id: guardian.g1, channel: 'whatsapp', class_group_ids: [g1.id] },
      {
        guardian_id: guardian.g2,
        channel: 'whatsapp',
        class_group_ids: [g1.id, g2.id].sort(),
      },
    ].sort((a, b) => key(a).localeCompare(key(b)));
    const claimed = result.claimed
      .map(({ guardian_id, channel, class_group_ids }) => ({
        guardian_id,
        channel,
        class_group_ids,
      }))
      .sort((a, b) => key(a).localeCompare(key(b)));
    expect(claimed).toEqual(expected);

    const logs = await logsOf(created.id);
    expect(logs.map(key).sort()).toEqual(expected.map(key));
    for (const log of logs) {
      expect(log).toMatchObject({
        school_id: schoolA.id,
        kind: 'announcement',
        invoice_id: null,
        status: 'queued',
      });
    }
    expect(new Set(result.claimed.map((c) => c.id))).toEqual(new Set(logs.map((l) => l.id)));

    const row = await adminGetAnnouncement(created.id);
    expect(row?.status).toBe('sent');
    expect(row?.sent_at).not.toBeNull();
  });

  it('fica de fora: turma não escolhida, aluno inativo e matrícula encerrada', async () => {
    const created = await create(userA, schoolA.id, { p_class_group_ids: [g1.id] });
    const result = await claimAs(userE.client, created.id);
    const guardians = new Set(result.claimed.map((c) => c.guardian_id));
    expect(guardians).toEqual(new Set([guardian.g1, guardian.g2]));
    expect(guardians.has(guardian.g3)).toBe(false);
    expect(guardians.has(guardian.g4)).toBe(false);
    expect(guardians.has(guardian.g5)).toBe(false);
  });

  it('escola toda: entra o aluno sem turma e o que saiu da turma; o inativo não', async () => {
    const created = await create(userA, schoolA.id, { p_class_group_ids: [] });
    const result = await claimAs(userA.client, created.id);
    const guardians = new Set(result.claimed.map((c) => c.guardian_id));
    for (const g of [guardian.g1, guardian.g2, guardian.g3, guardian.g5, guardian.g6]) {
      expect(guardians.has(g)).toBe(true);
    }
    expect(guardians.has(guardian.g4)).toBe(false);
    for (const c of result.claimed) expect(c.class_group_ids).toEqual([]);
    const keys = result.claimed.map(key);
    expect(new Set(keys).size).toBe(keys.length);
    // E-mail só para quem tem.
    expect(result.claimed.filter((c) => c.channel === 'email').map((c) => c.guardian_id)).toEqual([
      guardian.g1,
    ]);
  });

  it('a segunda reserva não grava nada', async () => {
    const created = await create(userA, schoolA.id, { p_class_group_ids: [g1.id] });
    const first = await claimAs(userA.client, created.id);
    expect(first.claimed.length).toBe(3);
    const second = await claimAs(admin, created.id);
    expect(second).toEqual({ status: 'sent', claimed: [] });
    expect(await logsOf(created.id)).toHaveLength(3);
  });

  it('5 reservas ao mesmo tempo (dono, admin e job): uma só reserva', async () => {
    const created = await create(userA, schoolA.id, { p_class_group_ids: [g1.id, g2.id] });
    const results = await Promise.all(
      [userA.client, userE.client, admin, userA.client, admin].map((client) =>
        client.rpc('claim_announcement', { p_id: created.id }),
      ),
    );
    for (const r of results) expect(r.error).toBeNull();
    const nonEmpty = results.filter((r) => (r.data as ClaimResult).claimed.length > 0);
    expect(nonEmpty).toHaveLength(1);
    expect(await logsOf(created.id)).toHaveLength(3);
  });

  it('o job (service role) reserva sem login', async () => {
    const created = await create(userA, schoolA.id, { p_class_group_ids: [g2.id] });
    const result = await claimAs(admin, created.id);
    expect(result.claimed.map((c) => c.guardian_id)).toEqual([guardian.g2]);
  });

  it('a reserva de cobrança (claim_notifications) não aceita o tipo comunicado', async () => {
    const student = await createStudent(userA, schoolA.id, g3.id, {
      p_name: 'Aluno cobrança comunicado (teste)',
    });
    await giveGuardianConsent(student.guardian_id, { whatsapp: true });
    const month = currentMonth();
    const plan = await adminInsertPlan(student, { start_month: addMonths(month, -1), due_day: 28 });
    const invoice = await adminInsertInvoice(
      invoiceRow(student, plan, { reference_month: month, due_date: lastDayOf(month) }),
    );
    const { error } = await admin.rpc('claim_notifications', {
      p_school_id: schoolA.id,
      p_items: [{ invoice_id: invoice.id, kind: 'announcement', channel: 'whatsapp' }],
    });
    expect(error?.code).toBe(CHECK_VIOLATION);
    const { data } = await admin.from('notification_log').select('id').eq('invoice_id', invoice.id);
    expect(data).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Agendado e cancelar
// ---------------------------------------------------------------------------

describe('agendado: fora do horário fica para as 08:00 e pode ser cancelado', () => {
  it('na madrugada, nasce para as 08:00 do fuso da escola e não reserva antes', async () => {
    const created = await create(userS, schoolS.id, { p_class_group_ids: [groupS.id] });
    expect(created.status).toBe('scheduled');
    const row = (await adminGetAnnouncement(created.id))!;
    const { data: expected } = await admin.rpc('announcement_send_at', {
      p_timezone: zoneS,
      p_now: row.created_at,
    });
    expect(new Date(row.send_at).toISOString()).toBe(new Date(expected as string).toISOString());
    expect(new Date(row.send_at).getTime()).toBeGreaterThan(Date.now());
    const local = new Intl.DateTimeFormat('en-GB', {
      timeZone: zoneS,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(new Date(row.send_at));
    expect(local).toBe('08:00');

    for (const client of [userS.client, admin]) {
      const res = await client.rpc('claim_announcement', { p_id: created.id });
      expect(res.error?.hint).toBe('announcement_not_due');
    }
    expect((await adminGetAnnouncement(created.id))?.status).toBe('scheduled');
    expect(await logsOf(created.id)).toEqual([]);

    const cancelled = await userS.client.rpc('cancel_announcement', { p_id: created.id });
    expect(cancelled.error).toBeNull();
    const after = await adminGetAnnouncement(created.id);
    expect(after).toMatchObject({ status: 'cancelled', cancelled_by: userS.id, sent_at: null });
    expect(after?.cancelled_at).not.toBeNull();
  });

  it('o admin cancela o agendado e a reserva seguinte não manda nada', async () => {
    const created = await create(userA, schoolA.id, { p_class_group_ids: [g1.id] });
    const { data, error } = await userE.client.rpc('cancel_announcement', { p_id: created.id });
    expect(error).toBeNull();
    expect(data).toEqual({ id: created.id, status: 'cancelled' });
    expect(await claimAs(userA.client, created.id)).toEqual({ status: 'cancelled', claimed: [] });
    expect(await claimAs(admin, created.id)).toEqual({ status: 'cancelled', claimed: [] });
    expect(await logsOf(created.id)).toEqual([]);
  });

  it('cancelar o já enviado ou o já cancelado é recusado e nada muda', async () => {
    const created = await create(userA, schoolA.id, { p_class_group_ids: [g1.id] });
    await claimAs(userA.client, created.id);
    const before = await adminGetAnnouncement(created.id);
    const res = await userA.client.rpc('cancel_announcement', { p_id: created.id });
    expect(res.error?.hint).toBe('announcement_not_scheduled');
    expect(await adminGetAnnouncement(created.id)).toEqual(before);

    const other = await create(userA, schoolA.id, { p_class_group_ids: [g1.id] });
    await userA.client.rpc('cancel_announcement', { p_id: other.id });
    const again = await userA.client.rpc('cancel_announcement', { p_id: other.id });
    expect(again.error?.hint).toBe('announcement_not_scheduled');
  });

  it('o treinador não lê o agendado nem o cancelado', async () => {
    const created = await create(userA, schoolA.id, { p_class_group_ids: [g1.id] });
    const read = await userC.client.from('announcements').select('id').eq('id', created.id);
    expect(read.data).toEqual([]);
    await userA.client.rpc('cancel_announcement', { p_id: created.id });
    const after = await userC.client.from('announcements').select('id').eq('id', created.id);
    expect(after.data).toEqual([]);
  });

  it('cancelar e reservar ao mesmo tempo: só um dos dois vale', async () => {
    for (let round = 0; round < 3; round += 1) {
      const created = await create(userA, schoolA.id, { p_class_group_ids: [g1.id] });
      const [cancel, claim] = await Promise.all([
        userE.client.rpc('cancel_announcement', { p_id: created.id }),
        userA.client.rpc('claim_announcement', { p_id: created.id }),
      ]);
      const row = await adminGetAnnouncement(created.id);
      const logs = await logsOf(created.id);
      if (row?.status === 'cancelled') {
        expect(cancel.error).toBeNull();
        expect(claim.data).toEqual({ status: 'cancelled', claimed: [] });
        expect(logs).toEqual([]);
      } else {
        expect(row?.status).toBe('sent');
        expect(cancel.error?.hint).toBe('announcement_not_scheduled');
        expect((claim.data as ClaimResult).claimed).toHaveLength(3);
        expect(logs).toHaveLength(3);
      }
    }
  });
});

// ---------------------------------------------------------------------------
// Resultado do envio e resumo
// ---------------------------------------------------------------------------

describe('resultado do envio e resumo dos envios', () => {
  let created: Created;
  let claimed: ClaimedDelivery[];

  beforeAll(async () => {
    created = await create(userA, schoolA.id, { p_class_group_ids: [g1.id, g2.id] });
    claimed = (await claimAs(userA.client, created.id)).claimed;
  });

  function delivery(g: string, channel: Channel): ClaimedDelivery {
    const found = claimed.find((c) => c.guardian_id === g && c.channel === channel);
    if (!found) throw new Error('entrega não reservada');
    return found;
  }

  it('logo depois da reserva, tudo está a caminho', async () => {
    expect(await deliveriesAs(userE, created.id)).toEqual({
      total: 2,
      reached: 0,
      in_flight: 2,
      not_received: [],
      // Tarefa 17: o grupo de quem ainda não autorizou o WhatsApp (aqui, ninguém).
      without_consent: [],
    });
  });

  it('grava sent ou failed uma vez; depois não muda', async () => {
    expect(await finishAs(userA.client, delivery(guardian.g1, 'whatsapp').id, 'sent')).toBe(true);
    expect(await finishAs(admin, delivery(guardian.g1, 'email').id, 'failed')).toBe(true);
    expect(await finishAs(userE.client, delivery(guardian.g2, 'whatsapp').id, 'failed')).toBe(true);
    expect(await finishAs(userA.client, delivery(guardian.g1, 'whatsapp').id, 'failed')).toBe(
      false,
    );
    const logs = await logsOf(created.id);
    const status = Object.fromEntries(logs.map((l) => [key(l), l.status]));
    expect(status).toEqual({
      [`${guardian.g1}/email`]: 'failed',
      [`${guardian.g1}/whatsapp`]: 'sent',
      [`${guardian.g2}/whatsapp`]: 'failed',
    });
  });

  it('resultado inválido é recusado', async () => {
    const res = await userA.client.rpc('finish_announcement_delivery', {
      p_id: delivery(guardian.g2, 'whatsapp').id,
      p_status: 'queued',
    });
    expect(res.error?.hint).toBe('notification_status_invalid');
  });

  it('o resumo: G1 recebeu (um canal basta); G2 não, com nome e telefone', async () => {
    const result = await deliveriesAs(userA, created.id);
    expect(result).toMatchObject({ total: 2, reached: 1, in_flight: 0 });
    expect(result.not_received).toEqual([
      {
        guardian_id: guardian.g2,
        name: 'Responsável G2 comunicado (teste)',
        phone: phones.g2,
      },
    ]);
  });

  it('linha de cobrança não passa pelo resultado de comunicado', async () => {
    const student = await createStudent(userA, schoolA.id, g3.id, {
      p_name: 'Aluno resultado comunicado (teste)',
    });
    await giveGuardianConsent(student.guardian_id, { whatsapp: true });
    const month = currentMonth();
    const plan = await adminInsertPlan(student, { start_month: addMonths(month, -1), due_day: 28 });
    const invoice = await adminInsertInvoice(
      invoiceRow(student, plan, { reference_month: month, due_date: lastDayOf(month) }),
    );
    const { data, error } = await admin.rpc('claim_notifications', {
      p_school_id: schoolA.id,
      p_items: [{ invoice_id: invoice.id, kind: 'invoice_created', channel: 'whatsapp' }],
    });
    if (error) throw error;
    const [row] = (data as { claimed: { id: string }[] }).claimed as [{ id: string }];
    expect(await finishAs(userA.client, row.id, 'sent')).toBe(false);
    expect(await finishAs(admin, row.id, 'sent')).toBe(false);
    const { data: after } = await admin.from('notification_log').select('status').eq('id', row.id);
    expect(after).toEqual([{ status: 'queued' }]);
  });
});

// ---------------------------------------------------------------------------
// Painel "quem não recebeu" do Financeiro continua só de cobrança
// ---------------------------------------------------------------------------

describe('notification_failures ignora os comunicados', () => {
  it('um comunicado enviado depois não esconde o lembrete que falhou', async () => {
    const phone = fakePhone();
    const student = await createStudent(userA, schoolA.id, g3.id, {
      p_name: 'Aluno painel comunicado (teste)',
      p_guardian_name: 'Responsável painel comunicado (teste)',
      p_guardian_phone: phone,
    });
    await giveGuardianConsent(student.guardian_id, { whatsapp: true });
    const month = currentMonth();
    const plan = await adminInsertPlan(student, { start_month: addMonths(month, -1), due_day: 28 });
    const invoice = await adminInsertInvoice(
      invoiceRow(student, plan, { reference_month: month, due_date: lastDayOf(month) }),
    );
    const { data, error } = await admin.rpc('claim_notifications', {
      p_school_id: schoolA.id,
      p_items: [{ invoice_id: invoice.id, kind: 'invoice_created', channel: 'whatsapp' }],
    });
    if (error) throw error;
    const [reminder] = (data as { claimed: { id: string }[] }).claimed as [{ id: string }];
    const failed = await admin.rpc('finish_notification', {
      p_school_id: schoolA.id,
      p_id: reminder.id,
      p_status: 'failed',
    });
    expect(failed.data).toBe(true);

    // Comunicado para a g3, depois do lembrete: chega ao mesmo responsável, e um falha.
    const created = await create(userA, schoolA.id, { p_class_group_ids: [g3.id] });
    const claimed = (await claimAs(userA.client, created.id)).claimed;
    for (const c of claimed) {
      await finishAs(userA.client, c.id, c.guardian_id === student.guardian_id ? 'sent' : 'failed');
    }

    const res = await userA.client.rpc('notification_failures', { p_school_id: schoolA.id });
    expect(res.error).toBeNull();
    const items = (res.data as { items: { guardian_id: string; invoice_id: string | null }[] })
      .items;
    expect(
      items.some((i) => i.guardian_id === student.guardian_id && i.invoice_id === invoice.id),
    ).toBe(true);
    // O comunicado que falhou para G3 não vira linha do painel do Financeiro.
    expect(items.every((i) => i.invoice_id !== null)).toBe(true);
    expect(items.some((i) => i.guardian_id === guardian.g3)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Apagar a escola leva comunicados e envios juntos
// ---------------------------------------------------------------------------

describe('apagar a escola', () => {
  it('apaga comunicados e linhas do envio em cascata', async () => {
    const owner = await createTestUser('ann-del');
    const school = await createSchool(owner, 'Escola comunicados apagar (teste)');
    schoolIds.push(school.id);
    await setTimezone(school, zoneWhereHourIs(12));
    const group = await createClassGroup(owner, school.id, { name: 'Sub-9 apagar (teste)' });
    await createStudent(owner, school.id, group.id, { p_name: 'Aluno apagar (teste)' });
    const created = await create(owner, school.id, { p_class_group_ids: [group.id] });
    await claimAs(owner.client, created.id);
    expect(await logsOf(created.id)).toHaveLength(1);

    const { error } = await admin.from('schools').delete().eq('id', school.id);
    expect(error).toBeNull();
    expect(await adminGetAnnouncement(created.id)).toBeNull();
    expect(await logsOf(created.id)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Volume
// ---------------------------------------------------------------------------

describe('volume: 500 alunos, 300 responsáveis', () => {
  it('prévia, criação, reserva e resumo dentro do tempo', async () => {
    const owner = await createTestUser('ann-vol');
    const school = await createSchool(owner, 'Escola comunicados volume (teste)');
    schoolIds.push(school.id);
    await setTimezone(school, zoneWhereHourIs(12));
    const groups = await Promise.all(
      [1, 2, 3, 4, 5].map((n) =>
        createClassGroup(owner, school.id, { name: `Turma volume ${n} (teste)` }),
      ),
    );
    const phonesV = Array.from({ length: 300 }, () => fakePhone());
    const rows = Array.from({ length: 500 }, (_, i) =>
      importRow(i + 1, {
        name: `Aluno volume ${i + 1} (teste)`,
        guardian_phone: phonesV[i % 300]!,
        class_group_id: groups[i % 5]!.id,
      }),
    );
    const imported = await importStudents(owner, school.id, rows);
    expect(imported.results.filter((r) => r.status === 'created')).toHaveLength(500);
    await consentGuardians(school.id);

    let started = performance.now();
    const count = await owner.client.rpc('announcement_recipient_count', {
      p_school_id: school.id,
      p_class_group_ids: [],
    });
    expect(count.data).toBe(300);
    expect(performance.now() - started).toBeLessThan(3000);

    started = performance.now();
    const created = await create(owner, school.id, {
      p_class_group_ids: groups.map((g) => g.id),
    });
    const result = await claimAs(owner.client, created.id);
    expect(result.claimed).toHaveLength(300);
    expect(new Set(result.claimed.map((c) => c.guardian_id)).size).toBe(300);
    expect(performance.now() - started).toBeLessThan(5000);

    started = performance.now();
    const summary = await deliveriesAs(owner, created.id);
    expect(summary).toMatchObject({ total: 300, reached: 0, in_flight: 300 });
    expect(performance.now() - started).toBeLessThan(3000);
  }, 120_000);
});
