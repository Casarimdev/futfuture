import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MEMBER_NAME_CASES } from '../../packages/shared/test/fixtures/memberNameCases';
import {
  OWNER_FULL_NAME,
  PERMISSION_DENIED,
  addMember,
  admin,
  adminGetMembers,
  anonClient,
  callAcceptInvite,
  cleanup,
  createInvite,
  createSchool,
  createTestUser,
  type Member,
  type School,
  type TestUser,
} from './helpers';

// A: owner da escola A. A2: segundo owner de A (inserido pela secret key). B: owner da escola B.
// D: coach de A. E: admin de A.
let userA: TestUser;
let userA2: TestUser;
let userB: TestUser;
let userD: TestUser;
let userE: TestUser;
let schoolA: School;
let schoolB: School;
const schoolIds: string[] = [];

async function memberOf(schoolId: string, user: TestUser): Promise<Member> {
  const row = (await adminGetMembers(schoolId)).find((m) => m.user_id === user.id);
  if (!row) throw new Error('membro não encontrado');
  return row;
}

function setName(user: TestUser, memberId: string, fullName: string, nickname: string | null) {
  return user.client.rpc('set_member_name', {
    p_member_id: memberId,
    p_full_name: fullName,
    p_nickname: nickname,
  });
}

/** Põe um nome conhecido na linha (pela secret key), para conferir depois que nada mudou. */
async function adminSetName(memberId: string, fullName: string, nickname: string | null) {
  const { error } = await admin
    .from('school_members')
    .update({ full_name: fullName, nickname })
    .eq('id', memberId);
  if (error) throw error;
}

beforeAll(async () => {
  [userA, userA2, userB, userD, userE] = await Promise.all([
    createTestUser('names-a'),
    createTestUser('names-a2'),
    createTestUser('names-b'),
    createTestUser('names-d'),
    createTestUser('names-e'),
  ]);
  schoolA = await createSchool(userA, 'Escola A nomes (teste)');
  schoolIds.push(schoolA.id);
  schoolB = await createSchool(userB, 'Escola B nomes (teste)');
  schoolIds.push(schoolB.id);
  await addMember(userA, schoolA.id, userD, 'coach');
  await addMember(userA, schoolA.id, userE, 'admin');
  // Convite nunca dá owner: o segundo dono entra pela secret key, sem nome (como um antigo).
  const { error } = await admin
    .from('school_members')
    .insert({ school_id: schoolA.id, user_id: userA2.id, role: 'owner' });
  if (error) throw error;
});

afterAll(async () => {
  await cleanup(schoolIds);
});

describe('nome ao entrar', () => {
  it('o dono entra com o nome informado no create_school, sem apelido', async () => {
    expect(await memberOf(schoolA.id, userA)).toMatchObject({
      full_name: OWNER_FULL_NAME,
      nickname: null,
    });
  });

  it('create_school sem o nome do dono não existe mais e não cria escola', async () => {
    const user = await createTestUser('names-no-owner-name');
    const withoutName = await user.client.rpc('create_school', {
      p_name: 'Escola sem nome do dono (teste)',
      p_phone: '+5512900000099',
    });
    expect(withoutName.error).not.toBeNull();
    const blank = await user.client.rpc('create_school', {
      p_name: 'Escola sem nome do dono (teste)',
      p_phone: '+5512900000099',
      p_full_name: '   ',
    });
    expect(blank.error?.hint).toBe('member_full_name_missing');
    const { data } = await admin.from('school_members').select('id').eq('user_id', user.id);
    expect(data).toEqual([]);
  });

  it('quem aceita o convite entra com nome e apelido limpos, e o dono vê na equipe', async () => {
    const invited = await createTestUser('names-invited');
    const invite = await createInvite(userA, schoolA.id, 'coach');
    const { error } = await callAcceptInvite(invited, invite.token, {
      fullName: '  Leonardo   Souza ',
      nickname: ' Prof.  Léo ',
    });
    expect(error).toBeNull();

    const { data, error: listError } = await userA.client.rpc('list_school_members', {
      p_school_id: schoolA.id,
    });
    expect(listError).toBeNull();
    expect(data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          email: invited.email,
          role: 'coach',
          full_name: 'Leonardo Souza',
          nickname: 'Prof. Léo',
        }),
      ]),
    );
  });

  it('aceite sem nome, só com espaços ou com uma palavra é recusado e não gasta o convite', async () => {
    const invited = await createTestUser('names-invited-bad');
    const invite = await createInvite(userA, schoolA.id, 'coach');
    for (const [fullName, hint] of [
      ['', 'member_full_name_missing'],
      ['  \t ', 'member_full_name_missing'],
      ['Léo', 'member_full_name_short'],
    ] as const) {
      const { error } = await callAcceptInvite(invited, invite.token, { fullName });
      expect(error?.hint).toBe(hint);
    }
    const { data } = await admin
      .from('school_invites')
      .select('accepted_at')
      .eq('id', invite.invite_id)
      .single();
    expect(data?.accepted_at).toBeNull();
    const { data: rows } = await admin
      .from('school_members')
      .select('id')
      .eq('user_id', invited.id);
    expect(rows).toEqual([]);
  });

  it('aceite sem o parâmetro do nome não existe mais', async () => {
    const invited = await createTestUser('names-invited-old');
    const invite = await createInvite(userA, schoolA.id, 'coach');
    const { error } = await invited.client.rpc('accept_school_invite', { p_token: invite.token });
    expect(error).not.toBeNull();
    const { data } = await admin.from('school_members').select('id').eq('user_id', invited.id);
    expect(data).toEqual([]);
  });
});

