import {
  sortTeamMembers,
  teamErrorMessage,
  type InviteRole,
  type MemberNameData,
  type TeamMember,
} from '@futfuture/shared';
import type { Result } from '../classGroups/api';
import { supabase } from '../lib/supabase';

// Tudo com o token do usuário. Só o owner lê a equipe e os convites, convida, cancela, troca
// papel (só entre admin e coach) e remove: as funções e o RLS recusam o resto. O erro vira frase
// só pelo code e pelo hint (message e details nunca aparecem nem vão para log).

interface DbResponse {
  data: unknown;
  error: { code?: string; hint?: string } | null;
  status: number;
}

/** Convite esperando resposta, como a tela mostra. Nunca o token nem o hash. */
export interface PendingInvite {
  id: string;
  role: InviteRole;
  createdAt: string;
  expiresAt: string;
}

/** Convite recém-criado: o token só existe aqui, uma vez. */
export interface CreatedInvite {
  inviteId: string;
  token: string;
  expiresAt: string;
}

export const MEMBER_GONE_MESSAGE =
  'Essa pessoa não está mais na equipe, ou o papel dela não pode ser trocado. Atualize a lista.';

function failure<T>({ error, status }: DbResponse): Result<T> {
  return { data: null, error: teamErrorMessage(error ?? {}, status) };
}

export async function listTeamMembers(schoolId: string): Promise<Result<TeamMember[]>> {
  const response = await supabase.rpc('list_school_members', { p_school_id: schoolId });
  if (response.error) return failure(response);
  return { data: sortTeamMembers((response.data ?? []) as TeamMember[]), error: null };
}

/** Convites sem resposta, ainda na validade, do mais novo para o mais antigo. */
export async function listPendingInvites(schoolId: string): Promise<Result<PendingInvite[]>> {
  const response = await supabase
    .from('school_invites')
    .select('id, role, created_at, expires_at')
    .eq('school_id', schoolId)
    .is('accepted_at', null)
    .is('revoked_at', null)
    // Pelo relógio do aparelho: só para não listar o que já venceu. Quem confere é o banco.
    .gt('expires_at', new Date().toISOString())
    .order('created_at', { ascending: false });
  if (response.error) return failure(response);
  const rows = (response.data ?? []) as {
    id: string;
    role: InviteRole;
    created_at: string;
    expires_at: string;
  }[];
  return {
    data: rows
      .map((row) => ({
        id: row.id,
        role: row.role,
        createdAt: row.created_at,
        expiresAt: row.expires_at,
      }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    error: null,
  };
}

export async function createInvite(
  schoolId: string,
  role: InviteRole,
): Promise<Result<CreatedInvite>> {
  const response = await supabase.rpc('create_school_invite', {
    p_school_id: schoolId,
    p_role: role,
  });
  if (response.error) return failure(response);
  const row = (
    (response.data ?? []) as { invite_id: string; token: string; expires_at: string }[]
  )[0];
  if (!row) return failure({ data: null, error: {}, status: 500 });
  return {
    data: { inviteId: row.invite_id, token: row.token, expiresAt: row.expires_at },
    error: null,
  };
}

export async function revokeInvite(inviteId: string): Promise<Result<true>> {
  const response = await supabase.rpc('revoke_school_invite', { p_invite_id: inviteId });
  if (response.error) return failure(response);
  return { data: true, error: null };
}

/**
 * Troca o papel entre admin e coach. Sem linha alterada (o RLS não deixou, ou a pessoa saiu),
 * avisa em vez de fingir que deu certo.
 */
export async function changeMemberRole(memberId: string, role: InviteRole): Promise<Result<true>> {
  const response = await supabase
    .from('school_members')
    .update({ role })
    .eq('id', memberId)
    .select('id');
  if (response.error) return failure(response);
  if (((response.data ?? []) as unknown[]).length === 0) {
    return { data: null, error: MEMBER_GONE_MESSAGE };
  }
  return { data: true, error: null };
}

/** Tira a pessoa da escola. O gatilho do último dono continua valendo no banco. */
export async function removeMember(memberId: string): Promise<Result<true>> {
  const response = await supabase.from('school_members').delete().eq('id', memberId).select('id');
  if (response.error) return failure(response);
  if (((response.data ?? []) as unknown[]).length === 0) {
    return { data: null, error: MEMBER_GONE_MESSAGE };
  }
  return { data: true, error: null };
}

// ---------------------------------------------------------------------------
// Tela do convite (quem recebeu o link)
// ---------------------------------------------------------------------------

/**
 * Resultado da prévia e do aceite: além da frase, o hint fixo do banco (a tela decide o botão
 * por ele) e se foi falta de internet. O token nunca entra em erro nem em log.
 */
export type InviteResult<T> =
  { data: T; error: null } | { data: null; error: string; hint: string | null; network: boolean };

function inviteFailure<T>({ error, status }: DbResponse): InviteResult<T> {
  return {
    data: null,
    error: teamErrorMessage(error ?? {}, status),
    hint: error?.hint && /^[a-z_]{1,40}$/.test(error.hint) ? error.hint : null,
    network: status === 0,
  };
}

export interface InvitePreview {
  schoolName: string;
  role: InviteRole;
  expiresAt: string;
}

/** Nome da escola, função e validade. Só para quem está logado (a função exige). */
export async function previewInvite(token: string): Promise<InviteResult<InvitePreview>> {
  const response = await supabase.rpc('school_invite_preview', { p_token: token });
  if (response.error) return inviteFailure(response);
  const row = (
    (response.data ?? []) as { school_name: string; role: InviteRole; expires_at: string }[]
  )[0];
  if (!row) return inviteFailure({ data: null, error: { hint: 'invite_not_found' }, status: 404 });
  return {
    data: { schoolName: row.school_name, role: row.role, expiresAt: row.expires_at },
    error: null,
  };
}

/** Vira membro da escola do convite, com a função dele e o nome informado. */
export async function acceptInvite(
  token: string,
  names: MemberNameData,
): Promise<InviteResult<{ schoolId: string; role: InviteRole }>> {
  const response = await supabase.rpc('accept_school_invite', {
    p_token: token,
    p_full_name: names.fullName,
    p_nickname: names.nickname,
  });
  if (response.error) return inviteFailure(response);
  const row = ((response.data ?? []) as { school_id: string; role: InviteRole }[])[0];
  if (!row) return inviteFailure({ data: null, error: {}, status: 500 });
  return { data: { schoolId: row.school_id, role: row.role }, error: null };
}
