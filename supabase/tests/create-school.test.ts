import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CHECK_VIOLATION,
  admin,
  adminGetMembers,
  cleanup,
  createSchool,
  createTestUser,
  type School,
  type TestUser,
  addMember,
} from './helpers';

const schoolIds: string[] = [];

function remember(data: unknown): School {
  const school = data as School;
  schoolIds.push(school.id);
  return school;
}

/** Escolas em que o usuário é owner, lidas sem RLS. */
async function adminOwnedSchoolIds(userId: string): Promise<string[]> {
  const { data, error } = await admin
    .from('school_members')
    .select('school_id')
    .eq('user_id', userId)
    .eq('role', 'owner');
  if (error) throw error;
  return data.map((row) => row.school_id as string);
}

let owner: TestUser;

beforeAll(async () => {
  owner = await createTestUser('create-owner');
});

afterAll(async () => {
  await cleanup(schoolIds);
});

describe('create_school', () => {
  it('grava o telefone em E.164, a cidade e o estado', async () => {
    const { data, error } = await owner.client.rpc('create_school', {
      p_name: 'Escolinha Teste Criação',
      p_phone: '+5512991234567',
      p_full_name: 'Dona Fictícia',
      p_city: 'Taubaté',
      p_state: 'SP',
    });
    expect(error).toBeNull();
    const school = remember(data);
    expect(school).toMatchObject({
      name: 'Escolinha Teste Criação',
      phone: '+5512991234567',
      city: 'Taubaté',
    });
    const members = await adminGetMembers(school.id);
    expect(members).toEqual([
      expect.objectContaining({
        user_id: owner.id,
        role: 'owner',
        full_name: 'Dona Fictícia',
        nickname: null,
      }),
    ]);
  });

  it('recusa telefone fora do formato E.164', async () => {
    const user = await createTestUser('create-bad-phone');
    const { error } = await user.client.rpc('create_school', {
      p_name: 'Escola telefone errado',
      p_phone: '(12) 99123-4567',
      p_full_name: 'Dona Fictícia',
    });
    expect(error?.code).toBe(CHECK_VIOLATION);
    expect(await adminOwnedSchoolIds(user.id)).toEqual([]);
  });

  it('não deixa o mesmo dono criar uma segunda escola', async () => {
    const before = await adminOwnedSchoolIds(owner.id);
    expect(before).toHaveLength(1);

    const { data, error } = await owner.client.rpc('create_school', {
      p_name: 'Segunda escola',
      p_phone: '+5512991234567',
      p_full_name: 'Dona Fictícia',
    });
    if (data) remember(data);
    expect(error?.hint).toBe('already_owner');
    expect(await adminOwnedSchoolIds(owner.id)).toEqual(before);
  });

  it('duas chamadas ao mesmo tempo criam uma escola só', async () => {
    const user = await createTestUser('create-race');
    const results = await Promise.all(
      [1, 2, 3].map((n) =>
        user.client.rpc('create_school', {
          p_name: `Escola corrida ${n}`,
          p_phone: '+5512991234567',
          p_full_name: 'Dona Fictícia',
        }),
      ),
    );
    for (const { data } of results) if (data) remember(data);

    expect(results.filter((r) => r.error === null)).toHaveLength(1);
    expect(results.filter((r) => r.error?.hint === 'already_owner')).toHaveLength(2);
    expect(await adminOwnedSchoolIds(user.id)).toHaveLength(1);
  });

  it('quem é coach de outra escola consegue criar a sua', async () => {
    const coach = await createTestUser('create-coach');
    const [ownSchoolId] = await adminOwnedSchoolIds(owner.id);
    await addMember(owner, ownSchoolId!, coach, 'coach');

    const school = remember(await createSchool(coach, 'Escola do treinador (teste)'));
    expect(await adminOwnedSchoolIds(coach.id)).toEqual([school.id]);
  });
});
