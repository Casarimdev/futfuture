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
  classGroupRow,
  createClassGroup,
  createSchool,
  createStudent,
  createTestUser,
  saveAttendance,
  todayInSaoPaulo,
  type AttendanceStatus,
  type ClassGroup,
  type School,
  type Student,
  type TestUser,
} from './helpers';

// Tarefa 23: attendance_history (modo lista) e student_attendance_history (modo aluno).
// A: owner da escola A. B: owner da escola B. C: sem escola. D: coach da escola A.
// M: owner da escola M, só para o aluno com 1001 presenças seguidas.
let userA: TestUser;
let userB: TestUser;
let userC: TestUser;
let userD: TestUser;
let userM: TestUser;
let schoolA: School;
let schoolB: School;
let schoolM: School;
// Treino todo dia: g1 às 08:00, g2 às 18:00.
let g1: ClassGroup;
let g2: ClassGroup;
let gB: ClassGroup;
let streaky: Student;
let gone: Student;
let newbie: Student;
let inactive: Student;
let alunoB: Student;
const schoolIds: string[] = [];

const today = todayInSaoPaulo();
const day = (offset: number) => addDays(today, -offset);

interface HistoryEntry {
  date: string;
  class_group_id: string;
  start_time: string;
  status: AttendanceStatus;
}

interface ListItem {
  student_id: string;
  history: HistoryEntry[];
  recent: {
    class_group_id: string;
    sessions: { date: string; status: AttendanceStatus | null }[];
  }[];
}

async function list(user: TestUser, args: Record<string, unknown>): Promise<ListItem[]> {
  const { data, error } = await user.client.rpc('attendance_history', args);
  if (error) throw error;
  return data as ListItem[];
}

function itemOf(items: ListItem[], student: Student): ListItem {
  const item = items.find((row) => row.student_id === student.id);
  if (!item) throw new Error('aluno não veio na lista');
  return item;
}

/** Só dia, turma e status, para comparar. */
function brief(history: HistoryEntry[]) {
  return history.map((entry) => [entry.date, entry.class_group_id, entry.status]);
}

beforeAll(async () => {
  [userA, userB, userC, userD, userM] = await Promise.all([
    createTestUser('ah-a'),
    createTestUser('ah-b'),
    createTestUser('ah-c'),
    createTestUser('ah-d'),
    createTestUser('ah-m'),
  ]);
  schoolA = await createSchool(userA, 'Escola A sequência (teste)');
  schoolIds.push(schoolA.id);
  schoolB = await createSchool(userB, 'Escola B sequência (teste)');
  schoolIds.push(schoolB.id);
  schoolM = await createSchool(userM, 'Escola M sequência (teste)');
  schoolIds.push(schoolM.id);

  const { error } = await userA.client
    .from('school_members')
    .insert({ school_id: schoolA.id, user_id: userD.id, role: 'coach' });
  if (error) throw error;

  g1 = await createClassGroup(userA, schoolA.id, {
    name: 'Manhã (teste)',
    weekdays: EVERY_DAY,
    start_time: '08:00',
    end_time: '09:00',
  });
  g2 = await createClassGroup(userA, schoolA.id, {
    name: 'Noite (teste)',
    weekdays: EVERY_DAY,
    start_time: '18:00',
    end_time: '19:00',
  });
  gB = await createClassGroup(userB, schoolB.id, { name: 'B (teste)', weekdays: EVERY_DAY });

  streaky = await createStudent(userA, schoolA.id, g1.id, { p_name: 'Sequência (teste)' });
  gone = await createStudent(userA, schoolA.id, g1.id, { p_name: 'Sumido (teste)' });
  const enroll = await userA.client.rpc('enroll_student', {
    p_student_id: gone.id,
    p_class_group_id: g2.id,
  });
  if (enroll.error) throw enroll.error;
  inactive = await createStudent(userA, schoolA.id, g1.id, { p_name: 'Inativo (teste)' });
  alunoB = await createStudent(userB, schoolB.id, gB.id, { p_name: 'Aluno B (teste)' });
  for (const student of [streaky, gone, inactive, alunoB]) {
    await adminBackdateEnrollments(student.id, day(10));
  }

  // g1, de 6 dias atrás até ontem.
  const g1Days: [number, AttendanceStatus, AttendanceStatus, AttendanceStatus | null][] = [
    // [dias atrás, streaky, gone, inactive]
    [6, 'present', 'present', null],
    [5, 'absent', 'present', null],
    [4, 'present', 'present', null],
    [3, 'excused', 'absent', null],
    [2, 'present', 'absent', 'absent'],
    [1, 'present', 'absent', 'absent'],
  ];
  for (const [offset, s, g, i] of g1Days) {
    const entries = [
      { student_id: streaky.id, status: s },
      { student_id: gone.id, status: g },
      ...(i ? [{ student_id: inactive.id, status: i }] : []),
    ];
    await saveAttendance(userA, g1.id, day(offset), entries);
  }
  // g2: gone faltou anteontem e ontem.
  for (const offset of [2, 1]) {
    await saveAttendance(userA, g2.id, day(offset), [{ student_id: gone.id, status: 'absent' }]);
  }
  await saveAttendance(userB, gB.id, day(1), [{ student_id: alunoB.id, status: 'absent' }]);

  // Inativado hoje: as matrículas fecham hoje e as presenças ficam.
  const inactivate = await userA.client
    .from('students')
    .update({ active: false })
    .eq('id', inactive.id);
  if (inactivate.error) throw inactivate.error;

  // Matriculado hoje em g1: nas duas últimas chamadas de g1 ele não estava.
  newbie = await createStudent(userA, schoolA.id, g1.id, { p_name: 'Novo (teste)' });
}, 60_000);

