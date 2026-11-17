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
  /** Escrever e cancelar comunicados e ver os envios (o treinador só lê os enviados). */
  writeAnnouncements: boolean;
  /** Configurações da escola: cor e escudo da página dos pais (na Fase 1, só o owner edita). */
  editSchool: boolean;
}

export function rolePermissions(role: SchoolRole): RolePermissions {
  const staff = role === 'owner' || role === 'admin';
  return {
    manageStudents: staff,
    manageClassGroups: staff,
    viewFinance: staff,
    viewGuardians: staff,
    manageTeam: role === 'owner',
    writeAnnouncements: staff,
    editSchool: role === 'owner',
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
  /** Nulos: membro antigo, que aparece pelo e-mail até preencher. */
  full_name: string | null;
  nickname: string | null;
  created_at: string;
  is_me: boolean;
}

/** Nome e apelido de quem está na equipe (nulos: membro antigo, que ainda não preencheu). */
export interface MemberNames {
  full_name?: string | null;
  nickname?: string | null;
}

/** Como a pessoa aparece na equipe: o apelido, senão o nome, senão o e-mail. */
export function memberDisplayName(member: MemberNames & { email: string }): string {
  return member.nickname || member.full_name || member.email;
}

const ROLE_ORDER: Record<SchoolRole, number> = { owner: 0, admin: 1, coach: 2 };

/** Dono primeiro, depois administradores e treinadores; dentro do papel, pelo nome mostrado. */
export function sortTeamMembers<T extends Pick<TeamMember, 'role' | 'email'> & MemberNames>(
  members: T[],
): T[] {
  return [...members].sort(
    (a, b) =>
      ROLE_ORDER[a.role] - ROLE_ORDER[b.role] ||
      memberDisplayName(a).localeCompare(memberDisplayName(b), 'pt-BR', { sensitivity: 'base' }),
  );
}

// ---------------------------------------------------------------------------
// Nome e apelido (mesmas regras do banco: member_names em
// supabase/migrations/20261112120000_team_member_names.sql)
// ---------------------------------------------------------------------------

export const MEMBER_FULL_NAME_MAX = 120;
export const MEMBER_NICKNAME_MAX = 30;

/**
 * Espaços que viram um só. Lista explícita (igual à do `\s` do JavaScript) para o banco usar a
 * mesma, sem depender do locale do Postgres.
 */
const MEMBER_SPACES =
  /[\t\n\v\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+/g;

// Caracteres de controle que sobram depois de juntar os espaços.
// eslint-disable-next-line no-control-regex -- é exatamente o que a regra procura
const MEMBER_CONTROL = /[\u0000-\u001f\u007f-\u009f]/;

/** Junta espaços repetidos num só e tira os das pontas. */
export function cleanMemberText(value: string): string {
  return value.replace(MEMBER_SPACES, ' ').trim();
}

/** Tamanho em letras (code points), como o `char_length` do Postgres. */
function letterCount(value: string): number {
  return [...value].length;
}

export const MEMBER_NAME_MESSAGES = {
  missing: 'Digite o nome completo.',
  short: 'Digite nome e sobrenome.',
  tooLong: `O nome pode ter até ${MEMBER_FULL_NAME_MAX} letras.`,
  invalid: 'O nome tem um caractere que não pode ser usado.',
  nicknameTooLong: `O apelido pode ter até ${MEMBER_NICKNAME_MAX} letras.`,
  nicknameInvalid: 'O apelido tem um caractere que não pode ser usado.',
} as const;

export const memberFullNameSchema = z
  .string()
  .transform(cleanMemberText)
  .superRefine((name, ctx) => {
    const fail = (message: string) => ctx.addIssue({ code: 'custom', message });
    if (name === '') return fail(MEMBER_NAME_MESSAGES.missing);
    if (MEMBER_CONTROL.test(name)) return fail(MEMBER_NAME_MESSAGES.invalid);
    if (!name.includes(' ')) return fail(MEMBER_NAME_MESSAGES.short);
    if (letterCount(name) > MEMBER_FULL_NAME_MAX) return fail(MEMBER_NAME_MESSAGES.tooLong);
  });

/** Apelido opcional: vazio vira `null`. */
export const memberNicknameSchema = z
  .string()
  .transform(cleanMemberText)
  .superRefine((nickname, ctx) => {
    const fail = (message: string) => ctx.addIssue({ code: 'custom', message });
    if (MEMBER_CONTROL.test(nickname)) return fail(MEMBER_NAME_MESSAGES.nicknameInvalid);
    if (letterCount(nickname) > MEMBER_NICKNAME_MAX) {
      return fail(MEMBER_NAME_MESSAGES.nicknameTooLong);
    }
  })
  .transform((nickname) => (nickname === '' ? null : nickname));

export const memberNameSchema = z.object({
  fullName: memberFullNameSchema,
  nickname: memberNicknameSchema,
});

export type MemberNameInput = z.input<typeof memberNameSchema>;
export type MemberNameData = z.output<typeof memberNameSchema>;

/** Hints do banco que são de um campo do nome (a tela mostra o erro embaixo do campo). */
export const MEMBER_NAME_FIELD_HINTS: Record<string, keyof MemberNameInput> = {
  member_full_name_missing: 'fullName',
  member_full_name_short: 'fullName',
  member_full_name_too_long: 'fullName',
  member_name_invalid: 'fullName',
  member_nickname_invalid: 'nickname',
  member_nickname_too_long: 'nickname',
};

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
  member_full_name_missing: MEMBER_NAME_MESSAGES.missing,
  member_full_name_short: MEMBER_NAME_MESSAGES.short,
  member_full_name_too_long: MEMBER_NAME_MESSAGES.tooLong,
  member_name_invalid: MEMBER_NAME_MESSAGES.invalid,
  member_nickname_invalid: MEMBER_NAME_MESSAGES.nicknameInvalid,
  member_nickname_too_long: MEMBER_NAME_MESSAGES.nicknameTooLong,
  member_not_found: 'Não encontramos essa pessoa na equipe. Atualize a lista.',
  member_name_forbidden: 'Só o dono da escola muda o nome de outra pessoa.',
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
