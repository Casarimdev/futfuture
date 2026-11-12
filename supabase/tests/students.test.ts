import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CHECK_VIOLATION,
  FOREIGN_KEY_VIOLATION,
  PERMISSION_DENIED,
  admin,
  adminGetClassGroup,
  adminGetEnrollments,
  adminGetGuardian,
  adminGetPersonalData,
  adminGetStudent,
  adminOpenClassGroupIds,
  anonClient,
  cleanup,
  createClassGroup,
  createSchool,
  createStudent,
  createStudentArgs,
  createTestUser,
  fakePhone,
  type ClassGroup,
  type School,
  type Student,
  type TestUser,
  addMember,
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
let groupA1: ClassGroup;
let groupA2: ClassGroup;
let groupB: ClassGroup;
let studentA: Student;
let studentB: Student;
const schoolIds: string[] = [];

/** Hoje no fuso da escola (America/Sao_Paulo), como `YYYY-MM-DD`. */
function todayInSaoPaulo(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
}

beforeAll(async () => {
  [userA, userB, userC, userD, userE] = await Promise.all([
    createTestUser('st-a'),
    createTestUser('st-b'),
    createTestUser('st-c'),
    createTestUser('st-d'),
    createTestUser('st-e'),
  ]);

  schoolA = await createSchool(userA, 'Escola A alunos (teste)');
  schoolIds.push(schoolA.id);
  schoolB = await createSchool(userB, 'Escola B alunos (teste)');
  schoolIds.push(schoolB.id);

  await addMember(userA, schoolA.id, userD, 'coach');
  await addMember(userA, schoolA.id, userE, 'admin');

  groupA1 = await createClassGroup(userA, schoolA.id, { name: 'Sub-9 A (teste)' });
  groupA2 = await createClassGroup(userA, schoolA.id, { name: 'Sub-11 A (teste)' });
  groupB = await createClassGroup(userB, schoolB.id, { name: 'Sub-9 B (teste)' });

  studentA = await createStudent(userA, schoolA.id, groupA1.id, { p_name: 'Aluno A (teste)' });
  studentB = await createStudent(userB, schoolB.id, groupB.id, { p_name: 'Aluno B (teste)' });
});

afterAll(async () => {
  await cleanup(schoolIds);
});

describe('cadastro de aluno', () => {
  it('owner cadastra com só nome, turma e nome e telefone do responsável', async () => {
    expect(studentA).toMatchObject({
      school_id: schoolA.id,
      name: 'Aluno A (teste)',
      active: true,
    });
    // Sem dado pessoal: o aluno não ganha linha em student_personal_data.
    expect(await adminGetPersonalData(studentA.id)).toBeNull();
    const enrollments = await adminGetEnrollments(studentA.id);
    expect(enrollments).toEqual([
      expect.objectContaining({
        school_id: schoolA.id,
        class_group_id: groupA1.id,
        start_date: todayInSaoPaulo(),
        end_date: null,
      }),
    ]);
  });

  it('admin cadastra com os dados opcionais', async () => {
    const student = await createStudent(userE, schoolA.id, groupA2.id, {
      p_birth_date: '2016-05-10',
      p_document: '52998224725',
      p_guardian_email: 'resp@example.test',
      p_guardian_document: '11144477735',
    });
    // O retorno (row de students) não traz mais os dados pessoais; eles ficam na tabela restrita.
    expect(student).not.toHaveProperty('birth_date');
    expect(student).not.toHaveProperty('document');
    expect(await adminGetPersonalData(student.id)).toMatchObject({
      school_id: schoolA.id,
      birth_date: '2016-05-10',
      document: '52998224725',
      notes: null,
    });
    expect(await adminGetGuardian(student.guardian_id)).toMatchObject({
      email: 'resp@example.test',
      document: '11144477735',
    });
  });

  it('irmãos com o mesmo telefone ficam no mesmo responsável, sem mudar os dados dele', async () => {
    const phone = fakePhone();
    const first = await createStudent(userA, schoolA.id, groupA1.id, {
      p_name: 'Irmão 1 (teste)',
      p_guardian_name: 'Mãe dos irmãos (teste)',
      p_guardian_phone: phone,
    });
    const second = await createStudent(userA, schoolA.id, groupA2.id, {
      p_name: 'Irmão 2 (teste)',
      p_guardian_name: 'Outro nome (teste)',
      p_guardian_phone: phone,
      p_guardian_email: 'outro@example.test',
    });
    expect(second.guardian_id).toBe(first.guardian_id);
    expect(await adminGetGuardian(first.guardian_id)).toMatchObject({
      name: 'Mãe dos irmãos (teste)',
      phone,
      email: null,
    });
  });

  it('dois cadastros ao mesmo tempo com o mesmo telefone criam um responsável só', async () => {
    const phone = fakePhone();
    const results = await Promise.all(
      [1, 2, 3].map((n) =>
        userA.client.rpc(
          'create_student',
          createStudentArgs(schoolA.id, groupA1.id, {
            p_name: `Simultâneo ${n} (teste)`,
            p_guardian_phone: phone,
          }),
        ),
      ),
    );
    for (const { error } of results) expect(error).toBeNull();
    const guardianIds = new Set(results.map(({ data }) => (data as Student).guardian_id));
    expect(guardianIds.size).toBe(1);

    const { data } = await admin
      .from('guardians')
      .select('id')
      .eq('school_id', schoolA.id)
      .eq('phone', phone);
    expect(data).toHaveLength(1);
  });

  it('o mesmo telefone em outra escola é outro responsável', async () => {
    const phone = fakePhone();
    const inA = await createStudent(userA, schoolA.id, groupA1.id, { p_guardian_phone: phone });
    const inB = await createStudent(userB, schoolB.id, groupB.id, { p_guardian_phone: phone });
    expect(inB.guardian_id).not.toBe(inA.guardian_id);
    expect((await adminGetGuardian(inB.guardian_id))?.school_id).toBe(schoolB.id);
  });

  it('não cadastra em turma arquivada', async () => {
    const group = await createClassGroup(userA, schoolA.id, { name: 'Arquivada (teste)' });
    await userA.client.from('class_groups').update({ active: false }).eq('id', group.id);
    const { error } = await userA.client.rpc(
      'create_student',
      createStudentArgs(schoolA.id, group.id, { p_name: 'Não entra (teste)' }),
    );
    expect(error?.hint).toBe('class_group_archived');
    const { data } = await admin.from('students').select('id').eq('name', 'Não entra (teste)');
    expect(data).toEqual([]);
  });
});

