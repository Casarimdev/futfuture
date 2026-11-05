import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NAME_NORMALIZATION_CASES } from '../../packages/shared/test/fixtures/nameNormalizationCases';
import {
  CHECK_VIOLATION,
  PERMISSION_DENIED,
  admin,
  adminGetEnrollments,
  adminGetGuardian,
  adminGetImport,
  adminStudentsNamed,
  anonClient,
  callImportStudents,
  cleanup,
  createClassGroup,
  createSchool,
  createStudent,
  createStudentArgs,
  createTestUser,
  fakePhone,
  importRow,
  importStudents,
  type ClassGroup,
  type ImportRecord,
  type School,
  type Student,
  type TestUser,
} from './helpers';

// A: owner da escola A. B: owner da escola B. D: coach da escola A. E: admin da escola A.
let userA: TestUser;
let userB: TestUser;
let userD: TestUser;
let userE: TestUser;
let schoolA: School;
let schoolB: School;
let groupA: ClassGroup;
let archivedA: ClassGroup;
let groupB: ClassGroup;
let importB: ImportRecord;
const schoolIds: string[] = [];

beforeAll(async () => {
  [userA, userB, userD, userE] = await Promise.all([
    createTestUser('imp-a'),
    createTestUser('imp-b'),
    createTestUser('imp-d'),
    createTestUser('imp-e'),
  ]);

  schoolA = await createSchool(userA, 'Escola A importação (teste)');
  schoolIds.push(schoolA.id);
  schoolB = await createSchool(userB, 'Escola B importação (teste)');
  schoolIds.push(schoolB.id);

  const { error } = await userA.client.from('school_members').insert([
    { school_id: schoolA.id, user_id: userD.id, role: 'coach' },
    { school_id: schoolA.id, user_id: userE.id, role: 'admin' },
  ]);
  if (error) throw error;

  groupA = await createClassGroup(userA, schoolA.id, { name: 'Sub-9 A importação (teste)' });
  archivedA = await createClassGroup(userA, schoolA.id, { name: 'Arquivada A (teste)' });
  const archive = await userA.client.rpc('archive_class_group', { p_class_group_id: archivedA.id });
  if (archive.error) throw archive.error;
  groupB = await createClassGroup(userB, schoolB.id, { name: 'Sub-9 B importação (teste)' });

  const result = await importStudents(userB, schoolB.id, [
    importRow(2, { name: 'Aluno da escola B (teste)', class_group_id: groupB.id }),
  ]);
  const record = await adminGetImport(result.import_id);
  if (!record) throw new Error('importação de B não foi gravada');
  importB = record;
});

afterAll(async () => {
  await cleanup(schoolIds);
});

describe('create_student com turma opcional', () => {
  it('sem turma, cria o aluno sem matrícula', async () => {
    const { data, error } = await userA.client.rpc(
      'create_student',
      createStudentArgs(schoolA.id, groupA.id, {
        p_name: 'Sem turma (teste)',
        p_class_group_id: null,
      }),
    );
    expect(error).toBeNull();
    const student = data as Student;
    expect(student).toMatchObject({ school_id: schoolA.id, name: 'Sem turma (teste)' });
    expect(await adminGetEnrollments(student.id)).toEqual([]);
  });

  it('com turma, continua abrindo a matrícula', async () => {
    const student = await createStudent(userA, schoolA.id, groupA.id, {
      p_name: 'Com turma (teste)',
    });
    expect(await adminGetEnrollments(student.id)).toEqual([
      expect.objectContaining({ class_group_id: groupA.id, end_date: null }),
    ]);
  });

  it('com turma arquivada, continua recusando', async () => {
    const { error } = await userA.client.rpc(
      'create_student',
      createStudentArgs(schoolA.id, archivedA.id, { p_name: 'Turma arquivada (teste)' }),
    );
    expect(error?.hint).toBe('class_group_archived');
    expect(await adminStudentsNamed(schoolA.id, 'Turma arquivada (teste)')).toEqual([]);
  });
});

describe('normalize_person_name', () => {
  it.each(NAME_NORMALIZATION_CASES)(
    '%j → %j (mesmos casos do normalizeForSearch)',
    async (input, expected) => {
      const { data, error } = await userA.client.rpc('normalize_person_name', { p_name: input });
      expect(error).toBeNull();
      expect(data).toBe(expected);
    },
  );
});

