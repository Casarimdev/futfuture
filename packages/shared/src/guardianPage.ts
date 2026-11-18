import { z } from 'zod';
import { formatDayMonth, formatSessionDate, monthName } from './attendance';
import { firstName } from './attendanceStreak';
import { joinPtBr } from './classGroup';
import { oneLine } from './notifications';
import { announcementAudience } from './announcements';
import { guardianConsentSchema } from './guardianTerms';

// Página do responsável (tarefa 17). O link pessoal é `{GUARDIAN_PAGE_URL}#<token>`: o token vai
// no fragmento, que o navegador nunca manda ao servidor do site nem no Referer. A página manda o
// token à API no corpo do POST /guardian-page, nunca na URL.

/** Validade de cada link, contada no banco (issue_guardian_link). */
export const GUARDIAN_LINK_DAYS = 30;

/** Caminho da página no site. */
export const GUARDIAN_PAGE_PATH = '/responsavel';

/** Token: 32 bytes em base64url sem "=" (43 caracteres), como o banco gera. */
export const guardianLinkTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

export function isGuardianLinkToken(value: unknown): value is string {
  return guardianLinkTokenSchema.safeParse(value).success;
}

/** Endereço do link: a base (ex.: http://localhost:8081/responsavel) e o token no fragmento. */
export function guardianPageUrl(base: string, token: string): string {
  return `${base.replace(/#.*$/, '')}#${token}`;
}