describe('dados pessoais do aluno (student_personal_data)', () => {
  let withData: Student;

  beforeAll(async () => {
    withData = await createStudent(userA, schoolA.id, groupA1.id, {
      p_name: 'Com dados pessoais (teste)',
      p_birth_date: '2016-02-29',
      p_document: '52998224725',
    });
  });

  it('as colunas saíram de students: ninguém as lê ali', async () => {
    for (const user of [userA, userD]) {
      const { error } = await user.client.from('students').select('id, birth_date').limit(1);
      expect(error?.code).toBe('42703');
    }
    const { error } = await admin.from('students').select('document').limit(1);
    expect(error?.code).toBe('42703');
  });

  it('owner e admin leem, também embutido no aluno', async () => {
    for (const user of [userA, userE]) {
      const { data, error } = await user.client
        .from('students')
        .select('id, personal:student_personal_data(birth_date, document)')
        .eq('id', withData.id)
        .single();
      expect(error).toBeNull();
      expect(data).toEqual({
        id: withData.id,
        // FK composta (aluno, escola): o PostgREST embute como lista, com no máximo uma linha.
        personal: [{ birth_date: '2016-02-29', document: '52998224725' }],
      });
    }
  });

  it('o coach não lê CPF nem data de nascimento, nem embutidos no aluno', async () => {
    const direct = await userD.client
      .from('student_personal_data')
      .select('student_id, birth_date, document, notes');
    expect(direct.error).toBeNull();
    expect(direct.data).toEqual([]);

    const embedded = await userD.client
      .from('students')
      .select('id, personal:student_personal_data(birth_date, document)')
      .eq('id', withData.id);
    expect(embedded.error).toBeNull();
    expect(embedded.data).toEqual([{ id: withData.id, personal: [] }]);
  });

  it('o coach não insere nem altera dados pessoais', async () => {
    const plain = await createStudent(userA, schoolA.id, groupA1.id);
    const inserted = await userD.client
      .from('student_personal_data')
      .insert({ student_id: plain.id, school_id: schoolA.id, birth_date: '2010-01-01' });
    expect(inserted.error?.code).toBe(PERMISSION_DENIED);
    expect(await adminGetPersonalData(plain.id)).toBeNull();

    const updated = await userD.client
      .from('student_personal_data')
      .update({ document: '11144477735' })
      .eq('student_id', withData.id)
      .select('student_id');
    expect(updated.data).toEqual([]);
    expect((await adminGetPersonalData(withData.id))?.document).toBe('52998224725');
  });

  it('admin grava direto (insert e update), mas ninguém apaga', async () => {
    const plain = await createStudent(userA, schoolA.id, groupA1.id);
    const inserted = await userE.client
      .from('student_personal_data')
      .insert({ student_id: plain.id, school_id: schoolA.id, notes: 'Observação (teste)' });
    expect(inserted.error).toBeNull();

    const updated = await userE.client
      .from('student_personal_data')
      .update({ birth_date: '2014-07-01' })
      .eq('student_id', plain.id)
      .select('birth_date');
    expect(updated.data).toEqual([{ birth_date: '2014-07-01' }]);

    const deleted = await userA.client
      .from('student_personal_data')
      .delete()
      .eq('student_id', plain.id);
    expect(deleted.error?.code).toBe(PERMISSION_DENIED);
    expect(await adminGetPersonalData(plain.id)).not.toBeNull();
  });

  it('ninguém muda o aluno ou a escola de uma linha', async () => {
    const { error } = await userA.client
      .from('student_personal_data')
      .update({ school_id: schoolB.id })
      .eq('student_id', withData.id);
    expect(error?.code).toBe(PERMISSION_DENIED);
  });

  it('A não lê, não insere e não altera os dados pessoais da escola B', async () => {
    const studentWithB = await createStudent(userB, schoolB.id, groupB.id, {
      p_birth_date: '2015-03-03',
    });

    const read = await userA.client
      .from('student_personal_data')
      .select('student_id')
      .eq('student_id', studentWithB.id);
    expect(read.error).toBeNull();
    expect(read.data).toEqual([]);

    // Na escola B, com o aluno de B: o RLS recusa.
    const intoB = await userA.client
      .from('student_personal_data')
      .insert({ student_id: studentB.id, school_id: schoolB.id, birth_date: '2010-01-01' });
    expect(intoB.error?.code).toBe(PERMISSION_DENIED);

    // Na escola A, apontando para o aluno de B: a FK composta recusa.
    const mixed = await userA.client
      .from('student_personal_data')
      .insert({ student_id: studentB.id, school_id: schoolA.id, birth_date: '2010-01-01' });
    expect(mixed.error?.code).toBe(FOREIGN_KEY_VIOLATION);
    expect(await adminGetPersonalData(studentB.id)).toBeNull();

    const updated = await userA.client
      .from('student_personal_data')
      .update({ birth_date: '2000-01-01' })
      .eq('student_id', studentWithB.id)
      .select('student_id');
    expect(updated.data).toEqual([]);
    expect((await adminGetPersonalData(studentWithB.id))?.birth_date).toBe('2015-03-03');
  });

  it('os alunos do seed com data de nascimento continuam com ela (com o seed no dev)', async (ctx) => {
    const seeded: Record<string, string> = {
      '00000000-0000-4000-8000-0000000000e1': '2017-03-12',
      '00000000-0000-4000-8000-0000000000e3': '2013-08-01',
      '00000000-0000-4000-8000-0000000000f1': '2015-11-20',
    };
    const { data, error } = await admin.from('students').select('id').in('id', Object.keys(seeded));
    if (error) throw error;
    // Sem o seed carregado não há o que conferir (ver supabase/tests/sql/personal-data-counts.sql).
    if (data.length === 0) {
      ctx.skip();
      return;
    }
    for (const [id, birthDate] of Object.entries(seeded)) {
      expect((await adminGetPersonalData(id))?.birth_date).toBe(birthDate);
    }
  });
});