describe('import_students', () => {
  it('cria os alunos, com e sem turma, e grava o registro só com contagens', async () => {
    const rows = [
      importRow(2, { name: 'Ana-Luísa D’Ávila (teste)', class_group_id: groupA.id }),
      importRow(3, { name: 'Sem turma importado (teste)' }),
      importRow(4, { name: 'Com nascimento (teste)', birth_date: '2016-05-10' }),
    ];
    const result = await importStudents(userA, schoolA.id, rows);
    expect(result.results).toEqual([
      { line: 2, status: 'created' },
      { line: 3, status: 'created' },
      { line: 4, status: 'created' },
    ]);

    const [withGroup] = await adminStudentsNamed(schoolA.id, 'Ana-Luísa D’Ávila (teste)');
    expect(withGroup).toBeDefined();
    expect(await adminGetEnrollments(withGroup!.id)).toEqual([
      expect.objectContaining({ class_group_id: groupA.id, end_date: null }),
    ]);
    const [noGroup] = await adminStudentsNamed(schoolA.id, 'Sem turma importado (teste)');
    expect(await adminGetEnrollments(noGroup!.id)).toEqual([]);
    const [withBirth] = await adminStudentsNamed(schoolA.id, 'Com nascimento (teste)');
    expect(withBirth?.birth_date).toBe('2016-05-10');

    expect(await adminGetImport(result.import_id)).toMatchObject({
      school_id: schoolA.id,
      kind: 'students',
      source: 'csv',
      rows_total: 3,
      rows_ok: 3,
      rows_skipped: 0,
      rows_error: 0,
      errors: [],
      created_by: userA.id,
    });
  });

  it('o admin também importa', async () => {
    const result = await importStudents(userE, schoolA.id, [
      importRow(2, { name: 'Importado pelo admin (teste)' }),
    ]);
    expect(result.results).toEqual([{ line: 2, status: 'created' }]);
    expect((await adminGetImport(result.import_id))?.created_by).toBe(userE.id);
  });

  it('uma linha que falha no banco não desfaz as outras, e o erro guarda só linha e código', async () => {
    const rows = [
      importRow(2, { name: 'Antes do erro (teste)' }),
      importRow(3, { name: 'Turma arquivada linha (teste)', class_group_id: archivedA.id }),
      importRow(4, { name: 'Turma de B (teste)', class_group_id: groupB.id }),
      importRow(5, { name: 'Telefone ruim (teste)', guardian_phone: '12345' }),
      importRow(6, { name: 'Data ruim (teste)', birth_date: 'ontem' }),
      importRow(7, { name: 'Turma ruim (teste)', class_group_id: 'nao-e-uuid' }),
      importRow(8, { name: '' }),
      importRow(9, { name: 'Depois do erro (teste)' }),
    ];
    const result = await importStudents(userA, schoolA.id, rows);
    expect(result.results).toEqual([
      { line: 2, status: 'created' },
      { line: 3, status: 'error', code: 'class_group_archived' },
      { line: 4, status: 'error', code: 'class_group_not_found' },
      { line: 5, status: 'error', code: 'invalid_data' },
      { line: 6, status: 'error', code: 'invalid_data' },
      { line: 7, status: 'error', code: 'invalid_data' },
      { line: 8, status: 'error', code: 'invalid_data' },
      { line: 9, status: 'created' },
    ]);

    // Nada da linha que falhou ficou: nem o aluno, nem o responsável criado para ele.
    expect(await adminStudentsNamed(schoolA.id, 'Turma arquivada linha (teste)')).toEqual([]);
    expect(await adminStudentsNamed(schoolA.id, 'Turma de B (teste)')).toEqual([]);
    const orphan = await admin
      .from('guardians')
      .select('id')
      .eq('school_id', schoolA.id)
      .eq('phone', rows[1]!.guardian_phone);
    expect(orphan.data).toEqual([]);
    expect(await adminStudentsNamed(schoolA.id, 'Depois do erro (teste)')).toHaveLength(1);

    const record = await adminGetImport(result.import_id);
    expect(record).toMatchObject({ rows_total: 8, rows_ok: 2, rows_skipped: 0, rows_error: 6 });
    expect(record?.errors).toEqual([
      { line: 3, code: 'class_group_archived' },
      { line: 4, code: 'class_group_not_found' },
      { line: 5, code: 'invalid_data' },
      { line: 6, code: 'invalid_data' },
      { line: 7, code: 'invalid_data' },
      { line: 8, code: 'invalid_data' },
    ]);
  });

  it('as linhas recusadas na prévia entram só na contagem e nos erros, em ordem de linha', async () => {
    const result = await importStudents(
      userA,
      schoolA.id,
      [importRow(3, { name: 'Entre recusadas (teste)' })],
      [
        { line: 5, code: 'phone_invalid' },
        { line: 2, code: 'name_invalid' },
      ],
    );
    expect(result.results).toEqual([{ line: 3, status: 'created' }]);
    expect(await adminGetImport(result.import_id)).toMatchObject({
      rows_total: 3,
      rows_ok: 1,
      rows_error: 2,
      errors: [
        { line: 2, code: 'name_invalid' },
        { line: 5, code: 'phone_invalid' },
      ],
    });
  });

  it('importar a mesma lista duas vezes não cria nenhum aluno a mais', async () => {
    const phone = fakePhone();
    const rows = [
      importRow(2, { name: 'Repetido Primeiro (teste)', guardian_phone: phone }),
      importRow(3, { name: 'Repetido Segundo (teste)', class_group_id: groupA.id }),
    ];
    await importStudents(userA, schoolA.id, rows);

    // Mesmo nome com acento, maiúscula e espaço diferentes, e o mesmo telefone.
    const again = await importStudents(userA, schoolA.id, [
      { ...rows[0]!, name: '  REPETIDO   primeiro (TESTE) ' },
      rows[1]!,
    ]);
    expect(again.results).toEqual([
      { line: 2, status: 'already_registered' },
      { line: 3, status: 'already_registered' },
    ]);
    expect(await adminStudentsNamed(schoolA.id, 'Repetido Primeiro (teste)')).toHaveLength(1);
    expect(await adminStudentsNamed(schoolA.id, 'Repetido Segundo (teste)')).toHaveLength(1);
    expect(await adminGetImport(again.import_id)).toMatchObject({
      rows_total: 2,
      rows_ok: 0,
      rows_skipped: 2,
      rows_error: 0,
    });
  });

  it('aluno inativo com o mesmo nome e telefone conta como já cadastrado', async () => {
    const phone = fakePhone();
    const student = await createStudent(userA, schoolA.id, groupA.id, {
      p_name: 'Inativo importado (teste)',
      p_guardian_phone: phone,
    });
    await userA.client.from('students').update({ active: false }).eq('id', student.id);

    const result = await importStudents(userA, schoolA.id, [
      importRow(2, { name: 'Inativo importado (teste)', guardian_phone: phone }),
    ]);
    expect(result.results).toEqual([{ line: 2, status: 'already_registered' }]);
  });

  it('o mesmo nome com outro telefone é outro aluno', async () => {
    const result = await importStudents(userA, schoolA.id, [
      importRow(2, { name: 'Homônimo (teste)' }),
      importRow(3, { name: 'Homônimo (teste)' }),
    ]);
    expect(result.results.map((r) => r.status)).toEqual(['created', 'created']);
  });

  it('irmãos na lista e responsável já cadastrado: um responsável só, sem mudar os dados dele', async () => {
    const phone = fakePhone();
    const existing = await createStudent(userA, schoolA.id, groupA.id, {
      p_name: 'Irmão já cadastrado (teste)',
      p_guardian_name: 'Mãe cadastrada (teste)',
      p_guardian_phone: phone,
    });
    await importStudents(userA, schoolA.id, [
      importRow(2, {
        name: 'Irmão importado 1 (teste)',
        guardian_name: 'Outro nome (teste)',
        guardian_phone: phone,
      }),
      importRow(3, {
        name: 'Irmão importado 2 (teste)',
        guardian_name: 'Mais um nome (teste)',
        guardian_phone: phone,
      }),
    ]);
    const [first] = await adminStudentsNamed(schoolA.id, 'Irmão importado 1 (teste)');
    const [second] = await adminStudentsNamed(schoolA.id, 'Irmão importado 2 (teste)');
    expect(first?.guardian_id).toBe(existing.guardian_id);
    expect(second?.guardian_id).toBe(existing.guardian_id);
    expect(await adminGetGuardian(existing.guardian_id)).toMatchObject({
      name: 'Mãe cadastrada (teste)',
      phone,
    });
  });

  it('duas importações iguais ao mesmo tempo criam cada aluno uma vez só', async () => {
    const rows = [1, 2, 3].map((n) =>
      importRow(n + 1, { name: `Simultâneo importado ${n} (teste)` }),
    );
    const results = await Promise.all([
      importStudents(userA, schoolA.id, rows),
      importStudents(userA, schoolA.id, rows),
    ]);
    const statuses = results.flatMap((r) => r.results.map((row) => row.status)).sort();
    expect(statuses).toEqual([
      'already_registered',
      'already_registered',
      'already_registered',
      'created',
      'created',
      'created',
    ]);
    for (const n of [1, 2, 3]) {
      expect(
        await adminStudentsNamed(schoolA.id, `Simultâneo importado ${n} (teste)`),
      ).toHaveLength(1);
    }
  });

  it('importa 500 linhas numa chamada bem abaixo do statement timeout (8 s)', async () => {
    const rows = Array.from({ length: 500 }, (_, i) =>
      importRow(i + 2, {
        name: `Lote ${String(i + 1).padStart(3, '0')} (teste)`,
        class_group_id: i % 2 === 0 ? groupA.id : null,
      }),
    );
    const started = performance.now();
    const result = await importStudents(userA, schoolA.id, rows);
    const elapsed = Math.round(performance.now() - started);
    console.info(`import_students com 500 linhas: ${elapsed} ms (inclui a rede)`);
    expect(result.results.every((r) => r.status === 'created')).toBe(true);
    expect(elapsed).toBeLessThan(4000);
  });
});

