import { z } from 'zod';
import { NETWORK_ERROR_MESSAGE, UNKNOWN_ERROR_MESSAGE } from './authErrors';
import type { DbErrorLike } from './schoolErrors';

// ---------------------------------------------------------------------------
// Papéis e permissões
// ---------------------------------------------------------------------------

/** Papel na escola (`school_members.role`). */
export type SchoolRole = 'owner' | 'admin' | 'coach';

/** Papel que um convite pode dar: nunca owner. */
export const inviteRoleSchema = z.enum(['admin', 'coach']);
export type InviteRole = z.infer<typeof inviteRoleSchema>;

/** Nome do papel na tela ("Dono", "Administrador", "Treinador"). */
export const ROLE_LABELS: Record<SchoolRole, string> = {
  owner: 'Dono',
  admin: 'Administrador',
  coach: 'Treinador',
};

/** O papel dentro de uma frase ("na função de treinador"). */
export function roleInSentence(role: SchoolRole): string {
  return ROLE_LABELS[role].toLowerCase();
}

/**
 * O que cada papel pode fazer no app (tabela de papéis em docs/arquitetura.md). Só esconde
 * botões e telas: quem decide de verdade é o RLS.
 */
export interface RolePermissions {
  /** Cadastrar, importar, editar, inativar alunos e mexer nas matrículas. */
  manageStudents: boolean;
  /** Criar, editar e arquivar turmas. */
  manageClassGroups: boolean;
  /** Ver cobranças, o painel financeiro e cobrar pelo WhatsApp. */
  viewFinance: boolean;
  /** Ver telefone e dados do responsável. */
  viewGuardians: boolean;
  /** Tela Equipe: convidar, trocar papel e remover. */
  manageTeam: boolean;
}

export function rolePermissions(role: SchoolRole): RolePermissions {
  const staff = role === 'owner' || role === 'admin';
  return {
    manageStudents: staff,
    manageClassGroups: staff,
    viewFinance: staff,
    viewGuardians: staff,
    manageTeam: role === 'owner',
  };
}

// ---------------------------------------------------------------------------
// Lista da equipe
// ---------------------------------------------------------------------------

/** Membro como o `list_school_members` devolve. */
export interface TeamMember {
  member_id: string;
  role: SchoolRole;
  email: string;
  created_at: string;
  is_me: boolean;
}

const ROLE_ORDER: Record<SchoolRole, number> = { owner: 0, admin: 1, coach: 2 };

/** Dono primeiro, depois administradores e treinadores; dentro do papel, por e-mail. */
export function sortTeamMembers<T extends Pick<TeamMember, 'role' | 'email'>>(members: T[]): T[] {
  return [...members].sort(
    (a, b) =>
      ROLE_ORDER[a.role] - ROLE_ORDER[b.role] ||
      a.email.localeCompare(b.email, 'pt-BR', { sensitivity: 'base' }),
  );
}

// ---------------------------------------------------------------------------
// Convite
// ---------------------------------------------------------------------------

/** Token do convite: 32 bytes em base64url sem "=" (43 caracteres), como o banco gera. */
export const inviteTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

export function isInviteToken(value: unknown): value is string {
  return inviteTokenSchema.safeParse(value).success;
}

/** Caminho da tela do convite no app e na web. */
export function invitePath(token: string): string {
  return `/convite/${token}`;
}

/** Fuso da validade no texto do convite (decisão do Lucas, tarefa 24). */
export const INVITE_TIME_ZONE = 'America/Sao_Paulo';

/** "2026-11-19T13:18:20Z" → "19/11", no fuso de São Paulo. */
export function inviteExpiryLabel(expiresAt: string): string {
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: INVITE_TIME_ZONE,
    day: '2-digit',
    month: '2-digit',
  }).format(new Date(expiresAt));
}

/** Texto aprovado (tarefa 24) que o dono manda pelo WhatsApp com o link do convite. */
export function inviteMessage(params: {
  schoolName: string;
  role: InviteRole;
  link: string;
  expiresAt: string;
}): string {
  return (
    `Oi! A ${params.schoolName} convidou você para a equipe no FUTFuture, ` +
    `na função de ${roleInSentence(params.role)}. ` +
    `Para entrar, abra o link: ${params.link} (vale até ${inviteExpiryLabel(params.expiresAt)}).`
  );
}

/** Link do WhatsApp sem destinatário: o dono escolhe para quem mandar. */
export function inviteWhatsAppUrl(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

// ---------------------------------------------------------------------------
// Erros
// ---------------------------------------------------------------------------

const INVITE_NOT_FOUND_MESSAGE =
  'Não encontramos esse convite. Confira se o link veio inteiro ou peça um novo.';

// Frases pelo hint fixo das funções do banco (message e details nunca são lidos).
const TEAM_HINT_MESSAGES: Record<string, string> = {
  invite_not_found: INVITE_NOT_FOUND_MESSAGE,
  invite_used: 'Este convite já foi usado. Peça um novo ao dono da escola.',
  invite_revoked: 'Este convite foi cancelado. Peça um novo ao dono da escola.',
  invite_expired: 'Este convite venceu. Peça um novo ao dono da escola.',
  already_member: 'Você já faz parte desta equipe.',
  member_of_other_school:
    'Esta conta já faz parte de outra escola. Para entrar nesta equipe, crie uma conta com outro e-mail.',
  too_many_invites:
    'A escola já tem 20 convites esperando resposta. Cancele algum antes de criar outro.',
  invite_role_invalid: 'Escolha treinador ou administrador.',
};

/** Hints em que o convite não serve mais (a tela do convite não oferece "Aceitar"). */
export const INVITE_DEAD_HINTS = [
  'invite_not_found',
  'invite_used',
  'invite_revoked',
  'invite_expired',
  'already_member',
  'member_of_other_school',
] as const;

/**
 * Erro da equipe ou do convite → frase para a pessoa. `status` 0: a requisição nem chegou ao
 * servidor.
 */
export function teamErrorMessage(error: DbErrorLike, status?: number): string {
  if (status === 0) return NETWORK_ERROR_MESSAGE;
  const byHint = error.hint ? TEAM_HINT_MESSAGES[error.hint] : undefined;
  if (byHint) return byHint;
  if (error.code === '42501') {
    return 'Só o dono da escola pode mexer na equipe. Se você é o dono, entre de novo.';
  }
  return UNKNOWN_ERROR_MESSAGE;
}
