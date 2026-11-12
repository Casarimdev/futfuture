import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  EVERY_DAY,
  PERMISSION_DENIED,
  addMember,
  admin,
  adminGetMembers,
  anonClient,
  callAcceptInvite,
  callCreateInvite,
  cleanup,
  createClassGroup,
  createInvite,
  createSchool,
  createStudent,
  createTestUser,
  saveAttendance,
  todayInSaoPaulo,
  type School,
  type TestUser,
} from './helpers';

// A: owner da escola A. B: owner da escola B. D: coach de A. E: admin de A.
let userA: TestUser;
let userB: TestUser;
let userD: TestUser;
let userE: TestUser;
let schoolA: School;
let schoolB: School;
const schoolIds: string[] = [];

interface InviteRow {
  id: string;
  created_at: string;
  school_id: string;
  role: string;
  expires_at: string;
  created_by: string | null;
  accepted_at: string | null;
  accepted_by: string | null;
  revoked_at: string | null;
}

async function adminGetInvite(id: string): Promise<InviteRow | null> {
  const { data, error } = await admin.from('school_invites').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  return data as InviteRow | null;
}

/** Token no formato certo que não é de convite nenhum. */
function randomToken(): string {
  return randomBytes(32).toString('base64url');
}

beforeAll(async () => {
  [userA, userB, userD, userE] = await Promise.all([
    createTestUser('inv-a'),
    createTestUser('inv-b'),
    createTestUser('inv-d'),
    createTestUser('inv-e'),
  ]);
  schoolA = await createSchool(userA, 'Escola A convites (teste)');
  schoolIds.push(schoolA.id);
  schoolB = await createSchool(userB, 'Escola B convites (teste)');
  schoolIds.push(schoolB.id);
  await addMember(userA, schoolA.id, userD, 'coach');
  await addMember(userA, schoolA.id, userE, 'admin');
});

afterAll(async () => {
  await cleanup(schoolIds);
});