describe('limites e formato do pedido', () => {
  it('recusa mais de 500 linhas, contando as recusadas', async () => {
    const rows = Array.from({ length: 499 }, (_, i) => importRow(i + 2));
    const { error } = await callImportStudents(userA, schoolA.id, rows, [
      { line: 600, code: 'name_invalid' },
      { line: 601, code: 'name_invalid' },
    ]);
    expect(error?.hint).toBe('import_too_many_rows');
  });

  it('recusa importação vazia', async () => {
    const { error } = await callImportStudents(userA, schoolA.id, []);
    expect(error?.hint).toBe('import_empty');
  });

  it('recusa número de linha repetido, ausente ou inválido, e origem desconhecida', async () => {
    const cases = [
      callImportStudents(userA, schoolA.id, [importRow(2), importRow(2)]),
      callImportStudents(userA, schoolA.id, [importRow(2)], [{ line: 2, code: 'name_invalid' }]),
      callImportStudents(userA, schoolA.id, [{ ...importRow(2), line: 0 }]),
      callImportStudents(userA, schoolA.id, [{ ...importRow(2), line: '2' }]),
      callImportStudents(userA, schoolA.id, ['linha']),
      callImportStudents(userA, schoolA.id, [importRow(2)], [], 'pdf'),
      callImportStudents(userA, schoolA.id, [importRow(2)], [{ line: 3, code: 'Nome Aqui' }]),
    ];
    for (const { error } of await Promise.all(cases)) {
      expect(error?.hint).toBe('import_invalid');
    }
  });

  it('a mensagem de erro de uma linha nunca vai para o registro', async () => {
    const result = await importStudents(userA, schoolA.id, [
      importRow(2, { name: 'Mensagem (teste)', guardian_phone: '+55 12 sem formato' }),
    ]);
    const record = await adminGetImport(result.import_id);
    expect(JSON.stringify(record?.errors)).not.toContain('sem formato');
    expect(record?.errors).toEqual([{ line: 2, code: 'invalid_data' }]);
  });
});

