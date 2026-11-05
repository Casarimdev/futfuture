import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  EVERY_DAY,
  FOREIGN_KEY_VIOLATION,
  PERMISSION_DENIED,
  addDays,
  admin,
  adminBackdateEnrollments,
  adminGetAttendance,
  adminGetSession,
  anonClient,
  callCancelSession,
  callSaveAttendance,
  cleanup,
  createClassGroup,
  createSchool,
  createStudent,
  createTestUser,
  saveAttendance,
  todayInSaoPaulo,
  weekdayOf,
  type ClassGroup,
  type School,
  type Student,
  type TestUser,
} from './helpers';

// A: owner da escola A. B: owner da escola B. C: sem escola.
// D: coach da escola A. E: admin da escola A.
let userA: TestUser;
let userB: TestUser;
let userC: TestUser;
let userD: TestUser;
let userE: TestUser;
let schoolA: School;
let schoolB: School;
// Turmas com treino todo dia, para qualquer data servir.
let groupA: ClassGroup;
let groupA2: ClassGroup;
let groupCancel: ClassGroup;
let groupB: ClassGroup;
// Alunos de groupA matriculados há 10 dias.
let ana: Student;
let bia: Student;
let caio: Student;
let alunoCancel: Student;
let alunoB: Student;
const schoolIds: string[] = [];

const today = todayInSaoPaulo();
const yesterday = addDays(today, -1);

function entries(...pairs: [Student, 'present' | 'absent' | 'excused'][]) {
  return pairs.map(([student, status]) => ({ student_id: student.id, status }));
}

interface RosterRow {
  student_id: string;
  name: string;
  status: 'present' | 'absent' | 'excused' | null;
}

/** Lista da chamada com o token do owner A. */
async function roster(classGroupId: string, date: string): Promise<RosterRow[]> {
  const { data, error } = await userA.client.rpc('attendance_roster', {
    p_class_group_id: classGroupId,
    p_date: date,
  });
  if (error) throw error;
  return data as RosterRow[];
}

beforeAll(async () => {
  [userA, userB, userC, userD, userE] = await Promise.all([
    createTestUser('at-a'),
    createTestUser('at-b'),
    createTestUser('at-c'),
    createTestUser('at-d'),
    createTestUser('at-e'),
  ]);

  schoolA = await createSchool(userA, 'Escola A chamada (teste)');
  schoolIds.push(schoolA.id);
  schoolB = await createSchool(userB, 'Escola B chamada (teste)');
  schoolIds.push(schoolB.id);

  const { error } = await userA.client.from('school_members').insert([
    { school_id: schoolA.id, user_id: userD.id, role: 'coach' },
    { school_id: schoolA.id, user_id: userE.id, role: 'admin' },
  ]);
  if (error) throw error;

  groupA = await createClassGroup(userA, schoolA.id, {
    name: 'Todo dia A (teste)',
    weekdays: EVERY_DAY,
  });
  groupA2 = await createClassGroup(userA, schoolA.id, {
    name: 'Todo dia A2 (teste)',
    weekdays: EVERY_DAY,
  });
  groupCancel = await createClassGroup(userA, schoolA.id, {
    name: 'Cancelamentos A (teste)',
    weekdays: EVERY_DAY,
  });
  groupB = await createClassGroup(userB, schoolB.id, {
    name: 'Todo dia B (teste)',
    weekdays: EVERY_DAY,
  });

  ana = await createStudent(userA, schoolA.id, groupA.id, { p_name: 'Ana Chamada (teste)' });
  bia = await createStudent(userA, schoolA.id, groupA.id, { p_name: 'Bia Chamada (teste)' });
  caio = await createStudent(userA, schoolA.id, groupA.id, { p_name: 'Caio Chamada (teste)' });
  alunoCancel = await createStudent(userA, schoolA.id, groupCancel.id, {
    p_name: 'Aluno Cancelamento (teste)',
  });
  alunoB = await createStudent(userB, schoolB.id, groupB.id, { p_name: 'Aluno B chamada (teste)' });
  for (const student of [ana, bia, caio, alunoCancel, alunoB]) {
    await adminBackdateEnrollments(student.id, addDays(today, -10));
  }
});

afterAll(async () => {
  await cleanup(schoolIds);
});

