import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  EVERY_DAY,
  PERMISSION_DENIED,
  addDays,
  admin,
  adminBackdateEnrollments,
  anonClient,
  cleanup,
  createClassGroup,
  createSchool,
  createStudent,
  createTestUser,
  fakePhone,
  saveAttendance,
  type ClassGroup,
  type School,
  type Student,
  type TestUser,
  consentGuardians,
  giveGuardianConsent,
} from './helpers';

// Tarefa 17, bloco 3: presença do mês e comunicados na página do responsável
// (guardian_page_attendance e guardian_page_announcements).
// A e B: owners das escolas A e B. Em A, Marta tem Ana (Sub-9 e Sub-11) e Bruno (Sub-13);
// Paulo tem Caio (Sub-9). Em B, Rita tem Davi.

let userA: TestUser;
let userB: TestUser;
let schoolA: School;
let schoolB: School;
let sub9: ClassGroup;
let sub11: ClassGroup;
let sub13: ClassGroup;
let groupB: ClassGroup;
const schoolIds: string[] = [];
let zone: string;
let today: string;

let ana: Student;
let bruno: Student;
let caio: Student;
let davi: Student;
let inactive: Student;

/** Fuso `Etc/GMT±N` em que agora é `hour` horas: o comunicado criado agora sai na hora. */
function zoneWhereHourIs(hour: number): string {
  let offset = (((hour - new Date().getUTCHours()) % 24) + 24) % 24;
  if (offset > 14) offset -= 24;
  if (offset === 0) return 'Etc/GMT';
  return offset > 0 ? `Etc/GMT-${offset}` : `Etc/GMT+${-offset}`;
}

function todayIn(timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date());
}

async function linkFor(guardianId: string): Promise<string> {
  const { data, error } = await admin
    .rpc('issue_guardian_link', { p_guardian_id: guardianId })
    .single<{ token: string }>();
  if (error) throw error;
  return data.token;
}

interface PageAttendance {
  month: string;
  today: string;
  children: {
    id: string;
    firstName: string;
    entries: { date: string; classGroupName: string; status: string }[];
  }[];
}

interface PageAnnouncements {
  items: {
    id: string;
    title: string;
    body: string;
    sentAt: string;
    classGroupNames: string[];
  }[];
}

async function attendanceFor(token: unknown): Promise<PageAttendance | null> {
  const { data, error } = await admin.rpc('guardian_page_attendance', { p_token: token });
  if (error) throw error;
  return data as PageAttendance | null;
}

async function announcementsFor(token: unknown): Promise<PageAnnouncements | null> {
  const { data, error } = await admin.rpc('guardian_page_announcements', { p_token: token });
  if (error) throw error;
  return data as PageAnnouncements | null;
}

/** Cria, reserva (que grava as linhas de cada responsável) e marca o resultado de um canal. */
async function sendAnnouncement(
  user: TestUser,
  schoolId: string,
  title: string,
  classGroupIds: string[],
  outcome: 'sent' | 'failed' = 'sent',
): Promise<string> {
  const created = await user.client.rpc('create_announcement', {
    p_school_id: schoolId,
    p_request_id: randomUUID(),
    p_title: title,
    p_body: `Texto de ${title}.\n\nSegunda linha.`,
    p_class_group_ids: classGroupIds,
  });
  if (created.error) throw created.error;
  const id = (created.data as { id: string }).id;
  const claim = await user.client.rpc('claim_announcement', { p_id: id });
  if (claim.error) throw claim.error;
  const claimed = (claim.data as { claimed: { id: string }[] }).claimed;
  for (const row of claimed) {
    const finish = await user.client.rpc('finish_announcement_delivery', {
      p_id: row.id,
      p_status: outcome,
    });
    if (finish.error) throw finish.error;
  }
  return id;
}

