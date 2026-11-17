import { z } from 'zod';
import { formatDayMonth, monthName } from './attendance';
import { firstName } from './attendanceStreak';
import { joinPtBr } from './classGroup';
import { oneLine } from './notifications';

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
export type GuardianOpenInvoice = GuardianInvoices['open'][number];
export type GuardianPaidInvoice = GuardianInvoices['paid'][number];

/** O que a página recebe: só o necessário (primeiros nomes, sem telefone, CPF ou nascimento). */
export const guardianPageSchema = z.object({
  school: z.object({
    name: z.string(),
    brandColor: hexColor.nullable(),
    timezone: z.string(),
  }),
  guardian: z.object({ firstName: z.string() }),
  children: z.array(z.object({ id: z.uuid(), firstName: z.string() })),
  expiresAt: z.string(),
  invoices: guardianInvoicesSchema,
});

export type GuardianPage = z.infer<typeof guardianPageSchema>;

/** Códigos de erro da rota da página (o corpo é sempre `{ error: <código> }`). */
export type GuardianPageError = 'link_invalid' | 'too_many_attempts';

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
  return (
    `Oi, ${oneLine(firstName(params.guardianName))}! Aqui é da ${oneLine(params.schoolName)}. ` +
    `Pela página abaixo você acompanha as mensalidades, a presença e os comunicados de ` +
    `${children}: ${params.link.trim()} ` +
    `(vale até ${guardianLinkExpiryLabel(params.expiresAt, params.timeZone)}).`
  );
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
