import { cleanMemberText } from '@futfuture/shared';

// Equipe e convites no mock do Supabase: list_school_members, create_school_invite,
// revoke_school_invite, set_member_name, select de school_invites e update/delete de
// school_members, com as regras do banco que a tela usa (só owner; papel só entre admin e coach;
// linha do owner fixa; nome só pelo próprio membro ou pelo dono).

export interface TeamMemberRow {
  member_id: string;
  role: 'owner' | 'admin' | 'coach';
  email: string;
  /** Sem nome: membro antigo, que aparece pelo e-mail. */
  full_name?: string | null;
  nickname?: string | null;
  created_at: string;
  is_me: boolean;
}

/** A linha do próprio usuário em school_members (para "Meus dados"). */
export interface SelfMemberRow {
  id: string;
  full_name: string | null;
  nickname: string | null;
}

export interface InviteRow {
  id: string;
  school_id: string;
  role: 'admin' | 'coach';
  created_at: string;
  expires_at: string;
  accepted_at: string | null;
  revoked_at: string | null;
  /** Só no mock, para conferir o aceite. No banco fica só o hash. */
  token: string;
  /** Só no mock: o nome da escola que a prévia mostra. Padrão: "Escolinha Bola de Ouro". */
  school_name?: string;
}

type Result = {
  data: unknown;
  error: { message: string; details: string; hint: string; code: string } | null;
  status: number;
};

const networkError = { message: 'Failed to fetch', details: '', hint: '', code: '' };

function error(code: string, hint = ''): Result {
  return { data: null, error: { message: '', details: '', hint, code }, status: 400 };
}

interface TeamMockOptions {
  /** Papel do usuário logado na escola dele, ou `null` sem escola. */
  getRole: () => 'owner' | 'admin' | 'coach' | null;
  /** Escola do usuário logado, ou `null`. */
  getSchoolId: () => string | null;
  /** Há alguém logado. */
  signedIn: () => boolean;
  /** O aceite deu certo: a escola passa a aparecer para o usuário (school_members). */
  onAccept: (
    school: { id: string; name: string },
    role: 'admin' | 'coach',
    names: { full_name: string | null; nickname: string | null },
  ) => void;
  /** A linha do próprio usuário, ou `null` sem escola. */
  getSelf: () => SelfMemberRow | null;
  /** O set_member_name mudou a linha do próprio usuário. */
  onSelfName: (names: { full_name: string; nickname: string | null }) => void;
}

