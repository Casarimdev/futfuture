// Equipe e convites no mock do Supabase: list_school_members, create_school_invite,
// revoke_school_invite, select de school_invites e update/delete de school_members, com as
// regras do banco que a tela usa (só owner; papel só entre admin e coach; linha do owner fixa).

export interface TeamMemberRow {
  member_id: string;
  role: 'owner' | 'admin' | 'coach';
  email: string;
  created_at: string;
  is_me: boolean;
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

export function createTeamMock(getRole: () => 'owner' | 'admin' | 'coach' | null) {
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
    setInvites(rows: InviteRow[]) {
      invites = rows;
    },
    getInvites: () => invites,
    fail(value = true) {
      fails = value;
    },

    /** Resultado da função, ou `null` se não é da equipe. */
    rpc(fn: string, args: Record<string, unknown>): Result | null {
      if (!['list_school_members', 'create_school_invite', 'revoke_school_invite'].includes(fn)) {
        return null;
      }
      if (fails) return { data: null, error: networkError, status: 0 };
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