describe('o coach', () => {
  it('lê alunos e matrículas da escola', async () => {
    const students = await userD.client.from('students').select('id, name').eq('id', studentA.id);
    expect(students.error).toBeNull();
    expect(students.data).toEqual([{ id: studentA.id, name: 'Aluno A (teste)' }]);

    const enrollments = await userD.client
      .from('enrollments')
      .select('class_group_id')
      .eq('student_id', studentA.id);
    expect(enrollments.error).toBeNull();
    expect(enrollments.data).toEqual([{ class_group_id: groupA1.id }]);
  });

  it('não lê os responsáveis (telefone, CPF, e-mail), nem embutidos no aluno', async () => {
    const guardians = await userD.client.from('guardians').select('id, phone');
    expect(guardians.error).toBeNull();
    expect(guardians.data).toEqual([]);

    const embedded = await userD.client
      .from('students')
      .select('id, guardian:guardians(name, phone)')
      .eq('id', studentA.id);
    expect(embedded.error).toBeNull();
    expect(embedded.data).toEqual([{ id: studentA.id, guardian: null }]);

    // O owner vê.
    const owner = await userA.client
      .from('students')
      .select('guardian:guardians(name)')
      .eq('id', studentA.id)
      .single();
    expect(owner.data).toEqual({ guardian: { name: 'Responsável (teste)' } });
  });

  it('não cadastra, não edita, não matricula e não arquiva turma', async () => {
    const created = await userD.client.rpc(
      'create_student',
      createStudentArgs(schoolA.id, groupA1.id),
    );
    expect(created.error?.code).toBe(PERMISSION_DENIED);

    const direct = await userD.client
      .from('students')
      .update({ name: 'Mudado' })
      .eq('id', studentA.id)
      .select('id');
    expect(direct.data).toEqual([]);

    const updated = await userD.client.rpc('update_student', {
      p_student_id: studentA.id,
      p_name: 'Mudado pelo coach',
      p_guardian_name: 'X',
      p_guardian_phone: fakePhone(),
    });
    expect(updated.error?.code).toBe(PERMISSION_DENIED);

    for (const [fn, args] of [
      ['enroll_student', { p_student_id: studentA.id, p_class_group_id: groupA2.id }],
      [
        'remove_student_from_class_group',
        { p_student_id: studentA.id, p_class_group_id: groupA1.id },
      ],
      [
        'change_student_class_group',
        {
          p_student_id: studentA.id,
          p_from_class_group_id: groupA1.id,
          p_to_class_group_id: groupA2.id,
        },
      ],
      ['archive_class_group', { p_class_group_id: groupA1.id }],
    ] as const) {
      const { error } = await userD.client.rpc(fn, args);
      expect(error?.code, fn).toBe(PERMISSION_DENIED);
    }

    const inserted = await userD.client
      .from('enrollments')
      .insert({ school_id: schoolA.id, student_id: studentA.id, class_group_id: groupA2.id });
    expect(inserted.error?.code).toBe(PERMISSION_DENIED);

    expect((await adminGetStudent(studentA.id))?.name).toBe('Aluno A (teste)');
    expect(await adminOpenClassGroupIds(studentA.id)).toEqual([groupA1.id]);
    expect((await adminGetClassGroup(groupA1.id))?.active).toBe(true);
  });
});

