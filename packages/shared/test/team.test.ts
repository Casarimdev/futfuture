import { describe, expect, it } from 'vitest';
import {
  inviteExpiryLabel,
  inviteMessage,
  invitePath,
  inviteRoleSchema,
  inviteWhatsAppUrl,
  isInviteToken,
  MEMBER_NAME_FIELD_HINTS,
  MEMBER_NAME_MESSAGES,
  cleanMemberText,
  memberDisplayName,
  memberNameSchema,
  rolePermissions,
  sortTeamMembers,
  teamErrorMessage,
} from '../src/team';
import { NETWORK_ERROR_MESSAGE, UNKNOWN_ERROR_MESSAGE } from '../src/authErrors';
import { MEMBER_NAME_CASES } from './fixtures/memberNameCases';

const TOKEN = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJ0123_-9';

describe('rolePermissions', () => {
  it('o owner faz tudo, inclusive a equipe', () => {
    expect(rolePermissions('owner')).toEqual({
      manageStudents: true,
      manageClassGroups: true,
      viewFinance: true,
      viewGuardians: true,
      manageTeam: true,
      editSchool: true,
      writeAnnouncements: true,
    });
  });

  it('o admin faz tudo menos a equipe', () => {
    expect(rolePermissions('admin')).toEqual({
      manageStudents: true,
      manageClassGroups: true,
      viewFinance: true,
      viewGuardians: true,
      manageTeam: false,
      editSchool: false,
      writeAnnouncements: true,
    });
  });

  it('o coach não mexe em alunos, turmas, financeiro, responsáveis, equipe nem escreve comunicados', () => {
    expect(Object.values(rolePermissions('coach')).every((allowed) => !allowed)).toBe(true);
  });
});

describe('sortTeamMembers', () => {
  it('dono, administradores e treinadores; dentro do papel, por e-mail sem acento nem caixa', () => {
    const sorted = sortTeamMembers([
      { role: 'coach' as const, email: 'zeca@exemplo.com' },
      { role: 'admin' as const, email: 'bia@exemplo.com' },
      { role: 'coach' as const, email: 'Ana@exemplo.com' },
      { role: 'owner' as const, email: 'yuri@exemplo.com' },
      { role: 'admin' as const, email: 'álvaro@exemplo.com' },
    ]);
    expect(sorted.map((m) => m.email)).toEqual([
      'yuri@exemplo.com',
      'álvaro@exemplo.com',
      'bia@exemplo.com',
      'Ana@exemplo.com',
      'zeca@exemplo.com',
    ]);
  });

  it('não muda a lista recebida', () => {
    const members = [
      { role: 'coach' as const, email: 'b@exemplo.com' },
      { role: 'owner' as const, email: 'a@exemplo.com' },
    ];
    sortTeamMembers(members);
    expect(members[0]!.role).toBe('coach');
  });

  it('dentro do papel, pelo nome mostrado: apelido, senão nome, senão e-mail', () => {
    const sorted = sortTeamMembers([
      { role: 'coach' as const, email: 'a@exemplo.com', full_name: 'Zélia Prado', nickname: null },
      {
        role: 'coach' as const,
        email: 'b@exemplo.com',
        full_name: 'Bruno Lima',
        nickname: 'Prof. Léo',
      },
      { role: 'coach' as const, email: 'mario@exemplo.com', full_name: null, nickname: null },
      { role: 'coach' as const, email: 'c@exemplo.com', full_name: 'Ângela Reis' },
      { role: 'owner' as const, email: 'z@exemplo.com', full_name: 'Yuri Dono', nickname: null },
    ]);
    expect(sorted.map(memberDisplayName)).toEqual([
      'Yuri Dono',
      'Ângela Reis',
      'mario@exemplo.com',
      'Prof. Léo',
      'Zélia Prado',
    ]);
  });
});

describe('memberDisplayName', () => {
  it('apelido, senão nome, senão e-mail', () => {
    const email = 'leo@exemplo.com';
    expect(memberDisplayName({ email, full_name: 'Leonardo Souza', nickname: 'Prof. Léo' })).toBe(
      'Prof. Léo',
    );
    expect(memberDisplayName({ email, full_name: 'Leonardo Souza', nickname: null })).toBe(
      'Leonardo Souza',
    );
    expect(memberDisplayName({ email, full_name: null, nickname: null })).toBe(email);
    expect(memberDisplayName({ email })).toBe(email);
  });
});