describe('salvar a chamada', () => {
  it('owner salva: o treino nasce na hora e cada aluno vira uma presença', async () => {
    expect(await adminGetSession(groupA.id, today)).toBeNull();
    const result = await saveAttendance(
      userA,
      groupA.id,
      today,
      entries([ana, 'present'], [bia, 'absent'], [caio, 'excused']),
    );
    expect(result.results).toEqual([
      { student_id: ana.id, status: 'saved' },
      { student_id: bia.id, status: 'saved' },
      { student_id: caio.id, status: 'saved' },
    ]);

    const session = await adminGetSession(groupA.id, today);
    expect(session).toMatchObject({
      id: result.session_id,
      school_id: schoolA.id,
      cancelled: false,
      cancel_reason: null,
    });
    const rows = await adminGetAttendance(result.session_id);
    expect(rows.map((row) => [row.student_id, row.status, row.marked_by]).sort()).toEqual(
      [
        [ana.id, 'present', userA.id],
        [bia.id, 'absent', userA.id],
        [caio.id, 'excused', userA.id],
      ].sort(),
    );
  });

  it('mandar a mesma chamada duas vezes não duplica (envio da fila)', async () => {
    const date = addDays(today, -2);
    const payload = entries([ana, 'present'], [bia, 'present']);
    const first = await saveAttendance(userA, groupA.id, date, payload);
    const second = await saveAttendance(userA, groupA.id, date, payload);
    expect(second.session_id).toBe(first.session_id);
    expect(await adminGetAttendance(first.session_id)).toHaveLength(2);
  });

  it('salvar de novo substitui aluno por aluno, com quem salvou por último', async () => {
    const date = addDays(today, -3);
    const first = await saveAttendance(
      userA,
      groupA.id,
      date,
      entries([ana, 'present'], [bia, 'present']),
    );
    // O coach corrige só a Ana; a Bia continua como estava.
    await saveAttendance(userD, groupA.id, date, entries([ana, 'absent']));

    const rows = await adminGetAttendance(first.session_id);
    expect(rows.find((row) => row.student_id === ana.id)).toMatchObject({
      status: 'absent',
      marked_by: userD.id,
    });
    expect(rows.find((row) => row.student_id === bia.id)).toMatchObject({
      status: 'present',
      marked_by: userA.id,
    });
  });

  it('duas pessoas salvando ao mesmo tempo: uma linha por aluno, vale a última', async () => {
    const date = addDays(today, -4);
    const results = await Promise.all([
      callSaveAttendance(userA, groupA.id, date, entries([ana, 'present'])),
      callSaveAttendance(userE, groupA.id, date, entries([ana, 'absent'])),
      callSaveAttendance(userD, groupA.id, date, entries([ana, 'excused'])),
    ]);
    for (const { error } of results) expect(error).toBeNull();
    const session = await adminGetSession(groupA.id, date);
    expect(await adminGetAttendance(session!.id)).toHaveLength(1);
  });

  it('aluno fora da turma volta como erro só na linha dele; os outros gravam', async () => {
    const date = addDays(today, -5);
    const result = await saveAttendance(
      userA,
      groupA.id,
      date,
      entries([ana, 'present'], [alunoCancel, 'present'], [alunoB, 'present']),
    );
    expect(result.results).toEqual([
      { student_id: ana.id, status: 'saved' },
      { student_id: alunoCancel.id, status: 'error', code: 'student_not_enrolled' },
      // Aluno de outra escola: o gatilho não o encontra matriculado.
      { student_id: alunoB.id, status: 'error', code: 'student_not_enrolled' },
    ]);
    const rows = await adminGetAttendance(result.session_id);
    expect(rows.map((row) => row.student_id)).toEqual([ana.id]);
  });

  it('recusa formato inválido sem gravar nada', async () => {
    const date = addDays(today, -6);
    for (const payload of [
      [],
      {},
      [{ student_id: ana.id }],
      [{ student_id: ana.id, status: 'late' }],
      [{ student_id: 'nao-e-uuid', status: 'present' }],
      [{ student_id: ana.id, status: 'present', marked_by: userB.id }],
      entries([ana, 'present'], [ana, 'absent']),
    ]) {
      const { error } = await callSaveAttendance(userA, groupA.id, date, payload);
      expect(error?.hint, JSON.stringify(payload)).toBe('attendance_invalid');
    }
    expect(await adminGetSession(groupA.id, date)).toBeNull();
  });

  it('só dos últimos 7 dias até hoje, e só em dia de treino de turma ativa', async () => {
    const tooOld = await callSaveAttendance(
      userA,
      groupA.id,
      addDays(today, -8),
      entries([ana, 'present']),
    );
    expect(tooOld.error?.hint).toBe('session_too_old');

    const future = await callSaveAttendance(
      userA,
      groupA.id,
      addDays(today, 1),
      entries([ana, 'present']),
    );
    expect(future.error?.hint).toBe('session_in_future');

    const tomorrowOnly = await createClassGroup(userA, schoolA.id, {
      name: 'Só amanhã (teste)',
      weekdays: [(weekdayOf(today) + 1) % 7],
    });
    const notTrainingDay = await callSaveAttendance(
      userA,
      tomorrowOnly.id,
      today,
      entries([ana, 'present']),
    );
    expect(notTrainingDay.error?.hint).toBe('not_training_day');

    const archived = await createClassGroup(userA, schoolA.id, {
      name: 'Arquivada (teste)',
      weekdays: EVERY_DAY,
      active: false,
    });
    const onArchived = await callSaveAttendance(
      userA,
      archived.id,
      today,
      entries([ana, 'present']),
    );
    expect(onArchived.error?.hint).toBe('class_group_archived');

    for (const [groupId, date] of [
      [groupA.id, addDays(today, -8)],
      [groupA.id, addDays(today, 1)],
      [tomorrowOnly.id, today],
      [archived.id, today],
    ] as const) {
      expect(await adminGetSession(groupId, date)).toBeNull();
    }
  });
});

