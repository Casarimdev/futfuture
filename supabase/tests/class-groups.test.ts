import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CHECK_VIOLATION,
  PERMISSION_DENIED,
  adminGetClassGroup,
  anonClient,
  classGroupRow,
  cleanup,
  createClassGroup,
  createSchool,
  createTestUser,
  type ClassGroup,
  type School,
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
let groupA: ClassGroup;
let groupB: ClassGroup;
const schoolIds: string[] = [];

beforeAll(async () => {
  [userA, userB, userC, userD, userE] = await Promise.all([
    createTestUser('cg-a'),
    createTestUser('cg-b'),
    createTestUser('cg-c'),
    createTestUser('cg-d'),
    createTestUser('cg-e'),
  ]);

  schoolA = await createSchool(userA, 'Escola A turmas (teste)');
  schoolIds.push(schoolA.id);
  schoolB = await createSchool(userB, 'Escola B turmas (teste)');
  schoolIds.push(schoolB.id);

  const { error } = await userA.client.from('school_members').insert([
    { school_id: schoolA.id, user_id: userD.id, role: 'coach' },
    { school_id: schoolA.id, user_id: userE.id, role: 'admin' },
  ]);
  if (error) throw error;

  groupA = await createClassGroup(userA, schoolA.id, { name: 'Sub-9 A (teste)' });
  groupB = await createClassGroup(userB, schoolB.id, { name: 'Sub-9 B (teste)' });
});

afterAll(async () => {
  await cleanup(schoolIds);
});

describe('quem cadastra e edita turmas', () => {
  it('owner cria turma com só nome, dias e horário', async () => {
    expect(groupA).toMatchObject({
      school_id: schoolA.id,
      name: 'Sub-9 A (teste)',
      weekdays: [1, 3],
      start_time: '18:00:00',
      end_time: '19:00:00',
      category: null,
      capacity: null,
      active: true,
    });
  });

  it('admin cria e edita turma', async () => {
    const group = await createClassGroup(userE, schoolA.id, {
      name: 'Sub-11 (teste)',
      category: 'Sub-11',
      capacity: 20,
    });
    const { data, error } = await userE.client
      .from('class_groups')
      .update({ name: 'Sub-11 tarde (teste)', start_time: '14:00', end_time: '15:30' })
      .eq('id', group.id)
      .select('name, start_time, end_time');
    expect(error).toBeNull();
    expect(data).toEqual([
      { name: 'Sub-11 tarde (teste)', start_time: '14:00:00', end_time: '15:30:00' },
    ]);
  });

  it('owner arquiva e reativa a turma', async () => {
    const group = await createClassGroup(userA, schoolA.id, { name: 'Para arquivar (teste)' });
    const archived = await userA.client
      .from('class_groups')
      .update({ active: false })
      .eq('id', group.id)
      .select('active');
    expect(archived.error).toBeNull();
    expect(archived.data).toEqual([{ active: false }]);

    const restored = await userA.client
      .from('class_groups')
      .update({ active: true })
      .eq('id', group.id)
      .select('active');
    expect(restored.error).toBeNull();
    expect(restored.data).toEqual([{ active: true }]);
  });

  it('coach vê as turmas da escola, mas não cria nem edita', async () => {
    const read = await userD.client.from('class_groups').select('id').eq('id', groupA.id);
    expect(read.error).toBeNull();
    expect(read.data).toEqual([{ id: groupA.id }]);

    const inserted = await userD.client.from('class_groups').insert(classGroupRow(schoolA.id));
    expect(inserted.error?.code).toBe(PERMISSION_DENIED);

    const updated = await userD.client
      .from('class_groups')
      .update({ name: 'Mudada pelo coach' })
      .eq('id', groupA.id)
      .select('id');
    expect(updated.error).toBeNull();
    expect(updated.data).toEqual([]);
    expect((await adminGetClassGroup(groupA.id))?.name).toBe('Sub-9 A (teste)');
  });

  it('ninguém apaga turma pelo app: se arquiva', async () => {
    for (const user of [userA, userE, userD]) {
      const { error } = await user.client.from('class_groups').delete().eq('id', groupA.id);
      expect(error?.code).toBe(PERMISSION_DENIED);
    }
    expect(await adminGetClassGroup(groupA.id)).not.toBeNull();
  });

  it('o usuário não escolhe id nem created_at', async () => {
    const { error } = await userA.client
      .from('class_groups')
      .insert(classGroupRow(schoolA.id, { created_at: '2000-01-01T00:00:00Z' }));
    expect(error?.code).toBe(PERMISSION_DENIED);
  });
});

