import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  PERMISSION_DENIED,
  admin,
  adminGetMembers,
  adminGetSchool,
  anonClient,
  cleanup,
  createSchool,
  createTestUser,
  deleteTestUser,
  type Member,
  type School,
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
const schoolIds: string[] = [];

function ownRow(members: Member[], userId: string): Member {
  const row = members.find((m) => m.user_id === userId);
  if (!row) throw new Error(`membro ${userId} não encontrado`);
  return row;
}

beforeAll(async () => {
  [userA, userB, userC, userD, userE] = await Promise.all([
    createTestUser('a'),
    createTestUser('b'),
    createTestUser('c'),
    createTestUser('d'),
    createTestUser('e'),
  ]);

  schoolA = await createSchool(userA, 'Escola A (teste)');
  schoolIds.push(schoolA.id);
  schoolB = await createSchool(userB, 'Escola B (teste)');
  schoolIds.push(schoolB.id);

  await addMember(userA, schoolA.id, userD, 'coach');
  await addMember(userA, schoolA.id, userE, 'admin');
});

afterAll(async () => {
  await cleanup(schoolIds);
});

describe('create_school', () => {
  it('cria a escola e torna quem chamou owner', async () => {
    expect(schoolA.name).toBe('Escola A (teste)');
    const members = await adminGetMembers(schoolA.id);
    expect(ownRow(members, userA.id).role).toBe('owner');
  });

  it('recusa quem não está logado', async () => {
    const { error } = await anonClient().rpc('create_school', {
      p_name: 'Escola anônima',
      p_phone: '+5512900000098',
      p_full_name: 'Pessoa Anônima',
    });
    expect(error?.code).toBe(PERMISSION_DENIED);
  });

  it('não deixa criar escola com insert direto', async () => {
    const { error } = await userC.client
      .from('schools')
      .insert({ name: 'Escola por fora', phone: '+5512900000097' });
    expect(error?.code).toBe(PERMISSION_DENIED);
  });
});

describe('isolamento entre escolas', () => {
  it('A só vê a própria escola', async () => {
    const { data, error } = await userA.client.from('schools').select('id');
    expect(error).toBeNull();
    expect(data?.map((s) => s.id)).toEqual([schoolA.id]);
  });

  it('A não lê a escola B nem os membros de B', async () => {
    const school = await userA.client.from('schools').select('id').eq('id', schoolB.id);
    expect(school.error).toBeNull();
    expect(school.data).toEqual([]);

    const members = await userA.client
      .from('school_members')
      .select('id')
      .eq('school_id', schoolB.id);
    expect(members.error).toBeNull();
    expect(members.data).toEqual([]);
  });

  it('A não altera a escola B', async () => {
    const { data, error } = await userA.client
      .from('schools')
      .update({ name: 'Invadida' })
      .eq('id', schoolB.id)
      .select('id');
    expect(error).toBeNull();
    expect(data).toEqual([]);
    expect((await adminGetSchool(schoolB.id))?.name).toBe('Escola B (teste)');
  });

  it('A não apaga a escola B', async () => {
    const { error } = await userA.client.from('schools').delete().eq('id', schoolB.id);
    expect(error?.code).toBe(PERMISSION_DENIED);
    expect(await adminGetSchool(schoolB.id)).not.toBeNull();
  });

  it('A não se coloca como membro da escola B nem adiciona outra pessoa', async () => {
    for (const userId of [userA.id, userC.id]) {
      const { error } = await userA.client
        .from('school_members')
        .insert({ school_id: schoolB.id, user_id: userId, role: 'owner' });
      expect(error?.code).toBe(PERMISSION_DENIED);
    }
    expect(await adminGetMembers(schoolB.id)).toHaveLength(1);
  });

  it('A não altera nem remove membros da escola B', async () => {
    const ownerB = ownRow(await adminGetMembers(schoolB.id), userB.id);

    const updated = await userA.client
      .from('school_members')
      .update({ role: 'coach' })
      .eq('id', ownerB.id)
      .select('id');
    expect(updated.error).toBeNull();
    expect(updated.data).toEqual([]);

    const deleted = await userA.client
      .from('school_members')
      .delete()
      .eq('id', ownerB.id)
      .select('id');
    expect(deleted.error).toBeNull();
    expect(deleted.data).toEqual([]);

    expect(ownRow(await adminGetMembers(schoolB.id), userB.id).role).toBe('owner');
  });

  it('não dá para mover um membro para outra escola', async () => {
    const coachD = ownRow(await adminGetMembers(schoolA.id), userD.id);
    const { error } = await userA.client
      .from('school_members')
      .update({ school_id: schoolB.id })
      .eq('id', coachD.id);
    expect(error?.code).toBe(PERMISSION_DENIED);
  });
});