describe('quem entra na lista', () => {
  it('aluno que trocou de turma hoje aparece só na turma nova; ontem, só na antiga', async () => {
    const student = await createStudent(userA, schoolA.id, groupA.id, {
      p_name: 'Troca Hoje (teste)',
    });
    await adminBackdateEnrollments(student.id, addDays(today, -10));
    const { error } = await userA.client.rpc('change_student_class_group', {
      p_student_id: student.id,
      p_from_class_group_id: groupA.id,
      p_to_class_group_id: groupA2.id,
    });
    expect(error).toBeNull();

    async function rosterIds(groupId: string, date: string) {
      const { data, error: rosterError } = await userA.client.rpc('attendance_roster', {
        p_class_group_id: groupId,
        p_date: date,
      });
      expect(rosterError).toBeNull();
      return (data as { student_id: string }[]).map((row) => row.student_id);
    }

    expect(await rosterIds(groupA.id, today)).not.toContain(student.id);
    expect(await rosterIds(groupA2.id, today)).toContain(student.id);
    expect(await rosterIds(groupA.id, yesterday)).toContain(student.id);
    expect(await rosterIds(groupA2.id, yesterday)).not.toContain(student.id);

    // O salvamento segue a mesma regra.
    const old = await saveAttendance(userA, groupA.id, today, entries([student, 'present']));
    expect(old.results).toEqual([
      { student_id: student.id, status: 'error', code: 'student_not_enrolled' },
    ]);
    const current = await saveAttendance(userA, groupA2.id, today, entries([student, 'present']));
    expect(current.results).toEqual([{ student_id: student.id, status: 'saved' }]);
  });

  it('matriculado hoje não aparece ontem', async () => {
    const newcomer = await createStudent(userA, schoolA.id, groupA.id, {
      p_name: 'Novato (teste)',
    });
    expect(await roster(groupA.id, today)).toContainEqual(
      expect.objectContaining({ student_id: newcomer.id }),
    );
    expect((await roster(groupA.id, yesterday)).map((row) => row.student_id)).not.toContain(
      newcomer.id,
    );

    const saved = await saveAttendance(userA, groupA.id, yesterday, entries([newcomer, 'present']));
    expect(saved.results[0]?.code).toBe('student_not_enrolled');
  });

  it('inativado hoje continua na chamada de ontem (e dá para corrigir), mas não na de hoje', async () => {
    const leaving = await createStudent(userA, schoolA.id, groupA.id, { p_name: 'Saindo (teste)' });
    await adminBackdateEnrollments(leaving.id, addDays(today, -10));
    await saveAttendance(userA, groupA.id, yesterday, entries([leaving, 'present']));

    const inactivated = await userA.client
      .from('students')
      .update({ active: false })
      .eq('id', leaving.id);
    expect(inactivated.error).toBeNull();

    expect(await roster(groupA.id, yesterday)).toContainEqual({
      student_id: leaving.id,
      name: 'Saindo (teste)',
      status: 'present',
    });
    expect((await roster(groupA.id, today)).map((row) => row.student_id)).not.toContain(leaving.id);

    const corrected = await saveAttendance(
      userA,
      groupA.id,
      yesterday,
      entries([leaving, 'absent']),
    );
    expect(corrected.results).toEqual([{ student_id: leaving.id, status: 'saved' }]);
    expect(await roster(groupA.id, yesterday)).toContainEqual(
      expect.objectContaining({ student_id: leaving.id, status: 'absent' }),
    );

    const todaySave = await saveAttendance(userA, groupA.id, today, entries([leaving, 'present']));
    expect(todaySave.results).toEqual([
      { student_id: leaving.id, status: 'error', code: 'student_not_enrolled' },
    ]);
  });

  it('a lista traz só id, nome e status salvo, também para o coach', async () => {
    const { data, error } = await userD.client.rpc('attendance_roster', {
      p_class_group_id: groupA.id,
      p_date: today,
    });
    expect(error).toBeNull();
    const rows = data as Record<string, unknown>[];
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows)
      expect(Object.keys(row).sort()).toEqual(['name', 'status', 'student_id']);
    expect(rows.find((row) => row.student_id === bia.id)).toEqual({
      student_id: bia.id,
      name: 'Bia Chamada (teste)',
      status: 'absent',
    });
  });
});