describe('nada se apaga pelo app', () => {
  it('ninguém apaga aluno, responsável nem matrícula', async () => {
    for (const user of [userA, userE, userD]) {
      for (const [table, id] of [
        ['students', studentA.id],
        ['guardians', studentA.guardian_id],
        ['enrollments', null],
      ] as const) {
        const query = user.client.from(table).delete();
        const { error } = await (id ? query.eq('id', id) : query.eq('student_id', studentA.id));
        expect(error?.code, `${table}`).toBe(PERMISSION_DENIED);
      }
    }
    expect(await adminGetStudent(studentA.id)).not.toBeNull();
    expect(await adminGetGuardian(studentA.guardian_id)).not.toBeNull();
    expect(await adminGetEnrollments(studentA.id)).toHaveLength(1);
  });

  it('o usuário não escolhe id, created_at, user_id nem a data de início', async () => {
    const guardian = await userA.client.from('guardians').insert({
      school_id: schoolA.id,
      name: 'Com user_id',
      phone: fakePhone(),
      user_id: userA.id,
    });
    expect(guardian.error?.code).toBe(PERMISSION_DENIED);

    const enrollment = await userA.client.from('enrollments').insert({
      school_id: schoolA.id,
      student_id: studentA.id,
      class_group_id: groupA2.id,
      start_date: '2020-01-01',
    });
    expect(enrollment.error?.code).toBe(PERMISSION_DENIED);
  });
});