describe('usuário sem escola', () => {
  it('não vê nenhuma escola nem nenhum membro', async () => {
    const schools = await userC.client.from('schools').select('id');
    expect(schools.error).toBeNull();
    expect(schools.data).toEqual([]);

    const members = await userC.client.from('school_members').select('id');
    expect(members.error).toBeNull();
    expect(members.data).toEqual([]);
  });
});

describe('dados da escola', () => {
  it('owner edita a escola', async () => {
    const { error } = await userA.client
      .from('schools')
      .update({ city: 'Pindamonhangaba' })
      .eq('id', schoolA.id);
    expect(error).toBeNull();
    expect((await adminGetSchool(schoolA.id))?.city).toBe('Pindamonhangaba');
  });

  it('admin e coach não editam a escola', async () => {
    for (const user of [userD, userE]) {
      const { data, error } = await user.client
        .from('schools')
        .update({ name: 'Mudada' })
        .eq('id', schoolA.id)
        .select('id');
      expect(error).toBeNull();
      expect(data).toEqual([]);
    }
    expect((await adminGetSchool(schoolA.id))?.name).toBe('Escola A (teste)');
  });

  it('nem o owner altera payment_account_id', async () => {
    const { error } = await userA.client
      .from('schools')
      .update({ payment_account_id: 'conta-falsa' })
      .eq('id', schoolA.id);
    expect(error?.code).toBe(PERMISSION_DENIED);
    expect((await adminGetSchool(schoolA.id))?.payment_account_id).toBeNull();
  });
});

describe('só o owner gerencia membros', () => {
  it('coach e admin veem os colegas da própria escola', async () => {
    for (const user of [userD, userE]) {
      const { data, error } = await user.client
        .from('school_members')
        .select('user_id')
        .eq('school_id', schoolA.id);
      expect(error).toBeNull();
      expect(data).toHaveLength(3);
    }
  });

  it('coach e admin não adicionam membros', async () => {
    for (const user of [userD, userE]) {
      const { error } = await user.client
        .from('school_members')
        .insert({ school_id: schoolA.id, user_id: userC.id, role: 'coach' });
      expect(error?.code).toBe(PERMISSION_DENIED);
    }
  });

  it('coach e admin não mudam papéis, nem o próprio para owner', async () => {
    const members = await adminGetMembers(schoolA.id);
    for (const user of [userD, userE]) {
      for (const target of members) {
        const { data, error } = await user.client
          .from('school_members')
          .update({ role: 'owner' })
          .eq('id', target.id)
          .select('id');
        expect(error).toBeNull();
        expect(data).toEqual([]);
      }
    }
    expect(await adminGetMembers(schoolA.id)).toEqual(expect.arrayContaining(members));
  });

  it('coach e admin não removem membros', async () => {
    const members = await adminGetMembers(schoolA.id);
    for (const user of [userD, userE]) {
      for (const target of members) {
        const { data, error } = await user.client
          .from('school_members')
          .delete()
          .eq('id', target.id)
          .select('id');
        expect(error).toBeNull();
        expect(data).toEqual([]);
      }
    }
    expect(await adminGetMembers(schoolA.id)).toHaveLength(3);
  });

  it('ninguém adiciona membro com insert direto, nem o owner', async () => {
    const { error } = await userA.client
      .from('school_members')
      .insert({ school_id: schoolA.id, user_id: userC.id, role: 'coach' });
    expect(error?.code).toBe(PERMISSION_DENIED);
    expect(await adminGetMembers(schoolA.id)).toHaveLength(3);
  });

  it('owner troca o papel entre treinador e administrador e remove membros', async () => {
    await addMember(userA, schoolA.id, userC, 'coach');
    const id = ownRow(await adminGetMembers(schoolA.id), userC.id).id;

    const updated = await userA.client
      .from('school_members')
      .update({ role: 'admin' })
      .eq('id', id)
      .select('role');
    expect(updated.error).toBeNull();
    expect(updated.data).toEqual([{ role: 'admin' }]);

    const back = await userA.client
      .from('school_members')
      .update({ role: 'coach' })
      .eq('id', id)
      .select('role');
    expect(back.error).toBeNull();
    expect(back.data).toEqual([{ role: 'coach' }]);

    const deleted = await userA.client.from('school_members').delete().eq('id', id).select('id');
    expect(deleted.error).toBeNull();
    expect(deleted.data).toEqual([{ id }]);
  });

  it('owner não promove ninguém a owner', async () => {
    const adminE = ownRow(await adminGetMembers(schoolA.id), userE.id);
    const { error } = await userA.client
      .from('school_members')
      .update({ role: 'owner' })
      .eq('id', adminE.id);
    expect(error?.code).toBe(PERMISSION_DENIED);
    expect(ownRow(await adminGetMembers(schoolA.id), userE.id).role).toBe('admin');
  });
});