describe('imports.errors sem dado pessoal', () => {
  const base = {
    kind: 'students',
    source: 'csv',
    rows_total: 1,
    rows_ok: 0,
    rows_skipped: 0,
    rows_error: 1,
  };

  it.each([
    [[{ line: 2, code: 'invalid_data', name: 'Fulano' }]],
    [[{ line: 2, code: '+5512991234567' }]],
    [[{ line: 2 }]],
    [[{ line: '2', code: 'invalid_data' }]],
    [[{ line: 2.5, code: 'invalid_data' }]],
    [['Fulano']],
    [{ line: 2, code: 'invalid_data' }],
  ])('recusa %j', async (errors) => {
    const { error } = await admin
      .from('imports')
      .insert({ ...base, school_id: schoolA.id, errors });
    expect(error?.code).toBe(CHECK_VIOLATION);
  });

  it('recusa contagens que não fecham', async () => {
    const { error } = await admin.from('imports').insert({
      ...base,
      school_id: schoolA.id,
      rows_total: 2,
      errors: [{ line: 2, code: 'invalid_data' }],
    });
    expect(error?.code).toBe(CHECK_VIOLATION);
  });
});

describe('isolamento entre escolas e papéis', () => {
  it('A não importa na escola B', async () => {
    const { error } = await callImportStudents(userA, schoolB.id, [
      importRow(2, { name: 'Invasor (teste)' }),
    ]);
    expect(error?.code).toBe(PERMISSION_DENIED);
    expect(await adminStudentsNamed(schoolB.id, 'Invasor (teste)')).toEqual([]);
    const { data } = await admin.from('imports').select('id').eq('school_id', schoolB.id);
    expect(data).toEqual([{ id: importB.id }]);
  });

  it('A não lê as importações de B', async () => {
    const { data, error } = await userA.client
      .from('imports')
      .select('id')
      .eq('school_id', schoolB.id);
    expect(error).toBeNull();
    expect(data).toEqual([]);
  });

  it('A lê as importações da própria escola', async () => {
    const { data, error } = await userA.client
      .from('imports')
      .select('id')
      .eq('school_id', schoolA.id);
    expect(error).toBeNull();
    expect(data?.length).toBeGreaterThan(0);
  });

  it('o coach não importa nem lê as importações', async () => {
    const { error } = await callImportStudents(userD, schoolA.id, [
      importRow(2, { name: 'Pelo coach (teste)' }),
    ]);
    expect(error?.code).toBe(PERMISSION_DENIED);
    expect(await adminStudentsNamed(schoolA.id, 'Pelo coach (teste)')).toEqual([]);

    const { data } = await userD.client.from('imports').select('id');
    expect(data).toEqual([]);
  });

  it('anon não importa nem lê', async () => {
    const anon = anonClient();
    const call = await anon.rpc('import_students', {
      p_school_id: schoolA.id,
      p_source: 'csv',
      p_rows: [importRow(2)],
      p_rejected: [],
    });
    expect(call.error).not.toBeNull();
    const read = await anon.from('imports').select('id');
    expect(read.data ?? []).toEqual([]);
  });

  it('A não grava registro de importação na escola B nem escolhe o created_by', async () => {
    const row = {
      kind: 'students',
      source: 'csv',
      rows_total: 1,
      rows_ok: 1,
      rows_skipped: 0,
      rows_error: 0,
      errors: [],
    };
    const inB = await userA.client.from('imports').insert({ ...row, school_id: schoolB.id });
    expect(inB.error?.code).toBe(PERMISSION_DENIED);

    const forged = await userA.client
      .from('imports')
      .insert({ ...row, school_id: schoolA.id, created_by: userB.id });
    expect(forged.error?.code).toBe(PERMISSION_DENIED);
  });

  it('ninguém altera nem apaga registro de importação, nem o da própria escola', async () => {
    const update = await userB.client.from('imports').update({ rows_ok: 0 }).eq('id', importB.id);
    expect(update.error?.code).toBe(PERMISSION_DENIED);

    const remove = await userB.client.from('imports').delete().eq('id', importB.id);
    expect(remove.error?.code).toBe(PERMISSION_DENIED);

    const fromA = await userA.client.from('imports').delete().eq('id', importB.id);
    expect(fromA.error?.code).toBe(PERMISSION_DENIED);

    expect(await adminGetImport(importB.id)).toEqual(importB);
  });
});