describe('isolamento entre escolas', () => {
  it('A não lê alunos, responsáveis nem matrículas de B', async () => {
    for (const table of ['students', 'guardians', 'enrollments']) {
      const { data, error } = await userA.client.from(table).select('school_id');
      expect(error).toBeNull();
      expect(data?.length).toBeGreaterThan(0);
      expect(
        data?.every((row) => row.school_id === schoolA.id),
        table,
      ).toBe(true);
    }
    const direct = await userA.client.from('students').select('id').eq('id', studentB.id);
    expect(direct.data).toEqual([]);
  });

  it('A não cadastra aluno na escola B, nem pela função nem direto', async () => {
    const rpc = await userA.client.rpc('create_student', createStudentArgs(schoolB.id, groupB.id));
    expect(rpc.error?.code).toBe(PERMISSION_DENIED);

    const guardian = await userA.client
      .from('guardians')
      .insert({ school_id: schoolB.id, name: 'Invasor', phone: fakePhone() });
    expect(guardian.error?.code).toBe(PERMISSION_DENIED);

    const student = await userA.client
      .from('students')
      .insert({ school_id: schoolB.id, name: 'Invasor', guardian_id: studentB.guardian_id });
    expect(student.error?.code).toBe(PERMISSION_DENIED);
  });

  it('A não liga um aluno seu a um responsável de B', async () => {
    const { error } = await userA.client.from('students').insert({
      school_id: schoolA.id,
      name: 'Ligado a B (teste)',
      guardian_id: studentB.guardian_id,
    });
    expect(error?.code).toBe(FOREIGN_KEY_VIOLATION);
    const { data } = await admin.from('students').select('id').eq('name', 'Ligado a B (teste)');
    expect(data).toEqual([]);
  });

  it('A não matricula aluno seu em turma de B, nem aluno de B em turma sua', async () => {
    const byRpc = await userA.client.rpc('enroll_student', {
      p_student_id: studentA.id,
      p_class_group_id: groupB.id,
    });
    expect(byRpc.error?.code).toBe(FOREIGN_KEY_VIOLATION);

    const create = await userA.client.rpc(
      'create_student',
      createStudentArgs(schoolA.id, groupB.id),
    );
    expect(create.error?.code).toBe(FOREIGN_KEY_VIOLATION);

    const attempts = [
      { school_id: schoolA.id, student_id: studentA.id, class_group_id: groupB.id },
      { school_id: schoolA.id, student_id: studentB.id, class_group_id: groupA1.id },
      { school_id: schoolB.id, student_id: studentB.id, class_group_id: groupB.id },
    ];
    for (const row of attempts) {
      const { error } = await userA.client.from('enrollments').insert(row);
      expect([FOREIGN_KEY_VIOLATION, PERMISSION_DENIED]).toContain(error?.code);
    }
    expect(await adminOpenClassGroupIds(studentA.id)).toEqual([groupA1.id]);
    expect(await adminOpenClassGroupIds(studentB.id)).toEqual([groupB.id]);
  });

  it('A não altera, não inativa e não mexe nas turmas de aluno de B', async () => {
    const direct = await userA.client
      .from('students')
      .update({ name: 'Invadido', active: false })
      .eq('id', studentB.id)
      .select('id');
    expect(direct.data).toEqual([]);

    const guardian = await userA.client
      .from('guardians')
      .update({ phone: fakePhone() })
      .eq('id', studentB.guardian_id)
      .select('id');
    expect(guardian.data).toEqual([]);

    const closed = await userA.client
      .from('enrollments')
      .update({ end_date: todayInSaoPaulo() })
      .eq('student_id', studentB.id)
      .select('id');
    expect(closed.data).toEqual([]);

    for (const [fn, args] of [
      [
        'update_student',
        {
          p_student_id: studentB.id,
          p_name: 'Invadido',
          p_guardian_name: 'X',
          p_guardian_phone: fakePhone(),
        },
      ],
      ['enroll_student', { p_student_id: studentB.id, p_class_group_id: groupA1.id }],
      [
        'remove_student_from_class_group',
        { p_student_id: studentB.id, p_class_group_id: groupB.id },
      ],
      [
        'change_student_class_group',
        {
          p_student_id: studentB.id,
          p_from_class_group_id: groupB.id,
          p_to_class_group_id: groupA1.id,
        },
      ],
    ] as const) {
      const { error } = await userA.client.rpc(fn, args);
      expect(error?.hint, fn).toBe('student_not_found');
    }

    expect(await adminGetStudent(studentB.id)).toMatchObject({
      name: 'Aluno B (teste)',
      active: true,
    });
    expect(await adminOpenClassGroupIds(studentB.id)).toEqual([groupB.id]);
  });

  it('B não arquiva turma de A', async () => {
    const { error } = await userB.client.rpc('archive_class_group', {
      p_class_group_id: groupA1.id,
    });
    expect(error?.hint).toBe('class_group_not_found');
    expect((await adminGetClassGroup(groupA1.id))?.active).toBe(true);
    expect(await adminOpenClassGroupIds(studentA.id)).toEqual([groupA1.id]);
  });

  it('A não move aluno, responsável nem matrícula para a escola B', async () => {
    for (const [table, id] of [
      ['students', studentA.id],
      ['guardians', studentA.guardian_id],
    ] as const) {
      const { error } = await userA.client
        .from(table)
        .update({ school_id: schoolB.id })
        .eq('id', id);
      expect(error?.code, table).toBe(PERMISSION_DENIED);
    }
    const enrollment = await userA.client
      .from('enrollments')
      .update({ school_id: schoolB.id, class_group_id: groupB.id })
      .eq('student_id', studentA.id);
    expect(enrollment.error?.code).toBe(PERMISSION_DENIED);
    expect((await adminGetStudent(studentA.id))?.school_id).toBe(schoolA.id);
  });

  it('usuário sem escola e sem login não leem nada', async () => {
    for (const table of ['students', 'guardians', 'enrollments']) {
      const { data, error } = await userC.client.from(table).select('id');
      expect(error).toBeNull();
      expect(data).toEqual([]);

      const anon = await anonClient().from(table).select('id');
      if (anon.error) {
        expect(anon.error.code).toBe(PERMISSION_DENIED);
      } else {
        expect(anon.data).toEqual([]);
      }
    }
    const rpc = await anonClient().rpc('create_student', createStudentArgs(schoolA.id, groupA1.id));
    expect(rpc.error).not.toBeNull();
  });
});