describe('cancelar treino', () => {
  it('cancela um dia futuro com motivo e descancela', async () => {
    const date = addDays(today, 5);
    const { data, error } = await callCancelSession(
      userD,
      groupCancel.id,
      date,
      '  Feriado (teste)  ',
    );
    expect(error).toBeNull();
    expect(data).toMatchObject({ cancelled: true, cancel_reason: 'Feriado (teste)', date });

    // Dia futuro continua sem chamada, mesmo descancelado.
    const back = await userD.client.rpc('uncancel_session', {
      p_class_group_id: groupCancel.id,
      p_date: date,
    });
    expect(back.error).toBeNull();
    expect(await adminGetSession(groupCancel.id, date)).toMatchObject({
      cancelled: false,
      cancel_reason: null,
    });
    const future = await callSaveAttendance(
      userA,
      groupCancel.id,
      date,
      entries([alunoCancel, 'present']),
    );
    expect(future.error?.hint).toBe('session_in_future');
  });

  it('não cancela além de 30 dias, antes de 7 dias atrás, nem sem motivo', async () => {
    expect((await callCancelSession(userA, groupCancel.id, addDays(today, 31))).error?.hint).toBe(
      'session_too_far',
    );
    expect((await callCancelSession(userA, groupCancel.id, addDays(today, -8))).error?.hint).toBe(
      'session_too_old',
    );
    for (const reason of [null, '', '   ', 'x'.repeat(201)]) {
      const { error } = await callCancelSession(userA, groupCancel.id, addDays(today, 2), reason);
      expect(error?.hint, String(reason)).toBe('cancel_reason_invalid');
    }
    expect(await adminGetSession(groupCancel.id, addDays(today, 31))).toBeNull();
    expect(await adminGetSession(groupCancel.id, addDays(today, 2))).toBeNull();
  });

  it('treino cancelado não recebe chamada; descancelado, recebe', async () => {
    const date = addDays(today, -1);
    expect((await callCancelSession(userA, groupCancel.id, date)).error).toBeNull();
    const refused = await callSaveAttendance(
      userA,
      groupCancel.id,
      date,
      entries([alunoCancel, 'present']),
    );
    expect(refused.error?.hint).toBe('session_cancelled');
    const session = await adminGetSession(groupCancel.id, date);
    expect(await adminGetAttendance(session!.id)).toEqual([]);

    // Nem direto pelo PostgREST.
    const direct = await userA.client.from('attendance').insert({
      school_id: schoolA.id,
      session_id: session!.id,
      student_id: alunoCancel.id,
      status: 'present',
    });
    expect(direct.error?.hint).toBe('session_cancelled');

    expect(
      (
        await userA.client.rpc('uncancel_session', {
          p_class_group_id: groupCancel.id,
          p_date: date,
        })
      ).error,
    ).toBeNull();
    const saved = await saveAttendance(
      userA,
      groupCancel.id,
      date,
      entries([alunoCancel, 'present']),
    );
    expect(saved.results[0]?.status).toBe('saved');
  });

  it('treino com chamada não cancela, nem direto pelo PostgREST', async () => {
    const date = addDays(today, -2);
    const saved = await saveAttendance(
      userA,
      groupCancel.id,
      date,
      entries([alunoCancel, 'absent']),
    );
    const viaRpc = await callCancelSession(userA, groupCancel.id, date);
    expect(viaRpc.error?.hint).toBe('session_has_attendance');
    const direct = await userA.client
      .from('sessions')
      .update({ cancelled: true, cancel_reason: 'Chuva (teste)' })
      .eq('id', saved.session_id);
    expect(direct.error?.hint).toBe('session_has_attendance');
    expect(await adminGetSession(groupCancel.id, date)).toMatchObject({ cancelled: false });
  });

  it('descancelar treino que não está cancelado avisa', async () => {
    const { error } = await userA.client.rpc('uncancel_session', {
      p_class_group_id: groupCancel.id,
      p_date: addDays(today, -2),
    });
    expect(error?.hint).toBe('session_not_cancelled');
  });
});