describe('create_school_invite', () => {
  it('o owner cria convite de treinador e de administrador, com token novo a cada vez', async () => {
    const coach = await createInvite(userA, schoolA.id, 'coach');
    const adminInvite = await createInvite(userA, schoolA.id, 'admin');

    for (const invite of [coach, adminInvite]) {
      expect(invite.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    }
    expect(coach.token).not.toBe(adminInvite.token);

    expect(await adminGetInvite(coach.invite_id)).toMatchObject({
      school_id: schoolA.id,
      role: 'coach',
      created_by: userA.id,
      accepted_at: null,
      revoked_at: null,
    });
    expect((await adminGetInvite(adminInvite.invite_id))?.role).toBe('admin');
  });

  it('vale 7 dias', async () => {
    // As duas datas vêm do relógio do banco (o mesmo now() da transação): o teste não depende
    // do relógio deste computador.
    const invite = await createInvite(userA, schoolA.id, 'coach');
    const row = await adminGetInvite(invite.invite_id);
    const created = new Date(row!.created_at).getTime();
    const expires = new Date(invite.expires_at).getTime();
    expect(new Date(row!.expires_at).getTime()).toBe(expires);
    expect(expires - created).toBe(7 * 24 * 60 * 60 * 1000);
  });

  it('o banco guarda só o hash, que nem o owner lê', async () => {
    const invite = await createInvite(userA, schoolA.id, 'coach');

    const hash = await userA.client
      .from('school_invites')
      .select('token_hash')
      .eq('id', invite.invite_id);
    expect(hash.error?.code).toBe(PERMISSION_DENIED);

    const { data } = await admin
      .from('school_invites')
      .select('token_hash')
      .eq('id', invite.invite_id)
      .single();
    expect(JSON.stringify(data)).not.toContain(invite.token);

    const visible = await userA.client
      .from('school_invites')
      .select('id, role, expires_at')
      .eq('id', invite.invite_id);
    expect(visible.data).toEqual([
      { id: invite.invite_id, role: 'coach', expires_at: expect.any(String) },
    ]);
  });

  it('convite nunca dá owner', async () => {
    for (const role of ['owner', 'dono', '']) {
      const { error } = await callCreateInvite(userA, schoolA.id, role);
      expect(error?.hint).toBe('invite_role_invalid');
    }
  });

  it('admin, coach, quem não está logado e o owner de outra escola não convidam', async () => {
    for (const user of [userD, userE, userB]) {
      const { error } = await callCreateInvite(user, schoolA.id, 'coach');
      expect(error?.code).toBe(PERMISSION_DENIED);
    }
    const anon = await anonClient().rpc('create_school_invite', {
      p_school_id: schoolA.id,
      p_role: 'coach',
    });
    expect(anon.error?.code).toBe(PERMISSION_DENIED);
  });

  it('ninguém escreve direto na tabela, nem o owner', async () => {
    const insert = await userA.client.from('school_invites').insert({
      school_id: schoolA.id,
      role: 'coach',
      token_hash: '\\x' + '00'.repeat(32),
      expires_at: '2099-01-01T00:00:00Z',
    });
    expect(insert.error?.code).toBe(PERMISSION_DENIED);

    const invite = await createInvite(userA, schoolA.id, 'coach');
    const update = await userA.client
      .from('school_invites')
      .update({ expires_at: '2099-01-01T00:00:00Z' })
      .eq('id', invite.invite_id);
    expect(update.error?.code).toBe(PERMISSION_DENIED);

    const remove = await userA.client.from('school_invites').delete().eq('id', invite.invite_id);
    expect(remove.error?.code).toBe(PERMISSION_DENIED);
    expect(await adminGetInvite(invite.invite_id)).not.toBeNull();
  });

  it('no máximo 20 convites esperando resposta por escola', async () => {
    const owner = await createTestUser('inv-limit');
    const school = await createSchool(owner, 'Escola limite convites (teste)');
    schoolIds.push(school.id);

    const invites = [];
    for (let i = 0; i < 20; i++) invites.push(await createInvite(owner, school.id, 'coach'));
    const extra = await callCreateInvite(owner, school.id, 'coach');
    expect(extra.error?.hint).toBe('too_many_invites');

    // Cancelado não conta mais.
    const revoked = await owner.client.rpc('revoke_school_invite', {
      p_invite_id: invites[0]!.invite_id,
    });
    expect(revoked.error).toBeNull();
    const again = await callCreateInvite(owner, school.id, 'coach');
    expect(again.error).toBeNull();
  });
});

describe('quem lê e cancela convites', () => {
  it('admin, coach e o owner de outra escola não leem os convites de A', async () => {
    await createInvite(userA, schoolA.id, 'coach');
    for (const user of [userD, userE, userB]) {
      const { data, error } = await user.client
        .from('school_invites')
        .select('id')
        .eq('school_id', schoolA.id);
      expect(error).toBeNull();
      expect(data).toEqual([]);
    }
  });

  it('o owner cancela; cancelar de novo não dá erro', async () => {
    const invite = await createInvite(userA, schoolA.id, 'coach');
    for (let i = 0; i < 2; i++) {
      const { error } = await userA.client.rpc('revoke_school_invite', {
        p_invite_id: invite.invite_id,
      });
      expect(error).toBeNull();
    }
    expect((await adminGetInvite(invite.invite_id))?.revoked_at).not.toBeNull();
  });

  it('admin, coach e o owner de outra escola não cancelam (nem descobrem se o convite existe)', async () => {
    const invite = await createInvite(userA, schoolA.id, 'coach');
    for (const user of [userD, userE, userB]) {
      const { error } = await user.client.rpc('revoke_school_invite', {
        p_invite_id: invite.invite_id,
      });
      expect(error?.hint).toBe('invite_not_found');
    }
    expect((await adminGetInvite(invite.invite_id))?.revoked_at).toBeNull();
  });
});

describe('accept_school_invite', () => {
  it('quem abre o link vira membro com o papel do convite', async () => {
    for (const role of ['coach', 'admin'] as const) {
      const invited = await createTestUser(`inv-ok-${role}`);
      const invite = await createInvite(userA, schoolA.id, role);

      const preview = await invited.client.rpc('school_invite_preview', { p_token: invite.token });
      expect(preview.error).toBeNull();
      expect(preview.data).toEqual([
        { school_name: 'Escola A convites (teste)', role, expires_at: invite.expires_at },
      ]);

      const { data, error } = await callAcceptInvite(invited, invite.token);
      expect(error).toBeNull();
      expect(data).toEqual([{ school_id: schoolA.id, role }]);

      const members = await adminGetMembers(schoolA.id);
      expect(members.find((m) => m.user_id === invited.id)?.role).toBe(role);
      expect(await adminGetInvite(invite.invite_id)).toMatchObject({
        accepted_by: invited.id,
        accepted_at: expect.any(String),
      });
    }
  });

  it('convite usado é recusado; quem já aceitou recebe "já faz parte"', async () => {
    const first = await createTestUser('inv-used-1');
    const second = await createTestUser('inv-used-2');
    const invite = await createInvite(userA, schoolA.id, 'coach');
    expect((await callAcceptInvite(first, invite.token)).error).toBeNull();

    const reused = await callAcceptInvite(second, invite.token);
    expect(reused.error?.hint).toBe('invite_used');
    const preview = await second.client.rpc('school_invite_preview', { p_token: invite.token });
    expect(preview.error?.hint).toBe('invite_used');

    // Duplo toque de quem aceitou.
    const again = await callAcceptInvite(first, invite.token);
    expect(again.error?.hint).toBe('already_member');

    expect((await adminGetMembers(schoolA.id)).some((m) => m.user_id === second.id)).toBe(false);

    // Convite usado não se cancela.
    const revoke = await userA.client.rpc('revoke_school_invite', {
      p_invite_id: invite.invite_id,
    });
    expect(revoke.error?.hint).toBe('invite_used');
  });

  it('convite vencido é recusado', async () => {
    const invited = await createTestUser('inv-expired');
    const invite = await createInvite(userA, schoolA.id, 'coach');
    // Um dia de folga: vencido para o banco mesmo com o relógio deste computador adiantado.
    const day = 24 * 60 * 60 * 1000;
    const past = new Date(Date.now() - 8 * day).toISOString();
    const expired = new Date(Date.now() - day).toISOString();
    const { error: backdate } = await admin
      .from('school_invites')
      .update({ created_at: past, expires_at: expired })
      .eq('id', invite.invite_id);
    if (backdate) throw backdate;

    expect((await callAcceptInvite(invited, invite.token)).error?.hint).toBe('invite_expired');
    expect((await adminGetMembers(schoolA.id)).some((m) => m.user_id === invited.id)).toBe(false);
  });

  it('convite cancelado é recusado', async () => {
    const invited = await createTestUser('inv-revoked');
    const invite = await createInvite(userA, schoolA.id, 'coach');
    await userA.client.rpc('revoke_school_invite', { p_invite_id: invite.invite_id });

    expect((await callAcceptInvite(invited, invite.token)).error?.hint).toBe('invite_revoked');
  });

  it('token inexistente ou malformado é recusado, sem o token no erro', async () => {
    const invited = await createTestUser('inv-bad');
    const valid = await createInvite(userA, schoolA.id, 'coach');
    for (const token of [
      randomToken(),
      'abc',
      '',
      `${valid.token}=`,
      `${valid.token.slice(0, 42)}+`,
    ]) {
      const { error } = await callAcceptInvite(invited, token);
      expect(error?.hint).toBe('invite_not_found');
      if (token.length > 3) expect(JSON.stringify(error)).not.toContain(token);
    }
    expect((await adminGetMembers(schoolA.id)).some((m) => m.user_id === invited.id)).toBe(false);
  });

  it('quem não está logado não vê nem aceita', async () => {
    const invite = await createInvite(userA, schoolA.id, 'coach');
    const anon = anonClient();
    expect((await anon.rpc('school_invite_preview', { p_token: invite.token })).error?.code).toBe(
      PERMISSION_DENIED,
    );
    expect(
      (
        await anon.rpc('accept_school_invite', {
          p_token: invite.token,
          p_full_name: 'Pessoa Anônima',
        })
      ).error?.code,
    ).toBe(PERMISSION_DENIED);
    expect((await adminGetInvite(invite.invite_id))?.accepted_at).toBeNull();
  });

  it('membro da escola recebe "já faz parte", sem gastar o convite', async () => {
    const invite = await createInvite(userA, schoolA.id, 'admin');
    for (const user of [userA, userD]) {
      expect((await callAcceptInvite(user, invite.token)).error?.hint).toBe('already_member');
    }
    expect((await adminGetInvite(invite.invite_id))?.accepted_at).toBeNull();
    expect((await adminGetMembers(schoolA.id)).find((m) => m.user_id === userD.id)?.role).toBe(
      'coach',
    );
  });

  it('convite de outra escola: quem já é de uma escola é recusado', async () => {
    const invite = await createInvite(userA, schoolA.id, 'coach');
    const { error } = await callAcceptInvite(userB, invite.token);
    expect(error?.hint).toBe('member_of_other_school');
    expect((await adminGetMembers(schoolA.id)).some((m) => m.user_id === userB.id)).toBe(false);
    expect((await adminGetInvite(invite.invite_id))?.accepted_at).toBeNull();
  });

  it('duas pessoas aceitando o mesmo convite ao mesmo tempo: só uma entra', async () => {
    const [x, y, z] = await Promise.all([
      createTestUser('inv-race-x'),
      createTestUser('inv-race-y'),
      createTestUser('inv-race-z'),
    ]);
    const invite = await createInvite(userA, schoolA.id, 'coach');
    const results = await Promise.all([x, y, z].map((u) => callAcceptInvite(u, invite.token)));

    expect(results.filter((r) => r.error === null)).toHaveLength(1);
    expect(results.filter((r) => r.error?.hint === 'invite_used')).toHaveLength(2);
    const ids = new Set((await adminGetMembers(schoolA.id)).map((m) => m.user_id));
    expect([x, y, z].filter((u) => ids.has(u.id))).toHaveLength(1);
  });
});

describe('o treinador convidado', () => {
  it('faz a chamada e não lê responsáveis, dados pessoais dos alunos nem importações', async () => {
    const group = await createClassGroup(userA, schoolA.id, {
      name: 'Todo dia convites (teste)',
      weekdays: EVERY_DAY,
    });
    const student = await createStudent(userA, schoolA.id, group.id, {
      p_name: 'Aluno da chamada (teste)',
      p_birth_date: '2016-04-04',
      p_document: '52998224725',
    });

    const coach = await createTestUser('inv-coach-call');
    await addMember(userA, schoolA.id, coach, 'coach');

    const result = await saveAttendance(coach, group.id, todayInSaoPaulo(), [
      { student_id: student.id, status: 'present' },
    ]);
    expect(result.results).toEqual([{ student_id: student.id, status: 'saved' }]);

    for (const table of ['guardians', 'student_personal_data', 'imports'] as const) {
      const { data, error } = await coach.client.from(table).select('school_id');
      expect(error).toBeNull();
      expect(data).toEqual([]);
    }
  });
});

describe('list_school_members', () => {
  it('o owner vê a equipe com e-mail e papel, e qual linha é a dele', async () => {
    const { data, error } = await userA.client.rpc('list_school_members', {
      p_school_id: schoolA.id,
    });
    expect(error).toBeNull();
    const rows = data as { member_id: string; role: string; email: string; is_me: boolean }[];
    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ role: 'owner', email: userA.email, is_me: true }),
        expect.objectContaining({ role: 'coach', email: userD.email, is_me: false }),
        expect.objectContaining({ role: 'admin', email: userE.email, is_me: false }),
      ]),
    );
    expect(rows.map((r) => r.member_id).sort()).toEqual(
      (await adminGetMembers(schoolA.id)).map((m) => m.id).sort(),
    );
  });

  it('admin, coach e o owner de outra escola não veem', async () => {
    for (const user of [userD, userE, userB]) {
      const { error } = await user.client.rpc('list_school_members', { p_school_id: schoolA.id });
      expect(error?.code).toBe(PERMISSION_DENIED);
    }
  });
});