afterAll(async () => {
  await cleanup(schoolIds);
}, 60_000);

describe('modo lista', () => {
  it('history começa na última falta comum; justificada não corta', async () => {
    const item = itemOf(await list(userA, { p_school_id: schoolA.id }), streaky);
    expect(brief(item.history)).toEqual([
      [day(5), g1.id, 'absent'],
      [day(4), g1.id, 'present'],
      [day(3), g1.id, 'excused'],
      [day(2), g1.id, 'present'],
      [day(1), g1.id, 'present'],
    ]);
    expect(item.history[0]).toEqual({
      date: day(5),
      class_group_id: g1.id,
      start_time: '08:00:00',
      status: 'absent',
    });
  });

  it('faltas seguidas no fim: history volta até a última presença, nas duas turmas, pelo horário', async () => {
    const item = itemOf(await list(userA, { p_school_id: schoolA.id }), gone);
    expect(brief(item.history)).toEqual([
      [day(4), g1.id, 'present'],
      [day(3), g1.id, 'absent'],
      [day(2), g1.id, 'absent'],
      [day(2), g2.id, 'absent'],
      [day(1), g1.id, 'absent'],
      [day(1), g2.id, 'absent'],
    ]);
  });

  it('recent traz as 2 últimas chamadas de cada turma aberta, com null para quem não estava', async () => {
    const items = await list(userA, { p_school_id: schoolA.id });
    const byClass = (student: Student) =>
      Object.fromEntries(
        itemOf(items, student).recent.map((row) => [row.class_group_id, row.sessions]),
      );
    expect(byClass(gone)).toEqual({
      [g1.id]: [
        { date: day(2), status: 'absent' },
        { date: day(1), status: 'absent' },
      ],
      [g2.id]: [
        { date: day(2), status: 'absent' },
        { date: day(1), status: 'absent' },
      ],
    });
    expect(byClass(newbie)).toEqual({
      [g1.id]: [
        { date: day(2), status: null },
        { date: day(1), status: null },
      ],
    });
    expect(itemOf(items, newbie).history).toEqual([]);
  });

  it('modo escola não traz aluno inativo; com ids traz, sem turmas abertas', async () => {
    const school = await list(userA, { p_school_id: schoolA.id });
    expect(school.map((row) => row.student_id)).not.toContain(inactive.id);
    expect(school.map((row) => row.student_id).sort()).toEqual(
      [streaky.id, gone.id, newbie.id].sort(),
    );

    const byIds = await list(userA, { p_school_id: schoolA.id, p_student_ids: [inactive.id] });
    expect(byIds).toEqual([
      {
        student_id: inactive.id,
        history: [
          { date: day(2), class_group_id: g1.id, start_time: '08:00:00', status: 'absent' },
          { date: day(1), class_group_id: g1.id, start_time: '08:00:00', status: 'absent' },
        ],
        recent: [],
      },
    ]);
  });

  it('p_before conta só o que vem antes daquele treino (dia, horário e turma)', async () => {
    const yesterday = itemOf(
      await list(userA, {
        p_school_id: schoolA.id,
        p_student_ids: [streaky.id],
        p_before_class_group_id: g1.id,
        p_before_date: day(1),
      }),
      streaky,
    );
    expect(yesterday.history.map((entry) => entry.date)).toEqual([day(5), day(4), day(3), day(2)]);
    expect(yesterday.recent).toEqual([]);

    // Antes do treino da noite de anteontem: o da manhã do mesmo dia entra.
    const evening = itemOf(
      await list(userA, {
        p_school_id: schoolA.id,
        p_student_ids: [gone.id],
        p_before_class_group_id: g2.id,
        p_before_date: day(2),
      }),
      gone,
    );
    expect(brief(evening.history)).toEqual([
      [day(4), g1.id, 'present'],
      [day(3), g1.id, 'absent'],
      [day(2), g1.id, 'absent'],
    ]);
  });

  it('recusa mais de 200 ids e p_before pela metade', async () => {
    const ids = Array.from({ length: 201 }, () => randomUUID());
    const tooMany = await userA.client.rpc('attendance_history', {
      p_school_id: schoolA.id,
      p_student_ids: ids,
    });
    expect(tooMany.error?.hint).toBe('attendance_invalid');
    const half = await userA.client.rpc('attendance_history', {
      p_school_id: schoolA.id,
      p_before_date: today,
    });
    expect(half.error?.hint).toBe('attendance_invalid');
  });

  it('aluno com 1001 presenças seguidas: nada cortado em 1000 linhas', async () => {
    // 1001 turmas com treino hoje (dentro das regras dos gatilhos), uma falta ontem na primeira.
    const groups = Array.from({ length: 1001 }, (_, index) =>
      classGroupRow(schoolM.id, {
        name: `Maratona ${String(index).padStart(4, '0')} (teste)`,
        weekdays: EVERY_DAY,
        start_time: '07:00',
        end_time: '08:00',
      }),
    );
    const created = await admin.from('class_groups').insert(groups).select('id');
    if (created.error) throw created.error;
    const groupIds = (created.data as { id: string }[]).map((row) => row.id);

    const marathon = await createStudent(userM, schoolM.id, groupIds[0]!, {
      p_name: 'Maratona (teste)',
    });
    const enrollments = await admin.from('enrollments').insert(
      groupIds.slice(1).map((id) => ({
        school_id: schoolM.id,
        student_id: marathon.id,
        class_group_id: id,
      })),
    );
    if (enrollments.error) throw enrollments.error;
    await adminBackdateEnrollments(marathon.id, day(1));

    await saveAttendance(userM, groupIds[0]!, day(1), [
      { student_id: marathon.id, status: 'absent' },
    ]);
    const sessions = await admin
      .from('sessions')
      .insert(groupIds.map((id) => ({ school_id: schoolM.id, class_group_id: id, date: today })))
      .select('id');
    if (sessions.error) throw sessions.error;
    const attendance = await admin.from('attendance').insert(
      (sessions.data as { id: string }[]).map((row) => ({
        school_id: schoolM.id,
        session_id: row.id,
        student_id: marathon.id,
        status: 'present',
      })),
    );
    if (attendance.error) throw attendance.error;

    // Tempo linear: na versão que juntava as tabelas sob RLS, 1001 presenças passavam dos 8 s
    // do statement_timeout (migração 20261105230000).
    let started = performance.now();
    const item = itemOf(await list(userM, { p_school_id: schoolM.id }), marathon);
    expect(performance.now() - started).toBeLessThan(3000);
    expect(item.history).toHaveLength(1002);
    expect(item.history[0]).toMatchObject({ date: day(1), status: 'absent' });
    expect(item.history.slice(1).every((entry) => entry.status === 'present')).toBe(true);
    expect(item.recent).toHaveLength(1001);

    started = performance.now();
    const { data, error } = await userM.client.rpc('student_attendance_history', {
      p_student_id: marathon.id,
    });
    expect(performance.now() - started).toBeLessThan(3000);
    expect(error).toBeNull();
    expect(data as HistoryEntry[]).toHaveLength(1002);
  }, 120_000);
});