describe('escrita direta pelo PostgREST', () => {
  it('as regras de dia valem também sem as funções', async () => {
    const insert = (date: string, extra: Record<string, unknown> = {}) =>
      userA.client
        .from('sessions')
        .insert({ school_id: schoolA.id, class_group_id: groupA2.id, date, ...extra });
    expect((await insert(addDays(today, -8))).error?.hint).toBe('session_too_old');
    expect((await insert(addDays(today, 3))).error?.hint).toBe('session_in_future');
    expect((await insert(addDays(today, 3), { cancelled: true })).error?.code).toBe('23514');
  });

  it('presença de aluno fora da turma é recusada', async () => {
    const session = await adminGetSession(groupA.id, today);
    const { error } = await userA.client.from('attendance').insert({
      school_id: schoolA.id,
      session_id: session!.id,
      student_id: alunoCancel.id,
      status: 'present',
    });
    expect(error?.hint).toBe('student_not_enrolled');
  });

  it('ninguém escolhe marked_by, marked_at nem muda treino, aluno, turma ou dia', async () => {
    const session = await adminGetSession(groupA.id, today);
    const spoof = await userA.client.from('attendance').insert({
      school_id: schoolA.id,
      session_id: session!.id,
      student_id: ana.id,
      status: 'present',
      marked_by: userB.id,
    });
    expect(spoof.error?.code).toBe(PERMISSION_DENIED);

    for (const change of [
      { marked_by: userB.id },
      { marked_at: '2020-01-01T00:00:00Z' },
      { student_id: bia.id },
    ]) {
      const { error } = await userA.client
        .from('attendance')
        .update(change)
        .eq('session_id', session!.id)
        .eq('student_id', ana.id);
      expect(error?.code, JSON.stringify(change)).toBe(PERMISSION_DENIED);
    }
    for (const change of [
      { date: yesterday },
      { class_group_id: groupA2.id },
      { school_id: schoolB.id },
    ]) {
      const { error } = await userA.client.from('sessions').update(change).eq('id', session!.id);
      expect(error?.code, JSON.stringify(change)).toBe(PERMISSION_DENIED);
    }
    expect(
      (await adminGetAttendance(session!.id)).find((row) => row.student_id === ana.id),
    ).toMatchObject({ marked_by: userA.id });
  });

  it('ninguém apaga treino nem presença', async () => {
    const session = await adminGetSession(groupA.id, today);
    for (const user of [userA, userE, userD]) {
      const sessions = await user.client.from('sessions').delete().eq('id', session!.id);
      expect(sessions.error?.code).toBe(PERMISSION_DENIED);
      const attendance = await user.client
        .from('attendance')
        .delete()
        .eq('session_id', session!.id);
      expect(attendance.error?.code).toBe(PERMISSION_DENIED);
    }
    expect(await adminGetAttendance(session!.id)).toHaveLength(3);
  });
});