export function createTeamMock({
  getRole,
  getSchoolId,
  signedIn,
  onAccept,
  getSelf,
  onSelfName,
}: TeamMockOptions) {
  let members: TeamMemberRow[] = [];
  let invites: InviteRow[] = [];
  let fails = false;
  let nextId = 1;

  const isOwner = () => getRole() === 'owner';

  function newToken(): string {
    const base = `tokenfalso${String(nextId++).padStart(4, '0')}`;
    return (base + 'x'.repeat(43)).slice(0, 43);
  }

  return {
    reset() {
      members = [];
      invites = [];
      fails = false;
      nextId = 1;
    },
    setMembers(rows: TeamMemberRow[]) {
      members = rows;
    },
    getMembers: () => members,
    getSelf,
    setInvites(rows: InviteRow[]) {
      invites = rows;
    },
    getInvites: () => invites,
    fail(value = true) {
      fails = value;
    },

    /** Resultado da função, ou `null` se não é da equipe. */
    rpc(fn: string, args: Record<string, unknown>): Result | null {
      if (
        ![
          'list_school_members',
          'create_school_invite',
          'revoke_school_invite',
          'school_invite_preview',
          'accept_school_invite',
          'set_member_name',
        ].includes(fn)
      ) {
        return null;
      }
      if (fails) return { data: null, error: networkError, status: 0 };
      if (fn === 'set_member_name') {
        // As conferências do banco, na mesma ordem. O formato do nome a tela já conferiu.
        if (!signedIn()) return error('42501');
        const names = {
          full_name: cleanMemberText(String(args.p_full_name ?? '')),
          nickname: cleanMemberText(String(args.p_nickname ?? '')) || null,
        };
        if (!names.full_name) return error('22023', 'member_full_name_missing');
        const self = getSelf();
        const isSelf = self !== null && self.id === args.p_member_id;
        const target = members.find((row) => row.member_id === args.p_member_id);
        if (!isSelf && !target) return error('P0002', 'member_not_found');
        if (!isSelf && !isOwner()) return error('42501', 'member_name_forbidden');
        if (isSelf) onSelfName(names);
        members = members.map((row) =>
          row.member_id === args.p_member_id || (isSelf && row.is_me) ? { ...row, ...names } : row,
        );
        return { data: [names], error: null, status: 200 };
      }
      if (fn === 'school_invite_preview' || fn === 'accept_school_invite') {
        // As mesmas conferências do school_invite_check, na mesma ordem.
        if (!signedIn()) return error('42501');
        const token = args.p_token;
        if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
          return error('P0002', 'invite_not_found');
        }
        const invite = invites.find((row) => row.token === token);
        if (!invite) return error('P0002', 'invite_not_found');
        if (invite.accepted_at) {
          return getSchoolId() === invite.school_id
            ? error('P0001', 'already_member')
            : error('P0001', 'invite_used');
        }
        if (invite.revoked_at) return error('P0001', 'invite_revoked');
        if (invite.expires_at <= new Date().toISOString()) return error('P0001', 'invite_expired');
        if (getSchoolId() === invite.school_id) return error('P0001', 'already_member');
        if (getSchoolId() !== null) return error('P0001', 'member_of_other_school');
        const schoolName = invite.school_name ?? 'Escolinha Bola de Ouro';
        if (fn === 'school_invite_preview') {
          return {
            data: [{ school_name: schoolName, role: invite.role, expires_at: invite.expires_at }],
            error: null,
            status: 200,
          };
        }
        invites = invites.map((row) =>
          row.id === invite.id ? { ...row, accepted_at: new Date().toISOString() } : row,
        );
        onAccept({ id: invite.school_id, name: schoolName }, invite.role, {
          full_name: cleanMemberText(String(args.p_full_name ?? '')) || null,
          nickname: cleanMemberText(String(args.p_nickname ?? '')) || null,
        });
        return {
          data: [{ school_id: invite.school_id, role: invite.role }],
          error: null,
          status: 200,
        };
      }
      if (fn === 'list_school_members') {
        if (!isOwner()) return error('42501');
        return { data: members, error: null, status: 200 };
      }
      if (fn === 'create_school_invite') {
        if (!isOwner()) return error('42501');
        const role = args.p_role;
        if (role !== 'admin' && role !== 'coach') return error('22023', 'invite_role_invalid');
        const pending = invites.filter((row) => !row.accepted_at && !row.revoked_at);
        if (pending.length >= 20) return error('P0001', 'too_many_invites');
        const created = new Date();
        const invite: InviteRow = {
          id: `convite-${nextId++}`,
          school_id: String(args.p_school_id),
          role,
          created_at: created.toISOString(),
          expires_at: new Date(created.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString(),
          accepted_at: null,
          revoked_at: null,
          token: newToken(),
        };
        invites = [...invites, invite];
        return {
          data: [{ invite_id: invite.id, token: invite.token, expires_at: invite.expires_at }],
          error: null,
          status: 200,
        };
      }
      const invite = invites.find((row) => row.id === args.p_invite_id);
      if (!invite || !isOwner()) return error('P0002', 'invite_not_found');
      if (invite.accepted_at) return error('P0001', 'invite_used');
      invites = invites.map((row) =>
        row.id === invite.id
          ? { ...row, revoked_at: row.revoked_at ?? new Date().toISOString() }
          : row,
      );
      return { data: null, error: null, status: 200 };
    },

    /** school_invites: só o select da tela (pendentes e na validade). Sem token nem hash. */
    selectInvites(filters: [string, unknown][], ranges: [string, string, string][]): Result {
      if (fails) return { data: null, error: networkError, status: 0 };
      if (!isOwner()) return { data: [], error: null, status: 200 };
      const rows = invites.filter(
        (row) =>
          filters.every(([column, value]) => row[column as keyof InviteRow] === value) &&
          ranges.every(([column, op, value]) =>
            op === 'gt' ? String(row[column as keyof InviteRow]) > value : true,
          ),
      );
      return {
        data: rows.map(({ id, role, created_at, expires_at }) => ({
          id,
          role,
          created_at,
          expires_at,
        })),
        error: null,
        status: 200,
      };
    },

    /** update (papel) e delete de school_members, como o RLS deixa: só owner, nunca a linha do owner. */
    writeMember(
      op: 'update' | 'delete',
      payload: Record<string, unknown>,
      filters: [string, unknown][],
    ): Result {
      if (fails) return { data: null, error: networkError, status: 0 };
      const id = filters.find(([column]) => column === 'id')?.[1];
      const target = members.find((row) => row.member_id === id);
      // RLS: linha que não pode mexer não aparece (zero linhas, sem erro).
      if (!isOwner() || !target || target.role === 'owner') {
        return { data: [], error: null, status: 200 };
      }
      if (op === 'delete') {
        members = members.filter((row) => row.member_id !== id);
        return { data: [{ id }], error: null, status: 200 };
      }
      const role = payload.role;
      if (role !== 'admin' && role !== 'coach') return error('42501');
      members = members.map((row) => (row.member_id === id ? { ...row, role } : row));
      return { data: [{ id }], error: null, status: 200 };
    },
  };
}