describe('matrículas', () => {
  it('aluno em duas turmas; a mesma turma duas vezes não', async () => {
    const student = await createStudent(userA, schoolA.id, groupA1.id);
    const second = await userA.client.rpc('enroll_student', {
      p_student_id: student.id,
      p_class_group_id: groupA2.id,
    });
    expect(second.error).toBeNull();
    expect(await adminOpenClassGroupIds(student.id)).toEqual([groupA1.id, groupA2.id].sort());

    const again = await userA.client.rpc('enroll_student', {
      p_student_id: student.id,
      p_class_group_id: groupA1.id,
    });
    expect(again.error?.hint).toBe('already_enrolled');

    const direct = await userA.client
      .from('enrollments')
      .insert({ school_id: schoolA.id, student_id: student.id, class_group_id: groupA1.id });
    expect(direct.error?.code).toBe('23505');
  });

  it('trocar de turma encerra uma, abre a outra e guarda o histórico', async () => {
    const student = await createStudent(userA, schoolA.id, groupA1.id);
    const { error } = await userA.client.rpc('change_student_class_group', {
      p_student_id: student.id,
      p_from_class_group_id: groupA1.id,
      p_to_class_group_id: groupA2.id,
    });
    expect(error).toBeNull();
    const enrollments = await adminGetEnrollments(student.id);
    expect(enrollments).toEqual([
      expect.objectContaining({ class_group_id: groupA1.id, end_date: todayInSaoPaulo() }),
      expect.objectContaining({ class_group_id: groupA2.id, end_date: null }),
    ]);
  });

  it('trocar para uma turma em que já está não muda nada', async () => {
    const student = await createStudent(userA, schoolA.id, groupA1.id);
    await userA.client.rpc('enroll_student', {
      p_student_id: student.id,
      p_class_group_id: groupA2.id,
    });
    const { error } = await userA.client.rpc('change_student_class_group', {
      p_student_id: student.id,
      p_from_class_group_id: groupA1.id,
      p_to_class_group_id: groupA2.id,
    });
    expect(error?.hint).toBe('already_enrolled');
    expect(await adminOpenClassGroupIds(student.id)).toEqual([groupA1.id, groupA2.id].sort());
  });

  it('tirar da turma encerra a matrícula; tirar de novo avisa', async () => {
    const student = await createStudent(userA, schoolA.id, groupA1.id);
    const removed = await userA.client.rpc('remove_student_from_class_group', {
      p_student_id: student.id,
      p_class_group_id: groupA1.id,
    });
    expect(removed.error).toBeNull();
    expect(await adminOpenClassGroupIds(student.id)).toEqual([]);
    expect((await adminGetStudent(student.id))?.active).toBe(true);

    const again = await userA.client.rpc('remove_student_from_class_group', {
      p_student_id: student.id,
      p_class_group_id: groupA1.id,
    });
    expect(again.error?.hint).toBe('not_enrolled');
  });

  it('inativar por update direto encerra todas as matrículas; reativar não reabre', async () => {
    const student = await createStudent(userA, schoolA.id, groupA1.id);
    await userA.client.rpc('enroll_student', {
      p_student_id: student.id,
      p_class_group_id: groupA2.id,
    });

    const off = await userA.client.from('students').update({ active: false }).eq('id', student.id);
    expect(off.error).toBeNull();
    const closed = await adminGetEnrollments(student.id);
    expect(closed).toHaveLength(2);
    expect(closed.every((e) => e.end_date === todayInSaoPaulo())).toBe(true);

    const on = await userA.client.from('students').update({ active: true }).eq('id', student.id);
    expect(on.error).toBeNull();
    expect(await adminOpenClassGroupIds(student.id)).toEqual([]);
  });
});