describe('isolamento entre escolas', () => {
  it('B não lê treinos nem presenças de A', async () => {
    const sessions = await userB.client.from('sessions').select('id').eq('school_id', schoolA.id);
    expect(sessions.error).toBeNull();
    expect(sessions.data).toEqual([]);
    const attendance = await userB.client
      .from('attendance')
      .select('id')
      .eq('school_id', schoolA.id);
    expect(attendance.error).toBeNull();
    expect(attendance.data).toEqual([]);
    const roster = await userB.client.rpc('attendance_roster', {
      p_class_group_id: groupA.id,
      p_date: today,
    });
    expect(roster.data).toEqual([]);
  });

  it('B não abre, não salva, não cancela nem descancela treino de A', async () => {
    const date = addDays(today, -6);
    const calls = [
      userB.client.rpc('open_session', { p_class_group_id: groupA.id, p_date: date }),
      callSaveAttendance(userB, groupA.id, date, entries([ana, 'absent'])),
      callCancelSession(userB, groupA.id, date),
      userB.client.rpc('uncancel_session', { p_class_group_id: groupA.id, p_date: date }),
    ];
    for (const { error } of await Promise.all(calls)) {
      expect(error?.hint).toBe('class_group_not_found');
    }
    expect(await adminGetSession(groupA.id, date)).toBeNull();
  });

  it('B não insere treino nem presença na escola A, nem altera os de A', async () => {
    const session = await adminGetSession(groupA.id, today);
    const insertSession = await userB.client
      .from('sessions')
      .insert({ school_id: schoolA.id, class_group_id: groupA.id, date: addDays(today, -6) });
    expect(insertSession.error?.code).toBe(PERMISSION_DENIED);

    const insertAttendance = await userB.client.from('attendance').insert({
      school_id: schoolA.id,
      session_id: session!.id,
      student_id: ana.id,
      status: 'absent',
    });
    expect(insertAttendance.error?.code).toBe(PERMISSION_DENIED);

    const updateSession = await userB.client
      .from('sessions')
      .update({ cancelled: true, cancel_reason: 'Invasão (teste)' })
      .eq('id', session!.id)
      .select('id');
    expect(updateSession.data ?? []).toEqual([]);
    const updateAttendance = await userB.client
      .from('attendance')
      .update({ status: 'absent' })
      .eq('session_id', session!.id)
      .select('id');
    expect(updateAttendance.data ?? []).toEqual([]);

    const deleteAttendance = await userB.client
      .from('attendance')
      .delete()
      .eq('session_id', session!.id);
    expect(deleteAttendance.error?.code).toBe(PERMISSION_DENIED);

    expect(await adminGetSession(groupA.id, today)).toMatchObject({ cancelled: false });
    expect(
      (await adminGetAttendance(session!.id)).find((row) => row.student_id === ana.id),
    ).toMatchObject({ status: 'present' });
  });

  it('A não liga treino seu a turma de B, nem presença sua a aluno de B', async () => {
    // Turma de B com a escola A: o gatilho não acha a turma e a FK composta recusa.
    const crossSession = await userA.client
      .from('sessions')
      .insert({ school_id: schoolA.id, class_group_id: groupB.id, date: today });
    expect(crossSession.error?.code).toBe(FOREIGN_KEY_VIOLATION);

    const session = await adminGetSession(groupA.id, today);
    const crossStudent = await userA.client.from('attendance').insert({
      school_id: schoolA.id,
      session_id: session!.id,
      student_id: alunoB.id,
      status: 'present',
    });
    expect(crossStudent.error).not.toBeNull();
    expect((await adminGetAttendance(session!.id)).map((row) => row.student_id)).not.toContain(
      alunoB.id,
    );
  });

  it('usuário sem escola e anon não fazem nada', async () => {
    const date = addDays(today, -6);
    const noSchool = await callSaveAttendance(userC, groupA.id, date, entries([ana, 'present']));
    expect(noSchool.error?.hint).toBe('class_group_not_found');
    const read = await userC.client.from('sessions').select('id');
    expect(read.data).toEqual([]);

    const anon = anonClient();
    for (const fn of [
      'open_session',
      'save_attendance',
      'cancel_session',
      'uncancel_session',
      'attendance_roster',
    ]) {
      const { error } = await anon.rpc(fn, { p_class_group_id: groupA.id, p_date: date });
      expect(error, fn).not.toBeNull();
    }
    for (const table of ['sessions', 'attendance']) {
      const { data } = await anon.from(table).select('id');
      expect(data ?? [], table).toEqual([]);
    }
    expect(await adminGetSession(groupA.id, date)).toBeNull();
  });
});

describe('apagar a escola', () => {
  it('remove treinos e presenças em cascata', async () => {
    const owner = await createTestUser('at-cascade');
    const school = await createSchool(owner, 'Escola cascade chamada (teste)');
    schoolIds.push(school.id);
    const group = await createClassGroup(owner, school.id, { weekdays: EVERY_DAY });
    const student = await createStudent(owner, school.id, group.id);
    const saved = await saveAttendance(owner, group.id, today, [
      { student_id: student.id, status: 'present' },
    ]);
    expect(await adminGetAttendance(saved.session_id)).toHaveLength(1);

    const { error } = await admin.from('schools').delete().eq('id', school.id);
    expect(error).toBeNull();
    expect(await adminGetSession(group.id, today)).toBeNull();
    expect(await adminGetAttendance(saved.session_id)).toEqual([]);
  });
});