describe('set_member_name', () => {
  it('admin e coach mudam o próprio nome e apelido', async () => {
    for (const user of [userD, userE]) {
      const member = await memberOf(schoolA.id, user);
      const { data, error } = await setName(user, member.id, 'Nome  Próprio', 'Apelido');
      expect(error).toBeNull();
      expect(data).toEqual([{ full_name: 'Nome Próprio', nickname: 'Apelido' }]);
      expect(await memberOf(schoolA.id, user)).toMatchObject({
        full_name: 'Nome Próprio',
        nickname: 'Apelido',
      });
    }
  });

  it('o apelido pode ser apagado', async () => {
    const member = await memberOf(schoolA.id, userD);
    expect((await setName(userD, member.id, 'Nome Próprio', '  ')).error).toBeNull();
    expect((await memberOf(schoolA.id, userD)).nickname).toBeNull();
  });

  it('admin e coach não mudam o nome de outra pessoa da escola', async () => {
    const coach = await memberOf(schoolA.id, userD);
    const adminRow = await memberOf(schoolA.id, userE);
    const owner = await memberOf(schoolA.id, userA);
    await adminSetName(coach.id, 'Coach Original', null);
    await adminSetName(adminRow.id, 'Admin Original', null);

    for (const [user, target] of [
      [userE, coach],
      [userE, owner],
      [userD, adminRow],
      [userD, owner],
    ] as const) {
      const { error } = await setName(user, target.id, 'Nome Trocado', 'Trocado');
      expect(error?.code).toBe(PERMISSION_DENIED);
      expect(error?.hint).toBe('member_name_forbidden');
    }
    expect(await memberOf(schoolA.id, userD)).toMatchObject({
      full_name: 'Coach Original',
      nickname: null,
    });
    expect(await memberOf(schoolA.id, userE)).toMatchObject({
      full_name: 'Admin Original',
      nickname: null,
    });
    expect((await memberOf(schoolA.id, userA)).full_name).toBe(OWNER_FULL_NAME);
  });

  it('o dono muda o nome de todos: coach, admin, outro dono e o próprio', async () => {
    for (const user of [userD, userE, userA2, userA]) {
      const member = await memberOf(schoolA.id, user);
      const fullName = user === userA ? 'Nome Do Dono' : 'Nome Dado Pelo Dono';
      const { error } = await setName(userA, member.id, fullName, 'Apelido');
      expect(error).toBeNull();
      expect((await memberOf(schoolA.id, user)).nickname).toBe('Apelido');
    }
    await adminSetName((await memberOf(schoolA.id, userA)).id, OWNER_FULL_NAME, null);
  });

  it('ninguém muda o nome de membro de outra escola (nem descobre se o id existe)', async () => {
    const target = await memberOf(schoolA.id, userD);
    await adminSetName(target.id, 'Coach Original', null);
    const ghost = '00000000-0000-4000-8000-000000000000';
    for (const id of [target.id, ghost]) {
      const { error } = await setName(userB, id, 'Nome Trocado', null);
      expect(error?.hint).toBe('member_not_found');
    }
    const ownerB = await memberOf(schoolB.id, userB);
    for (const user of [userA, userE, userD]) {
      expect((await setName(user, ownerB.id, 'Nome Trocado', null)).error?.hint).toBe(
        'member_not_found',
      );
    }
    expect((await memberOf(schoolA.id, userD)).full_name).toBe('Coach Original');
    expect((await memberOf(schoolB.id, userB)).full_name).toBe(OWNER_FULL_NAME);
  });

  it('quem não está logado não muda nada', async () => {
    const target = await memberOf(schoolA.id, userD);
    const { error } = await anonClient().rpc('set_member_name', {
      p_member_id: target.id,
      p_full_name: 'Nome Trocado',
      p_nickname: null,
    });
    expect(error?.code).toBe(PERMISSION_DENIED);
    expect((await memberOf(schoolA.id, userD)).full_name).toBe('Coach Original');
  });

  // Os mesmos casos rodam em shared (packages/shared/test/team.test.ts).
  it.each(MEMBER_NAME_CASES)(
    'mesma regra de shared: $label',
    async ({ fullName, nickname, expected }) => {
      const member = await memberOf(schoolA.id, userD);
      const { data, error } = await setName(userD, member.id, fullName, nickname);
      if ('hint' in expected) {
        expect(error?.hint).toBe(expected.hint);
        // A mensagem nunca leva o que foi digitado.
        expect(JSON.stringify(error)).not.toContain(fullName.trim() || 'x'.repeat(200));
      } else {
        expect(error).toBeNull();
        expect(data).toEqual([{ full_name: expected.fullName, nickname: expected.nickname }]);
      }
    },
  );
});