describe('isolamento entre escolas', () => {
  it('A não lê as turmas de B', async () => {
    const { data, error } = await userA.client.from('class_groups').select('id, school_id');
    expect(error).toBeNull();
    expect(data?.length).toBeGreaterThan(0);
    expect(data?.every((row) => row.school_id === schoolA.id)).toBe(true);

    const direct = await userA.client.from('class_groups').select('id').eq('id', groupB.id);
    expect(direct.error).toBeNull();
    expect(direct.data).toEqual([]);
  });

  it('A não cria turma na escola B', async () => {
    const { error } = await userA.client
      .from('class_groups')
      .insert(classGroupRow(schoolB.id, { name: 'Invasora' }));
    expect(error?.code).toBe(PERMISSION_DENIED);
  });

  it('A não altera nem arquiva turma de B', async () => {
    for (const change of [{ name: 'Invadida' }, { active: false }]) {
      const { data, error } = await userA.client
        .from('class_groups')
        .update(change)
        .eq('id', groupB.id)
        .select('id');
      expect(error).toBeNull();
      expect(data).toEqual([]);
    }
    expect(await adminGetClassGroup(groupB.id)).toMatchObject({
      name: 'Sub-9 B (teste)',
      active: true,
    });
  });

  it('A não apaga turma de B', async () => {
    const { error } = await userA.client.from('class_groups').delete().eq('id', groupB.id);
    expect(error?.code).toBe(PERMISSION_DENIED);
    expect(await adminGetClassGroup(groupB.id)).not.toBeNull();
  });

  it('A não move a própria turma para a escola B', async () => {
    const { error } = await userA.client
      .from('class_groups')
      .update({ school_id: schoolB.id })
      .eq('id', groupA.id);
    expect(error?.code).toBe(PERMISSION_DENIED);
    expect((await adminGetClassGroup(groupA.id))?.school_id).toBe(schoolA.id);
  });

  it('usuário sem escola não vê nenhuma turma', async () => {
    const { data, error } = await userC.client.from('class_groups').select('id');
    expect(error).toBeNull();
    expect(data).toEqual([]);
  });

  it('sem login não lê nada', async () => {
    const { data, error } = await anonClient().from('class_groups').select('id');
    // Sem grant para anon: o PostgREST recusa (ou, se um dia houver grant, o RLS não devolve nada).
    if (error) {
      expect(error.code).toBe(PERMISSION_DENIED);
    } else {
      expect(data).toEqual([]);
    }
  });
});

describe('regras da turma no banco', () => {
  const invalid: [string, Record<string, unknown>][] = [
    ['fim igual ao início', { start_time: '18:00', end_time: '18:00' }],
    ['fim antes do início', { start_time: '19:00', end_time: '18:00' }],
    ['nenhum dia', { weekdays: [] }],
    ['dia repetido', { weekdays: [1, 1] }],
    ['dia fora de 0 a 6', { weekdays: [7] }],
    ['dia negativo', { weekdays: [-1] }],
    ['dia nulo', { weekdays: [1, null] }],
    ['nome vazio', { name: '   ' }],
    ['nome com mais de 80 letras', { name: 'a'.repeat(81) }],
    ['categoria vazia', { category: ' ' }],
    ['limite zero', { capacity: 0 }],
  ];

  it.each(invalid)('recusa %s', async (_label, overrides) => {
    const { error } = await userA.client
      .from('class_groups')
      .insert(classGroupRow(schoolA.id, overrides));
    expect(error?.code).toBe(CHECK_VIOLATION);
  });

  it('aceita os sete dias', async () => {
    const group = await createClassGroup(userA, schoolA.id, {
      name: 'Todo dia (teste)',
      weekdays: [0, 1, 2, 3, 4, 5, 6],
    });
    expect(group.weekdays).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });
});