describe('a escola sempre tem pelo menos um owner', () => {
  it('o último owner não se remove nem se rebaixa', async () => {
    const ownerA = ownRow(await adminGetMembers(schoolA.id), userA.id);

    // Linha de owner não muda pelo app (a política só deixa trocar admin e coach).
    const demoted = await userA.client
      .from('school_members')
      .update({ role: 'admin' })
      .eq('id', ownerA.id)
      .select('id');
    expect(demoted.error).toBeNull();
    expect(demoted.data).toEqual([]);

    const removed = await userA.client.from('school_members').delete().eq('id', ownerA.id);
    expect(removed.error?.message).toContain('pelo menos um dono');

    expect(ownRow(await adminGetMembers(schoolA.id), userA.id).role).toBe('owner');
  });

  it('com outro owner (posto pela service role), um owner sai e o outro continua', async () => {
    const adminE = ownRow(await adminGetMembers(schoolA.id), userE.id);
    const promote = await admin
      .from('school_members')
      .update({ role: 'owner' })
      .eq('id', adminE.id);
    expect(promote.error).toBeNull();

    // A não rebaixa o outro owner, mas pode removê-lo: A continua dono.
    const demoted = await userA.client
      .from('school_members')
      .update({ role: 'admin' })
      .eq('id', adminE.id)
      .select('id');
    expect(demoted.data).toEqual([]);

    const removed = await userA.client
      .from('school_members')
      .delete()
      .eq('id', adminE.id)
      .select('id');
    expect(removed.error).toBeNull();
    expect(removed.data).toEqual([{ id: adminE.id }]);

    // volta ao estado inicial: A owner, E admin
    await addMember(userA, schoolA.id, userE, 'admin');
    expect(ownRow(await adminGetMembers(schoolA.id), userE.id).role).toBe('admin');
  });

  it('apagar a escola pela service role remove o último owner em cascata', async () => {
    const owner = await createTestUser('cascade-school');
    const school = await createSchool(owner, 'Escola cascade (teste)');
    schoolIds.push(school.id);

    const { error } = await admin.from('schools').delete().eq('id', school.id);
    expect(error).toBeNull();
    expect(await adminGetSchool(school.id)).toBeNull();
    expect(await adminGetMembers(school.id)).toEqual([]);
  });

  it('apagar o usuário pelo admin remove o último owner em cascata', async () => {
    const owner = await createTestUser('cascade-user');
    const school = await createSchool(owner, 'Escola cascade usuário (teste)');
    schoolIds.push(school.id);

    await deleteTestUser(owner.id);
    expect(await adminGetMembers(school.id)).toEqual([]);
  });
});