describe('nome e apelido do membro', () => {
  it('junta espaços repetidos e tira os das pontas', () => {
    expect(cleanMemberText('  Ana \t  Luísa\n ')).toBe('Ana Luísa');
  });

  // Os mesmos casos rodam no banco (supabase/tests/member-names.test.ts).
  it.each(MEMBER_NAME_CASES)('$label', ({ fullName, nickname, expected }) => {
    const result = memberNameSchema.safeParse({ fullName, nickname });
    if ('hint' in expected) {
      expect(result.success).toBe(false);
      const field = MEMBER_NAME_FIELD_HINTS[expected.hint];
      const issues = result.error?.issues ?? [];
      expect(issues.map((issue) => issue.path[0])).toEqual([field]);
      expect(issues[0]?.message).toBe(teamErrorMessage({ hint: expected.hint }));
    } else {
      expect(result.success).toBe(true);
      expect(result.data).toEqual(expected);
    }
  });

  it('o tamanho conta letras, não unidades do JavaScript (emoji conta 1)', () => {
    const rocket = String.fromCodePoint(0x1f680);
    const name = `${'a'.repeat(59)} ${rocket.repeat(60)}`;
    expect(name.length).toBeGreaterThan(120);
    expect(memberNameSchema.safeParse({ fullName: name, nickname: '' }).success).toBe(true);
  });

  it('erro do nome tem frase própria para cada caso', () => {
    expect(
      memberNameSchema.safeParse({ fullName: 'Léo', nickname: '' }).error?.issues[0]?.message,
    ).toBe(MEMBER_NAME_MESSAGES.short);
    expect(teamErrorMessage({ hint: 'member_name_forbidden' })).toBe(
      'Só o dono da escola muda o nome de outra pessoa.',
    );
    expect(teamErrorMessage({ hint: 'member_not_found' })).toBe(
      'Não encontramos essa pessoa na equipe. Atualize a lista.',
    );
  });
});

describe('convite', () => {
  it('o papel do convite é só admin ou coach', () => {
    expect(inviteRoleSchema.safeParse('coach').success).toBe(true);
    expect(inviteRoleSchema.safeParse('admin').success).toBe(true);
    expect(inviteRoleSchema.safeParse('owner').success).toBe(false);
  });

  it('token: 43 caracteres base64url', () => {
    expect(isInviteToken(TOKEN)).toBe(true);
    expect(isInviteToken(TOKEN.slice(1))).toBe(false);
    expect(isInviteToken(TOKEN.slice(1) + '=')).toBe(false);
    expect(isInviteToken(TOKEN.slice(1) + '+')).toBe(false);
    expect(isInviteToken(undefined)).toBe(false);
    expect(isInviteToken([TOKEN])).toBe(false);
  });

  it('caminho da tela', () => {
    expect(invitePath(TOKEN)).toBe(`/convite/${TOKEN}`);
  });

  it('validade em dd/mm no fuso de São Paulo, mesmo perto da meia-noite', () => {
    expect(inviteExpiryLabel('2026-11-19T15:00:00Z')).toBe('19/11');
    // 01:30 UTC do dia 20 ainda é 22:30 do dia 19 em São Paulo.
    expect(inviteExpiryLabel('2026-11-20T01:30:00Z')).toBe('19/11');
    expect(inviteExpiryLabel('2026-12-31T23:59:00-03:00')).toBe('31/12');
  });

  it('texto aprovado, com o papel em minúsculas', () => {
    const link = `https://futfuture.exemplo/convite/${TOKEN}`;
    expect(
      inviteMessage({
        schoolName: 'Escolinha Teste',
        role: 'coach',
        link,
        expiresAt: '2026-11-19T15:00:00Z',
      }),
    ).toBe(
      'Oi! A Escolinha Teste convidou você para a equipe no FUTFuture, na função de treinador. ' +
        `Para entrar, abra o link: ${link} (vale até 19/11).`,
    );
    expect(
      inviteMessage({ schoolName: 'X', role: 'admin', link, expiresAt: '2026-11-19T15:00:00Z' }),
    ).toContain('na função de administrador.');
  });

  it('WhatsApp sem destinatário, com o texto codificado', () => {
    const url = inviteWhatsAppUrl('Oi! Link: https://a.b/convite/x?y=1&z=2');
    expect(url.startsWith('https://wa.me/?text=')).toBe(true);
    expect(decodeURIComponent(url.slice('https://wa.me/?text='.length))).toBe(
      'Oi! Link: https://a.b/convite/x?y=1&z=2',
    );
  });
});

describe('teamErrorMessage', () => {
  it('cada recusa do convite tem a sua frase', () => {
    expect(teamErrorMessage({ hint: 'invite_expired' })).toBe(
      'Este convite venceu. Peça um novo ao dono da escola.',
    );
    expect(teamErrorMessage({ hint: 'invite_used' })).toContain('já foi usado');
    expect(teamErrorMessage({ hint: 'invite_revoked' })).toContain('cancelado');
    expect(teamErrorMessage({ hint: 'invite_not_found' })).toContain('Não encontramos');
    expect(teamErrorMessage({ hint: 'already_member' })).toBe('Você já faz parte desta equipe.');
    expect(teamErrorMessage({ hint: 'member_of_other_school' })).toContain('outra escola');
    expect(teamErrorMessage({ hint: 'too_many_invites' })).toContain('20 convites');
  });

  it('sem internet, sem permissão e desconhecido', () => {
    expect(teamErrorMessage({}, 0)).toBe(NETWORK_ERROR_MESSAGE);
    expect(teamErrorMessage({ code: '42501' })).toContain('Só o dono');
    expect(teamErrorMessage({ code: 'XX000', hint: 'outro' })).toBe(UNKNOWN_ERROR_MESSAGE);
  });
});