describe('modo aluno', () => {
  it('devolve o histórico inteiro em ordem', async () => {
    const { data, error } = await userA.client.rpc('student_attendance_history', {
      p_student_id: streaky.id,
    });
    expect(error).toBeNull();
    expect(brief(data as HistoryEntry[])).toEqual([
      [day(6), g1.id, 'present'],
      [day(5), g1.id, 'absent'],
      [day(4), g1.id, 'present'],
      [day(3), g1.id, 'excused'],
      [day(2), g1.id, 'present'],
      [day(1), g1.id, 'present'],
    ]);
  });
});

describe('quem lê', () => {
  it('coach recebe o mesmo formato, só com ids, datas, horário e status', async () => {
    const items = await list(userD, { p_school_id: schoolA.id });
    expect(items.length).toBe(3);
    for (const item of items) {
      expect(Object.keys(item).sort()).toEqual(['history', 'recent', 'student_id']);
      for (const entry of item.history) {
        expect(Object.keys(entry).sort()).toEqual([
          'class_group_id',
          'date',
          'start_time',
          'status',
        ]);
      }
    }
    const student = await userD.client.rpc('student_attendance_history', {
      p_student_id: streaky.id,
    });
    expect(student.error).toBeNull();
    expect(student.data as HistoryEntry[]).toHaveLength(6);
  });

  it('B não lê nada de A: nem pela escola, nem pelos ids, nem pelo aluno', async () => {
    const bySchool = await userB.client.rpc('attendance_history', { p_school_id: schoolA.id });
    expect(bySchool.error?.code).toBe(PERMISSION_DENIED);
    expect(bySchool.data).toBeNull();

    const byIds = await list(userB, {
      p_school_id: schoolB.id,
      p_student_ids: [streaky.id, gone.id, alunoB.id],
    });
    expect(byIds.map((row) => row.student_id)).toEqual([alunoB.id]);

    const before = await userB.client.rpc('attendance_history', {
      p_school_id: schoolB.id,
      p_before_class_group_id: g1.id,
      p_before_date: today,
    });
    expect(before.error?.hint).toBe('class_group_not_found');

    const student = await userB.client.rpc('student_attendance_history', {
      p_student_id: streaky.id,
    });
    expect(student.error?.hint).toBe('student_not_found');
    expect(student.data).toBeNull();
  });

  it('usuário sem escola e anon não leem', async () => {
    const noSchool = await userC.client.rpc('attendance_history', { p_school_id: schoolA.id });
    expect(noSchool.error?.code).toBe(PERMISSION_DENIED);
    const noSchoolStudent = await userC.client.rpc('student_attendance_history', {
      p_student_id: streaky.id,
    });
    expect(noSchoolStudent.error?.hint).toBe('student_not_found');

    const anon = anonClient();
    const anonList = await anon.rpc('attendance_history', { p_school_id: schoolA.id });
    expect(anonList.error).not.toBeNull();
    expect(anonList.data).toBeNull();
    const anonStudent = await anon.rpc('student_attendance_history', {
      p_student_id: streaky.id,
    });
    expect(anonStudent.error).not.toBeNull();
    expect(anonStudent.data).toBeNull();
  });
});