beforeAll(async () => {
  zone = zoneWhereHourIs(12);
  today = todayIn(zone);
  [userA, userB] = await Promise.all([createTestUser('gpaa-a'), createTestUser('gpaa-b')]);
  schoolA = await createSchool(userA, 'Escola A presença pai (teste)');
  schoolIds.push(schoolA.id);
  schoolB = await createSchool(userB, 'Escola B presença pai (teste)');
  schoolIds.push(schoolB.id);
  for (const school of [schoolA, schoolB]) {
    const { error } = await admin.from('schools').update({ timezone: zone }).eq('id', school.id);
    if (error) throw error;
  }

  sub9 = await createClassGroup(userA, schoolA.id, {
    name: 'Sub-9 (teste)',
    weekdays: EVERY_DAY,
    start_time: '08:00',
    end_time: '09:00',
  });
  sub11 = await createClassGroup(userA, schoolA.id, {
    name: 'Sub-11 (teste)',
    weekdays: EVERY_DAY,
    start_time: '07:00',
    end_time: '08:00',
  });
  sub13 = await createClassGroup(userA, schoolA.id, {
    name: 'Sub-13 (teste)',
    weekdays: EVERY_DAY,
  });
  groupB = await createClassGroup(userB, schoolB.id, {
    name: 'Sub-9 B (teste)',
    weekdays: EVERY_DAY,
  });

  const phone = fakePhone();
  ana = await createStudent(userA, schoolA.id, sub9.id, {
    p_name: 'Ana Clara Souza',
    p_guardian_name: 'Marta Souza',
    p_guardian_phone: phone,
  });
  const second = await userA.client.rpc('enroll_student', {
    p_student_id: ana.id,
    p_class_group_id: sub11.id,
  });
  if (second.error) throw second.error;
  bruno = await createStudent(userA, schoolA.id, sub13.id, {
    p_name: 'Bruno Souza',
    p_guardian_name: 'Marta Souza',
    p_guardian_phone: phone,
  });
  inactive = await createStudent(userA, schoolA.id, sub9.id, {
    p_name: 'Inês Souza',
    p_guardian_name: 'Marta Souza',
    p_guardian_phone: phone,
  });
  caio = await createStudent(userA, schoolA.id, sub9.id, {
    p_name: 'Caio Lima',
    p_guardian_name: 'Paulo Lima',
  });
  davi = await createStudent(userB, schoolB.id, groupB.id, {
    p_name: 'Davi Rocha',
    p_guardian_name: 'Rita Rocha',
  });
  for (const student of [ana, bruno, inactive, caio]) {
    await adminBackdateEnrollments(student.id, addDays(today, -7));
  }
  await adminBackdateEnrollments(davi.id, addDays(today, -7));
  // A página só depois do aceite; e o WhatsApp autorizado, como nos testes da tarefa 16.
  await consentGuardians(schoolA.id);
  await consentGuardians(schoolB.id);
});

afterAll(async () => {
  await cleanup(schoolIds);
});

describe('guardian_page_attendance', () => {
  beforeAll(async () => {
    // Hoje: Sub-9 (08:00) e Sub-11 (07:00) para Ana; Sub-13 para Bruno; Sub-9 para Caio e Inês.
    await saveAttendance(userA, sub9.id, today, [
      { student_id: ana.id, status: 'absent' },
      { student_id: caio.id, status: 'present' },
      { student_id: inactive.id, status: 'present' },
    ]);
    await saveAttendance(userA, sub11.id, today, [{ student_id: ana.id, status: 'present' }]);
    await saveAttendance(userA, sub13.id, today, [{ student_id: bruno.id, status: 'excused' }]);
    await saveAttendance(userB, groupB.id, today, [{ student_id: davi.id, status: 'present' }]);
    // Um dia antes, se ainda for deste mês; senão, a chamada é do mês passado e não aparece.
    await saveAttendance(userA, sub9.id, addDays(today, -1), [
      { student_id: ana.id, status: 'present' },
    ]);
    const { error } = await admin.from('students').update({ active: false }).eq('id', inactive.id);
    if (error) throw error;
  });

  it('só os filhos ativos do responsável, por dia e horário da turma, com o primeiro nome', async () => {
    const page = await attendanceFor(await linkFor(ana.guardian_id));
    expect(page!.today).toBe(today);
    expect(page!.month).toBe(`${today.slice(0, 8)}01`);
    expect(page!.children.map((child) => child.firstName)).toEqual(['Ana', 'Bruno']);

    const [anaPage, brunoPage] = page!.children;
    const yesterday = addDays(today, -1);
    const expected = [
      ...(yesterday >= page!.month
        ? [{ date: yesterday, classGroupName: 'Sub-9 (teste)', status: 'present' }]
        : []),
      { date: today, classGroupName: 'Sub-11 (teste)', status: 'present' },
      { date: today, classGroupName: 'Sub-9 (teste)', status: 'absent' },
    ];
    expect(anaPage!.entries).toEqual(expected);
    expect(brunoPage!.entries).toEqual([
      { date: today, classGroupName: 'Sub-13 (teste)', status: 'excused' },
    ]);
    for (const child of page!.children) {
      expect(Object.keys(child).sort()).toEqual(['entries', 'firstName', 'id']);
    }
  });

  it('nada de outro responsável, de outra escola nem de aluno inativo', async () => {
    const text = JSON.stringify(await attendanceFor(await linkFor(ana.guardian_id)));
    for (const other of [caio.id, davi.id, inactive.id, 'Caio', 'Davi', 'Inês', 'Souza', 'Clara']) {
      expect(text).not.toContain(other);
    }
    const pageB = await attendanceFor(await linkFor(davi.guardian_id));
    expect(pageB!.children).toEqual([
      {
        id: davi.id,
        firstName: 'Davi',
        entries: [{ date: today, classGroupName: 'Sub-9 B (teste)', status: 'present' }],
      },
    ]);
  });

  it('filho sem chamada no mês aparece com a lista vazia', async () => {
    const student = await createStudent(userA, schoolA.id, sub13.id, {
      p_name: 'Eva Sem Chamada',
      p_guardian_name: 'Responsável Sem Chamada',
    });
    await giveGuardianConsent(student.guardian_id);
    const page = await attendanceFor(await linkFor(student.guardian_id));
    expect(page!.children).toEqual([{ id: student.id, firstName: 'Eva', entries: [] }]);
  });
});