describe('matrícula aberta só para aluno ativo em turma ativa (qualquer caminho)', () => {
  it('não matricula aluno inativo, nem pela função nem direto', async () => {
    const student = await createStudent(userA, schoolA.id, groupA1.id);
    await userA.client.from('students').update({ active: false }).eq('id', student.id);

    const byRpc = await userA.client.rpc('enroll_student', {
      p_student_id: student.id,
      p_class_group_id: groupA2.id,
    });
    expect(byRpc.error?.hint).toBe('student_inactive');

    const direct = await userA.client
      .from('enrollments')
      .insert({ school_id: schoolA.id, student_id: student.id, class_group_id: groupA2.id });
    expect(direct.error?.hint).toBe('student_inactive');
    expect(await adminOpenClassGroupIds(student.id)).toEqual([]);
  });

  it('não matricula em turma arquivada, nem pela função nem direto', async () => {
    const group = await createClassGroup(userA, schoolA.id, { name: 'Arquivada 2 (teste)' });
    await userA.client.from('class_groups').update({ active: false }).eq('id', group.id);
    const student = await createStudent(userA, schoolA.id, groupA1.id);

    const byRpc = await userA.client.rpc('enroll_student', {
      p_student_id: student.id,
      p_class_group_id: group.id,
    });
    expect(byRpc.error?.hint).toBe('class_group_archived');

    const direct = await userA.client
      .from('enrollments')
      .insert({ school_id: schoolA.id, student_id: student.id, class_group_id: group.id });
    expect(direct.error?.hint).toBe('class_group_archived');
  });

  it('matrícula encerrada não reabre', async () => {
    const student = await createStudent(userA, schoolA.id, groupA1.id);
    await userA.client.rpc('remove_student_from_class_group', {
      p_student_id: student.id,
      p_class_group_id: groupA1.id,
    });
    const { error } = await userA.client
      .from('enrollments')
      .update({ end_date: null })
      .eq('student_id', student.id);
    expect(error?.hint).toBe('enrollment_closed');
    expect(await adminOpenClassGroupIds(student.id)).toEqual([]);
  });

  it.each([
    ['no passado', '2000-01-01'],
    ['no futuro', '2099-12-31'],
  ])('encerrar por update direto com data %s grava hoje', async (_label, endDate) => {
    const student = await createStudent(userA, schoolA.id, groupA1.id);
    const { error } = await userA.client
      .from('enrollments')
      .update({ end_date: endDate })
      .eq('student_id', student.id);
    expect(error).toBeNull();
    expect(await adminGetEnrollments(student.id)).toEqual([
      expect.objectContaining({ end_date: todayInSaoPaulo() }),
    ]);
  });

  it('a data de uma matrícula encerrada não muda', async () => {
    const student = await createStudent(userA, schoolA.id, groupA1.id);
    await userA.client.rpc('remove_student_from_class_group', {
      p_student_id: student.id,
      p_class_group_id: groupA1.id,
    });
    for (const endDate of ['2000-01-01', '2099-12-31']) {
      const { error } = await userA.client
        .from('enrollments')
        .update({ end_date: endDate })
        .eq('student_id', student.id);
      expect(error?.hint).toBe('enrollment_closed');
    }
    expect(await adminGetEnrollments(student.id)).toEqual([
      expect.objectContaining({ end_date: todayInSaoPaulo() }),
    ]);
  });

  it('arquivar turma por update direto encerra as matrículas abertas dela', async () => {
    const group = await createClassGroup(userA, schoolA.id, { name: 'Arquivar direto (teste)' });
    const student = await createStudent(userA, schoolA.id, group.id);
    const { error } = await userA.client
      .from('class_groups')
      .update({ active: false })
      .eq('id', group.id);
    expect(error).toBeNull();
    expect(await adminOpenClassGroupIds(student.id)).toEqual([]);
  });
});

describe('archive_class_group', () => {
  it('arquiva e encerra só as matrículas daquela turma; o aluno segue nas outras', async () => {
    const group = await createClassGroup(userE, schoolA.id, { name: 'Para arquivar (teste)' });
    const inBoth = await createStudent(userA, schoolA.id, group.id);
    await userA.client.rpc('enroll_student', {
      p_student_id: inBoth.id,
      p_class_group_id: groupA2.id,
    });
    const other = await createStudent(userA, schoolA.id, groupA2.id);

    const { data, error } = await userE.client.rpc('archive_class_group', {
      p_class_group_id: group.id,
    });
    expect(error).toBeNull();
    expect(data).toMatchObject({ id: group.id, active: false });

    expect(await adminOpenClassGroupIds(inBoth.id)).toEqual([groupA2.id]);
    expect(await adminOpenClassGroupIds(other.id)).toEqual([groupA2.id]);
    expect((await adminGetStudent(inBoth.id))?.active).toBe(true);

    // Reativar a turma não reabre as matrículas.
    await userA.client.from('class_groups').update({ active: true }).eq('id', group.id);
    expect(await adminOpenClassGroupIds(inBoth.id)).toEqual([groupA2.id]);
  });
});