describe('update direto nas colunas do nome', () => {
  it('falha para o dono (na própria linha, na do coach e na do admin) e para o próprio membro', async () => {
    const owner = await memberOf(schoolA.id, userA);
    const coach = await memberOf(schoolA.id, userD);
    const adminRow = await memberOf(schoolA.id, userE);
    await adminSetName(coach.id, 'Coach Original', null);
    await adminSetName(adminRow.id, 'Admin Original', null);
    const before = await adminGetMembers(schoolA.id);

    for (const [user, target] of [
      [userA, owner],
      [userA, coach],
      [userA, adminRow],
      [userD, coach],
      [userE, adminRow],
    ] as const) {
      for (const change of [{ full_name: 'Nome Direto' }, { nickname: 'Direto' }]) {
        const { error } = await user.client
          .from('school_members')
          .update(change)
          .eq('id', target.id)
          .select('id');
        expect(error?.code).toBe(PERMISSION_DENIED);
      }
    }
    expect(await adminGetMembers(schoolA.id)).toEqual(before);
  });

  it('a troca de papel admin <-> coach pelo dono continua funcionando', async () => {
    const coach = await memberOf(schoolA.id, userD);
    const toAdmin = await userA.client
      .from('school_members')
      .update({ role: 'admin' })
      .eq('id', coach.id)
      .select('id');
    expect(toAdmin.error).toBeNull();
    expect(toAdmin.data).toHaveLength(1);
    const back = await userA.client
      .from('school_members')
      .update({ role: 'coach' })
      .eq('id', coach.id)
      .select('id');
    expect(back.data).toHaveLength(1);
    expect((await memberOf(schoolA.id, userD)).role).toBe('coach');
  });
});

describe('leitura do nome', () => {
  it('o dono de outra escola não lê os nomes da escola A', async () => {
    const { data, error } = await userB.client
      .from('school_members')
      .select('id, full_name, nickname')
      .eq('school_id', schoolA.id);
    expect(error).toBeNull();
    expect(data).toEqual([]);
    const list = await userB.client.rpc('list_school_members', { p_school_id: schoolA.id });
    expect(list.error?.code).toBe(PERMISSION_DENIED);
  });

  it('cada um lê o próprio nome (para a tela Meus dados)', async () => {
    const { data, error } = await userD.client
      .from('school_members')
      .select('id, full_name, nickname')
      .eq('user_id', userD.id)
      .eq('school_id', schoolA.id);
    expect(error).toBeNull();
    expect(data).toEqual([expect.objectContaining({ full_name: 'Coach Original' })]);
  });
});
