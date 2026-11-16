import { z } from 'zod';
import { firstName } from './attendanceStreak';
import { NETWORK_ERROR_MESSAGE, UNKNOWN_ERROR_MESSAGE } from './authErrors';
import { joinPtBr } from './classGroup';
import { fillTemplate, oneLine } from './notifications';

// Comunicados (tarefa 16). Regras puras: limites e limpeza do texto (o banco confere o mesmo
// nos checks de `announcements`), o aviso que vai aos responsáveis e o texto de copiar.
// A trava "chega uma vez por responsável" fica no banco (claim_announcement).

export const ANNOUNCEMENT_TITLE_MAX = 80;
export const ANNOUNCEMENT_BODY_MAX = 1500;
export const ANNOUNCEMENT_CLASS_GROUPS_MAX = 50;

export type AnnouncementStatus = 'scheduled' | 'sent' | 'cancelled';

export const ANNOUNCEMENT_STATUS_LABELS: Record<AnnouncementStatus, string> = {
  scheduled: 'Agendado',
  sent: 'Enviado',
  cancelled: 'Cancelado',
};

/**
 * Tamanho como o Postgres conta (`char_length`, por letra): um emoji vale 1, não 2 como no
 * `length` do JavaScript.
 */
export function textLength(text: string): number {
  return Array.from(text).length;
}

/** Caracteres de controle que o banco recusa (a quebra de linha fica no texto). */
// eslint-disable-next-line no-control-regex -- é exatamente o que se quer achar
const CONTROL = /[\u0000-\u0009\u000b-\u001f\u007f]/;

/** Título numa linha só: quebras e espaços repetidos viram um espaço, sem espaço nas pontas. */
export function cleanAnnouncementTitle(raw: string): string {
  return oneLine(raw);
}

/**
 * Texto com quebras de linha: `\r\n` e `\r` viram `\n`, tab vira espaço, sem espaço nas pontas
 * (do texto inteiro; as linhas do meio ficam como estão).
 */
export function cleanAnnouncementBody(raw: string): string {
  return raw.replace(/\r\n?/g, '\n').replace(/\t/g, ' ').trim();
}

const INVALID_CHARACTER = 'Tem um caractere que não dá para enviar. Apague e digite de novo.';

const titleSchema = z
  .string()
  .transform(cleanAnnouncementTitle)
  .pipe(
    z
      .string()
      .min(1, 'Escreva um título.')
      .refine((t) => textLength(t) <= ANNOUNCEMENT_TITLE_MAX, {
        message: `O título pode ter até ${ANNOUNCEMENT_TITLE_MAX} letras.`,
      })
      .refine((t) => !CONTROL.test(t), { message: INVALID_CHARACTER }),
  );

const bodySchema = z
  .string()
  .transform(cleanAnnouncementBody)
  .pipe(
    z
      .string()
      .min(1, 'Escreva o texto do comunicado.')
      .refine((t) => textLength(t) <= ANNOUNCEMENT_BODY_MAX, {
        message: `O texto pode ter até ${ANNOUNCEMENT_BODY_MAX} letras.`,
      })
      .refine((t) => !CONTROL.test(t), { message: INVALID_CHARACTER }),
  );

/** Pedido da API (`POST /announcements`). Lista de turmas vazia = escola toda. */
export const announcementRequestSchema = z.object({
  schoolId: z.uuid(),
  /** Gerado ao abrir o formulário: o toque duplo não cria dois comunicados. */
  requestId: z.uuid(),
  title: titleSchema,
  body: bodySchema,
  classGroupIds: z
    .array(z.uuid())
    .max(ANNOUNCEMENT_CLASS_GROUPS_MAX)
    .transform((ids) => [...new Set(ids)]),
});

export type AnnouncementRequest = z.input<typeof announcementRequestSchema>;

/** Formulário da tela: escola toda ou turmas escolhidas (pelo menos uma). */
export const announcementFormSchema = z
  .object({
    title: titleSchema,
    body: bodySchema,
    audience: z.enum(['school', 'classes']),
    classGroupIds: z.array(z.uuid()).max(ANNOUNCEMENT_CLASS_GROUPS_MAX),
  })
  .superRefine((form, ctx) => {
    if (form.audience === 'classes' && form.classGroupIds.length === 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['classGroupIds'],
        message: 'Escolha pelo menos uma turma.',
      });
    }
  });

export type AnnouncementFormInput = z.input<typeof announcementFormSchema>;

/**
 * Resposta do `POST /announcements`. No horário, a API reserva o envio, responde e manda em
 * segundo plano: `recipients` é quantos responsáveis entraram na reserva (0 no agendado e no
 * toque duplo).
 */
export interface CreateAnnouncementResponse {
  id: string;
  status: AnnouncementStatus;
  /** ISO: quando o aviso sai (ou podia sair). */
  sendAt: string;
  duplicate: boolean;
  recipients: number;
}