describe('update_student', () => {
  it('edita o aluno e o responsável, que vale também para o irmão', async () => {
    const phone = fakePhone();
    const first = await createStudent(userA, schoolA.id, groupA1.id, { p_guardian_phone: phone });
    const sibling = await createStudent(userA, schoolA.id, groupA1.id, { p_guardian_phone: phone });
    const newPhone = fakePhone();
    const { data, error } = await userA.client.rpc('update_student', {
      p_student_id: first.id,
      p_name: 'Editado (teste)',
      p_birth_date: '2015-01-31',
      p_guardian_name: 'Responsável editado (teste)',
      p_guardian_phone: newPhone,
      p_guardian_email: 'novo@example.test',
    });
    expect(error).toBeNull();
    expect(data).toMatchObject({ name: 'Editado (teste)' });
    // Aluno sem linha de dados pessoais ganha a linha na edição (upsert).
    expect(await adminGetPersonalData(first.id)).toMatchObject({
      birth_date: '2015-01-31',
      document: null,
    });
    expect(await adminGetGuardian(sibling.guardian_id)).toMatchObject({
      name: 'Responsável editado (teste)',
      phone: newPhone,
      email: 'novo@example.test',
    });
  });

  it('telefone de outro responsável: guardian_phone_taken, sem o telefone no erro', async () => {
    const taken = fakePhone();
    await createStudent(userA, schoolA.id, groupA1.id, { p_guardian_phone: taken });
    const student = await createStudent(userA, schoolA.id, groupA1.id);
    const { error } = await userA.client.rpc('update_student', {
      p_student_id: student.id,
      p_name: 'Aluno (teste)',
      p_guardian_name: 'Responsável (teste)',
      p_guardian_phone: taken,
    });
    expect(error?.hint).toBe('guardian_phone_taken');
    expect(JSON.stringify(error)).not.toContain(taken.slice(3));
    const guardian = await adminGetGuardian(student.guardian_id);
    expect(guardian?.phone).not.toBe(taken);
  });
});

describe('regras no banco', () => {
  const invalidStudent: [string, Record<string, unknown>][] = [
    ['nome vazio', { p_name: '  ' }],
    ['nome com mais de 120 letras', { p_name: 'a'.repeat(121) }],
    ['CPF com letra', { p_document: '5299822472a' }],
    ['CPF com 10 dígitos', { p_document: '5299822472' }],
    ['nascimento antes de 1900', { p_birth_date: '1899-12-31' }],
    ['telefone fora de E.164', { p_guardian_phone: '12991234567' }],
    ['nome do responsável vazio', { p_guardian_name: '' }],
    ['e-mail sem arroba', { p_guardian_email: 'semarroba.test' }],
    ['CPF do responsável com pontos', { p_guardian_document: '111.444.777-35' }],
  ];

  it.each(invalidStudent)('recusa %s, sem o valor no erro', async (_label, overrides) => {
    const { error } = await userA.client.rpc(
      'create_student',
      createStudentArgs(schoolA.id, groupA1.id, overrides),
    );
    expect(error?.code).toBe(CHECK_VIOLATION);
    // O PostgREST manda o detalhe do check (com a linha); o app nunca o mostra nem loga.
    expect(error?.message).not.toMatch(/\d{8,}/);
  });
});

describe('apagar a escola', () => {
  it('com a service role, apaga a escola com responsáveis, alunos e matrículas', async () => {
    const owner = await createTestUser('st-del');
    const school = await createSchool(owner, 'Escola para apagar (teste)');
    const group = await createClassGroup(owner, school.id);
    const student = await createStudent(owner, school.id, group.id);
    await owner.client.rpc('enroll_student', {
      p_student_id: student.id,
      p_class_group_id: (await createClassGroup(owner, school.id, { name: 'Outra (teste)' })).id,
    });

    const { error } = await admin.from('schools').delete().eq('id', school.id);
    expect(error).toBeNull();
    for (const table of ['guardians', 'students', 'enrollments', 'class_groups']) {
      const { data } = await admin.from(table).select('id').eq('school_id', school.id);
      expect(data, table).toEqual([]);
    }
  });
});