describe('guardian_page_announcements', () => {
  let toSub11: string;
  let toSub9Failed: string;
  let toSub13: string;
  let wholeSchool: string;
  let toBoth: string;
  let otherSchool: string;
  let scheduledOrCancelled: string;

  beforeAll(async () => {
    toSub11 = await sendAnnouncement(userA, schoolA.id, 'Sub-11 sábado', [sub11.id]);
    toSub9Failed = await sendAnnouncement(userA, schoolA.id, 'Sub-9 uniforme', [sub9.id], 'failed');
    toSub13 = await sendAnnouncement(userA, schoolA.id, 'Sub-13 jogo', [sub13.id]);
    wholeSchool = await sendAnnouncement(userA, schoolA.id, 'Escola toda feriado', []);
    toBoth = await sendAnnouncement(userA, schoolA.id, 'Sub-11 e Sub-13 festa', [
      sub11.id,
      sub13.id,
    ]);
    otherSchool = await sendAnnouncement(userB, schoolB.id, 'Escola B aviso', []);
    // Criado e cancelado antes de sair: nenhuma linha no notification_log.
    const created = await userA.client.rpc('create_announcement', {
      p_school_id: schoolA.id,
      p_request_id: randomUUID(),
      p_title: 'Cancelado',
      p_body: 'Não saiu.',
      p_class_group_ids: [],
    });
    if (created.error) throw created.error;
    scheduledOrCancelled = (created.data as { id: string }).id;
  });

  it('só os que foram para o responsável, uma vez cada, os mais novos antes', async () => {
    const page = await announcementsFor(await linkFor(ana.guardian_id));
    const ids = page!.items.map((item) => item.id);
    expect(ids).toEqual([toBoth, wholeSchool, toSub13, toSub9Failed, toSub11]);
    expect(ids).not.toContain(otherSchool);
    expect(ids).not.toContain(scheduledOrCancelled);

    const both = page!.items[0]!;
    expect(Object.keys(both).sort()).toEqual(['body', 'classGroupNames', 'id', 'sentAt', 'title']);
    expect(both.classGroupNames).toEqual(['Sub-11 (teste)', 'Sub-13 (teste)']);
    expect(both.body).toBe('Texto de Sub-11 e Sub-13 festa.\n\nSegunda linha.');
    expect(page!.items[1]!.classGroupNames).toEqual([]);
  });

  it('turma em que ele não tem filho e outra escola não aparecem', async () => {
    // Paulo (Caio, só no Sub-9): o do Sub-9 e o da escola toda.
    const paulo = await announcementsFor(await linkFor(caio.guardian_id));
    expect(paulo!.items.map((item) => item.id)).toEqual([wholeSchool, toSub9Failed]);

    const rita = await announcementsFor(await linkFor(davi.guardian_id));
    expect(rita!.items.map((item) => item.id)).toEqual([otherSchool]);
  });

  it('mostra no máximo os 20 mais recentes', async () => {
    const student = await createStudent(userB, schoolB.id, groupB.id, {
      p_name: 'Gil Muitos Avisos',
      p_guardian_name: 'Responsável Muitos Avisos',
    });
    await giveGuardianConsent(student.guardian_id, { whatsapp: true });
    for (let i = 0; i < 21; i += 1) {
      await sendAnnouncement(userB, schoolB.id, `Aviso ${i}`, [groupB.id]);
    }
    const page = await announcementsFor(await linkFor(student.guardian_id));
    expect(page!.items).toHaveLength(20);
    expect(page!.items[0]!.title).toBe('Aviso 20');
  });
});

describe('as duas funções', () => {
  it('link que não vale: null', async () => {
    for (const token of [randomUUID(), 'x'.repeat(43), '', null]) {
      expect(await attendanceFor(token)).toBeNull();
      expect(await announcementsFor(token)).toBeNull();
    }
  });

  it('authenticated e anon: 42501', async () => {
    const token = await linkFor(ana.guardian_id);
    for (const client of [userA.client, anonClient()]) {
      for (const fn of ['guardian_page_attendance', 'guardian_page_announcements']) {
        const { error } = await client.rpc(fn, { p_token: token });
        expect(error?.code).toBe(PERMISSION_DENIED);
      }
    }
  });

  it('respondem rápido', async () => {
    const token = await linkFor(ana.guardian_id);
    const started = Date.now();
    for (let i = 0; i < 5; i += 1) {
      await attendanceFor(token);
      await announcementsFor(token);
    }
    expect((Date.now() - started) / 10).toBeLessThan(1000);
  });
});