/** "#abc…" (o `location.hash`) → o token, ou null se não tiver o formato. */
export function tokenFromHash(hash: string): string | null {
  const value = hash.replace(/^#/, '').trim();
  return isGuardianLinkToken(value) ? value : null;
}

/** Corpo do POST /guardian-page. Limite folgado: o que passar do formato vira "link inválido". */
export const guardianPageRequestSchema = z.object({ token: z.string().max(128) }).strict();

const hexColor = z.string().regex(/^#[0-9A-Fa-f]{6}$/);
const calendarDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** Cobranças da página (guardian_page_invoices): só o que o responsável precisa para pagar. */
export const guardianInvoicesSchema = z.object({
  /** Hoje no fuso da escola. */
  today: calendarDate,
  open: z.array(
    z.object({
      id: z.uuid(),
      studentFirstName: z.string(),
      referenceMonth: calendarDate,
      dueDate: calendarDate,
      amountCents: z.number().int(),
      status: z.enum(['pending', 'overdue']),
      pixCopyPaste: z.string().nullable(),
      pixExpiresAt: z.string().nullable(),
    }),
  ),
  paid: z.array(
    z.object({
      id: z.uuid(),
      studentFirstName: z.string(),
      referenceMonth: calendarDate,
      amountCents: z.number().int(),
      paidAt: z.string(),
    }),
  ),
});

export type GuardianInvoices = z.infer<typeof guardianInvoicesSchema>;

/** Presença do mês (guardian_page_attendance): só as chamadas feitas, por filho ativo. */
export const guardianAttendanceSchema = z.object({
  /** Dia 1 do mês, no fuso da escola. */
  month: calendarDate,
  today: calendarDate,
  children: z.array(
    z.object({
      id: z.uuid(),
      firstName: z.string(),
      entries: z.array(
        z.object({
          date: calendarDate,
          classGroupName: z.string(),
          status: z.enum(['present', 'absent', 'excused']),
        }),
      ),
    }),
  ),
});

export type GuardianAttendance = z.infer<typeof guardianAttendanceSchema>;
export type GuardianAttendanceChild = GuardianAttendance['children'][number];

/** Comunicados que chegaram ao responsável (guardian_page_announcements), os mais novos antes. */
export const guardianAnnouncementsSchema = z.object({
  items: z.array(
    z.object({
      id: z.uuid(),
      title: z.string(),
      body: z.string(),
      sentAt: z.string(),
      /** Vazio = escola toda. */
      classGroupNames: z.array(z.string()),
    }),
  ),
});

export type GuardianAnnouncements = z.infer<typeof guardianAnnouncementsSchema>;
export type GuardianAnnouncement = GuardianAnnouncements['items'][number];
export type GuardianOpenInvoice = GuardianInvoices['open'][number];
export type GuardianPaidInvoice = GuardianInvoices['paid'][number];

/** O que a página recebe: só o necessário (primeiros nomes, sem telefone, CPF ou nascimento). */
export const guardianPageSchema = z.object({
  school: z.object({
    name: z.string(),
    brandColor: hexColor.nullable(),
    timezone: z.string(),
    /** Endereço assinado (10 minutos) do escudo no Storage do FUTFuture; sem escudo, `null`. */
    logoUrl: z.url().nullable(),
  }),
  guardian: z.object({ firstName: z.string() }),
  children: z.array(z.object({ id: z.uuid(), firstName: z.string() })),
  expiresAt: z.string(),
  consent: guardianConsentSchema,
  // Antes do aceite dos termos: as três seções vêm `null` (o banco não devolve nada).
  invoices: guardianInvoicesSchema.nullable(),
  attendance: guardianAttendanceSchema.nullable(),
  announcements: guardianAnnouncementsSchema.nullable(),
});

export type GuardianPage = z.infer<typeof guardianPageSchema>;

/** A página depois do aceite: as três seções sempre presentes. */
export type GuardianPageAccepted = GuardianPage & {
  invoices: GuardianInvoices;
  attendance: GuardianAttendance;
  announcements: GuardianAnnouncements;
};

/** A página já pode mostrar tudo (termos aceitos e as seções lidas). */
export function isPageAccepted(page: GuardianPage): page is GuardianPageAccepted {
  return (
    page.consent.termsAccepted &&
    page.invoices !== null &&
    page.attendance !== null &&
    page.announcements !== null
  );
}

/** Códigos de erro da rota da página (o corpo é sempre `{ error: <código> }`). */
export type GuardianPageError = 'link_invalid' | 'too_many_attempts' | 'terms_version_outdated';

/** "2026-12-17T13:00:00Z" → "17/12", no fuso da escola. */
export function guardianLinkExpiryLabel(expiresAt: string, timeZone: string): string {
  return new Intl.DateTimeFormat('pt-BR', { timeZone, day: '2-digit', month: '2-digit' }).format(
    new Date(expiresAt),
  );
}

/** "Mensalidade de novembro" (com o ano quando não é o de hoje). */
export function guardianInvoiceMonth(referenceMonth: string, today: string): string {
  const month = monthName(referenceMonth);
  return referenceMonth.slice(0, 4) === today.slice(0, 4)
    ? `Mensalidade de ${month}`
    : `Mensalidade de ${month} de ${referenceMonth.slice(0, 4)}`;
}

/** "Vence hoje", "Vence em 10 de dezembro", "Venceu em 10 de novembro". */
export function guardianDueLabel(dueDate: string, today: string): string {
  if (dueDate === today) return 'Vence hoje';
  const day = formatDayMonth(dueDate, today);
  return dueDate < today ? `Venceu em ${day}` : `Vence em ${day}`;
}

/** O Pix da cobrança serve para pagar: existe e não venceu. */
export function pixPayable(
  invoice: Pick<GuardianOpenInvoice, 'pixCopyPaste' | 'pixExpiresAt'>,
  now: Date,
): invoice is GuardianOpenInvoice & { pixCopyPaste: string } {
  if (!invoice.pixCopyPaste) return false;
  if (invoice.pixExpiresAt === null) return true;
  return Date.parse(invoice.pixExpiresAt) > now.getTime();
}

/** "Pago em 05/11", no fuso da escola. */
export function guardianPaidLabel(paidAt: string, timeZone: string): string {
  return `Pago em ${guardianLinkExpiryLabel(paidAt, timeZone)}`;
}

/**
 * Texto aprovado pelo Lucas (tarefa 17) que o dono manda pelo WhatsApp com o link da página.
 * Primeiros nomes, numa linha só.
 */
export function guardianLinkMessage(params: {
  guardianName: string;
  schoolName: string;
  childrenNames: readonly string[];
  link: string;
  expiresAt: string;
  timeZone: string;
}): string {
  const children = joinPtBr(params.childrenNames.map((name) => oneLine(firstName(name))));
  // Sem os nomes (ex.: envios do comunicado, que não leem os alunos): "da escola".
  const whose = children ? `de ${children}` : 'da escola';
  return (
    `Oi, ${oneLine(firstName(params.guardianName))}! Aqui é da ${oneLine(params.schoolName)}. ` +
    `Pela página abaixo você acompanha as mensalidades, a presença e os comunicados ${whose}: ` +
    `${params.link.trim()} ` +
    `(vale até ${guardianLinkExpiryLabel(params.expiresAt, params.timeZone)}).`
  );
}

/** "Presença em novembro". */
export function guardianAttendanceTitle(month: string): string {
  return `Presença em ${monthName(month)}`;
}

/**
 * Resumo da presença do mês: "8 presenças em 10 treinos", com ", 1 falta justificada" quando
 * houver. Justificada não conta como presença nem some do total.
 */
export function guardianAttendanceSummary(entries: readonly { status: string }[]): string {
  const total = entries.length;
  const present = entries.filter((entry) => entry.status === 'present').length;
  const excused = entries.filter((entry) => entry.status === 'excused').length;
  const base = `${present} ${present === 1 ? 'presença' : 'presenças'} em ${total} ${
    total === 1 ? 'treino' : 'treinos'
  }`;
  if (excused === 0) return base;
  return `${base}, ${excused} ${excused === 1 ? 'falta justificada' : 'faltas justificadas'}`;
}

/** Filho sem chamada no mês: "Nenhuma chamada em novembro ainda." */
export function guardianNoAttendance(month: string): string {
  return `Nenhuma chamada em ${monthName(month)} ainda.`;
}

/** "Seg, 3 nov · Sub-11". */
export function guardianAttendanceLine(entry: { date: string; classGroupName: string }): string {
  return `${formatSessionDate(entry.date)} · ${oneLine(entry.classGroupName)}`;
}

/** "Para a turma Sub-11 · 12 de novembro" (data de envio no fuso da escola). */
export function guardianAnnouncementMeta(
  announcement: Pick<GuardianAnnouncement, 'classGroupNames' | 'sentAt'>,
  timeZone: string,
  today: string,
): string {
  const wholeSchool = announcement.classGroupNames.length === 0;
  const audience = announcementAudience(announcement.classGroupNames, wholeSchool);
  const sentOn = new Intl.DateTimeFormat('en-CA', { timeZone }).format(
    new Date(announcement.sentAt),
  );
  return `Para ${audience} · ${formatDayMonth(sentOn, today)}`;
}

/** "1 responsável ainda não autorizou o WhatsApp", "3 responsáveis ainda não autorizaram…". */
export function withoutConsentLabel(count: number): string {
  return count === 1
    ? '1 responsável ainda não autorizou o WhatsApp.'
    : `${count} responsáveis ainda não autorizaram o WhatsApp.`;
}

/** "Mandar o link da página" (1) ou "Mandar o link da página para os 3". */
export function guidedLinkStartLabel(count: number): string {
  return count === 1 ? 'Mandar o link da página' : `Mandar o link da página para os ${count}`;
}

/** Frases da página do responsável. Nenhuma diz se o link existiu. */
export const GUARDIAN_PAGE_MESSAGES = {
  invalid:
    'Este link não está mais valendo. Abra a mensagem mais recente da escola ou peça um link novo para ela.',
  tooManyAttempts: 'Muitas tentativas. Espere 15 minutos e abra o link de novo.',
  network: 'Sem conexão com a internet. Confira a conexão e tente de novo.',
  unknown: 'Não conseguimos abrir a página agora. Tente de novo em alguns minutos.',
  pixCopied: 'Código Pix copiado. No app do seu banco, escolha Pix copia e cola e cole o código.',
  pixCopyFailed: 'Não deu para copiar. Toque e segure o código abaixo para copiar.',
  pixNotReady:
    'O Pix desta mensalidade ainda não está pronto. Tente de novo mais tarde ou fale com a escola.',
  noOpenInvoices: 'Nenhuma mensalidade em aberto.',
  noPayments: 'Nenhum pagamento por aqui ainda.',
  noAnnouncements: 'Nenhum comunicado por aqui ainda.',
} as const;

/** Erros das ações do dono ("Enviar link da página", "Desativar links da página"). */
export function guardianLinkErrorMessage(code: string | null): string {
  switch (code) {
    case 'network':
      return 'Sem conexão com a internet. Confira a conexão e tente de novo.';
    case 'forbidden':
      return 'Só o dono e o administrador podem mexer no link da página do responsável.';
    case 'guardian_not_found':
      return 'Não encontramos esse responsável. Atualize a tela e tente de novo.';
    default:
      return 'Não conseguimos fazer isso agora. Tente de novo em alguns minutos.';
  }
}