// ---------------------------------------------------------------------------
// Aviso aos responsáveis (aprovado pelo Lucas na tarefa 16)
// ---------------------------------------------------------------------------

/**
 * Modelo fixo no estilo do WhatsApp: texto fixo, variáveis entre chaves, sem emoji, sem link
 * encurtado, sem quebra de linha, link no fim. O texto inteiro fica na página do responsável
 * (tarefa 17); até lá sai a versão sem link. `{titulo}` já vem com a pontuação final.
 */
export const ANNOUNCEMENT_TEMPLATE = {
  withLink:
    'Oi, {responsavel}! Aqui é da {escola}. Tem comunicado novo para {turma}: {titulo} Para ler completo, acesse: {link}',
  withoutLink:
    'Oi, {responsavel}! Aqui é da {escola}. Tem comunicado novo para {turma}: {titulo} Qualquer dúvida, é só falar.',
  /** No assunto, `{titulo}` vai como foi escrito, sem ponto final. */
  subject: 'Comunicado da {escola}: {titulo}',
} as const;

/**
 * Para quem é, no aviso de um responsável: as turmas escolhidas em que os filhos dele estão,
 * em ordem de nome. "a turma Sub-11", "as turmas Sub-11 e Sub-13", "4 turmas", "toda a escola".
 */
export function announcementAudience(
  classGroupNames: readonly string[],
  wholeSchool: boolean,
): string {
  if (wholeSchool) return 'toda a escola';
  const names = classGroupNames.map(oneLine).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  if (names.length === 0) throw new Error('Comunicado de turma sem turma do responsável.');
  if (names.length === 1) return `a turma ${names[0]}`;
  if (names.length <= 3) return `as turmas ${joinPtBr(names)}`;
  return `${names.length} turmas`;
}

/** O título com a pontuação final: termina em ".", "!", "?" ou "…" (vírgula e afins saem). */
function titleSentence(title: string): string {
  const clean = oneLine(title).replace(/[\s,;:]+$/, '');
  return /[.!?…]$/.test(clean) ? clean : `${clean}.`;
}

export interface AnnouncementNoticeData {
  guardianName: string;
  schoolName: string;
  title: string;
  /** `announcementAudience`. */
  audience: string;
  /** Texto completo, só para o e-mail. */
  body: string;
}

/**
 * O aviso de um responsável. `text` é o do WhatsApp; o e-mail leva o mesmo aviso, uma linha em
 * branco e o texto completo (`emailText`), porque o e-mail não tem a regra de modelo da Meta.
 */
export function renderAnnouncementNotice(
  data: AnnouncementNoticeData,
  link: string | null,
): { text: string; subject: string; emailText: string } {
  const values = {
    responsavel: oneLine(firstName(data.guardianName)),
    escola: oneLine(data.schoolName),
    turma: oneLine(data.audience),
    titulo: titleSentence(data.title),
    ...(link ? { link: link.trim() } : {}),
  };
  const text = fillTemplate(
    link ? ANNOUNCEMENT_TEMPLATE.withLink : ANNOUNCEMENT_TEMPLATE.withoutLink,
    values,
  );
  return {
    text,
    subject: fillTemplate(ANNOUNCEMENT_TEMPLATE.subject, {
      ...values,
      titulo: oneLine(data.title),
    }),
    emailText: `${text}\n\n${cleanAnnouncementBody(data.body)}`,
  };
}

/** Texto para colar no grupo da turma: título em negrito no WhatsApp e o texto completo. */
export function announcementCopyText(title: string, body: string): string {
  return `*${oneLine(title)}*\n\n${cleanAnnouncementBody(body)}`;
}

// ---------------------------------------------------------------------------
// Erros
// ---------------------------------------------------------------------------

const ERROR_MESSAGES: Record<string, string> = {
  announcement_invalid: 'Confira o título e o texto do comunicado e tente de novo.',
  announcement_no_recipients: 'Essas turmas ainda não têm alunos com responsável.',
  class_group_archived: 'Uma das turmas foi arquivada. Escolha outra.',
  class_group_not_found:
    'Uma das turmas não foi encontrada. Recarregue a página e escolha de novo.',
  announcement_not_found: 'Esse comunicado não foi encontrado.',
  announcement_not_scheduled: 'Esse comunicado já foi enviado e não pode mais ser cancelado.',
  forbidden: 'Só o dono ou um administrador pode enviar comunicados.',
  network: NETWORK_ERROR_MESSAGE,
};

/** Mensagem para a tela, pelo código que a API devolve (hint do banco, `forbidden`, `network`). */
export function announcementErrorMessage(code: string | null | undefined): string {
  return (code && ERROR_MESSAGES[code]) || UNKNOWN_ERROR_MESSAGE;
}
