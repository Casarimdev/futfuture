import {
  PAID_NOTICE_MAX_DAYS,
  notificationsDue,
  renderNotification,
  schoolToday,
  withinSendingHours,
  type NotificationKind,
} from '@futfuture/shared';
import { NotificationSendError, type NotificationSender } from '../../notifications/sender';
import {
  paymentLinkFor as defaultPaymentLinkFor,
  type PaymentLinkFor,
} from '../../notifications/paymentLink';
import { summaryEntry, type JobLog, type JobSummary } from '../jobs/generateMonthlyInvoices';
import { StoreError } from '../storeError';
import type { ClaimItem, NotificationCandidate, NotificationStore } from './store';

export const SEND_REMINDERS = 'send-reminders';

/** Envios por escola numa rodada (o limite da claim_notifications); o resto fica para a próxima. */
export const NOTIFICATIONS_PER_RUN = 500;

const DAY_MS = 86_400_000;

export interface SendRemindersOptions {
  now?: Date;
  schoolIds?: readonly string[] | null;
  log: JobLog;
  /** Só estas cobranças (o aviso de pago do webhook). */
  invoiceIds?: readonly string[];
  /** Só estes tipos (o webhook manda só o `paid`). */
  kinds?: readonly NotificationKind[];
  paymentLink?: PaymentLinkFor;
  perRun?: number;
  /** Nome do registro no log (o webhook usa outro). */
  job?: string;
}

function errorCode(error: unknown): string {
  if (error instanceof StoreError || error instanceof NotificationSendError) return error.code;
  return 'unknown';
}

/**
 * Manda as mensagens de cobrança que valem hoje, no fuso de cada escola (regras em
 * packages/shared/src/notifications.ts): cobrança criada, 3 dias antes, no dia, 1, 7 e 15 dias
 * depois e pagamento confirmado. Antes de mandar, reserva cada envio no banco
 * (claim_notifications): o que já saiu, ou que outra rodada reservou ao mesmo tempo, não volta,
 * e cobrança paga ou cancelada no meio do caminho não recebe lembrete. Envio que falha fica
 * `failed` e não é repetido (aparece no painel "quem não recebeu").
 * Log só com ids, tipos, canais, códigos e contagens: nunca nome, telefone, e-mail, link ou texto.
 */
export async function sendReminders(
  store: NotificationStore,
  sender: NotificationSender,
  options: SendRemindersOptions,
): Promise<JobSummary> {
  const now = options.now ?? new Date();
  const job = options.job ?? SEND_REMINDERS;
  const perRun = options.perRun ?? NOTIFICATIONS_PER_RUN;
  const paymentLink = options.paymentLink ?? defaultPaymentLinkFor;
  // Um dia a mais de folga: a janela exata (no fuso da escola) é do paidNoticeDue.
  const paidSince = new Date(now.getTime() - (PAID_NOTICE_MAX_DAYS + 1) * DAY_MS);
  const schools = await store.listSchools(options.schoolIds ?? null);
  const summary: JobSummary = { schools: schools.length, schoolsFailed: 0, changed: 0, refused: 0 };

  for (const school of schools) {
    try {
      const today = schoolToday(school.timezone, now);
      const candidates = await store.loadCandidates(school.id, {
        today,
        paidSince,
        ...(options.invoiceIds ? { invoiceIds: options.invoiceIds } : {}),
      });
      const byId = new Map(candidates.map((c) => [c.id, c]));

      const items: ClaimItem[] = [];
      for (const candidate of candidates) {
        const due = notificationsDue(
          candidate,
          { email: candidate.guardianEmail },
          school.timezone,
          today,
          candidate.logged,
        );
        for (const { kind, channel } of due) {
          if (!options.kinds || options.kinds.includes(kind)) {
            items.push({ invoiceId: candidate.id, kind, channel });
          }
        }
      }
      items.sort(
        (a, b) =>
          a.invoiceId.localeCompare(b.invoiceId) ||
          a.kind.localeCompare(b.kind) ||
          a.channel.localeCompare(b.channel),
      );
      const batch = items.slice(0, perRun);
      const { claimed, skipped } = await store.claim(school.id, batch);

      let sent = 0;
      let failed = 0;
      for (const notification of claimed) {
        const candidate = byId.get(notification.invoiceId);
        let status: 'sent' | 'failed' = 'failed';
        try {
          if (!candidate) throw new NotificationSendError('candidate_missing');
          await deliver(sender, paymentLink, school, candidate, notification);
          status = 'sent';
        } catch (error) {
          options.log({
            job,
            school_id: school.id,
            invoice_id: notification.invoiceId,
            notification_id: notification.id,
            kind: notification.kind,
            channel: notification.channel,
            code: errorCode(error),
          });
        }
        try {
          await store.finish(school.id, notification.id, status);
        } catch (error) {
          options.log({
            job,
            school_id: school.id,
            notification_id: notification.id,
            code: errorCode(error),
          });
        }
        if (status === 'sent') sent += 1;
        else failed += 1;
      }

      options.log({
        job,
        school_id: school.id,
        today,
        sent,
        failed,
        skipped: skipped.length,
        // WhatsApp sem consentimento do responsável (tarefa 17): gravado como 'skipped'.
        no_whatsapp_consent: skipped.filter((item) => item.reason === 'no_whatsapp_consent').length,
        more: items.length > perRun ? 1 : 0,
      });
      summary.changed += sent;
      summary.refused += failed;
    } catch (error) {
      summary.schoolsFailed += 1;
      options.log({ job, school_id: school.id, error: errorCode(error) });
    }
  }

  options.log({ job, ...summaryEntry(summary, 'sent') });
  return summary;
}

async function deliver(
  sender: NotificationSender,
  paymentLink: PaymentLinkFor,
  school: { id: string; name: string },
  candidate: NotificationCandidate,
  notification: ClaimItem & { id: string; guardianId: string },
): Promise<void> {
  const link =
    notification.kind === 'paid'
      ? null
      : await paymentLink({
          schoolId: school.id,
          guardianId: notification.guardianId,
          invoiceId: candidate.id,
        });
  const message = renderNotification(
    notification.kind,
    {
      guardianName: candidate.guardianName,
      schoolName: school.name,
      studentName: candidate.studentName,
      dueDate: candidate.dueDate,
      amountCents:
        notification.kind === 'paid'
          ? (candidate.paidAmountCents ?? candidate.amountCents)
          : candidate.amountCents,
    },
    link,
  );
  const to =
    notification.channel === 'whatsapp' ? candidate.guardianPhone : candidate.guardianEmail;
  if (!to) throw new NotificationSendError('no_destination');
  await sender.send({
    channel: notification.channel,
    to,
    ...(notification.channel === 'email' ? { subject: message.subject } : {}),
    text: message.text,
    notificationId: notification.id,
  });
}

export const NOTIFY_PAID = 'notify-paid';

/**
 * Aviso de pagamento confirmado logo depois do webhook, só para aquela cobrança. Só entre 08:00
 * e 21:00 no fuso da escola (`withinSendingHours`); fora disso não reserva nada e o próximo
 * send-reminders manda (dentro da janela de 2 dias). Devolve o que fez, para o log.
 */
export async function notifyPaid(
  store: NotificationStore,
  sender: NotificationSender,
  input: {
    schoolId: string;
    invoiceId: string;
    now?: Date;
    log: JobLog;
    paymentLink?: PaymentLinkFor;
  },
): Promise<'sent' | 'failed' | 'outside_hours' | 'nothing'> {
  const now = input.now ?? new Date();
  const [school] = await store.listSchools([input.schoolId]);
  if (!school) return 'nothing';
  if (!withinSendingHours(school.timezone, now)) {
    input.log({
      job: NOTIFY_PAID,
      school_id: school.id,
      invoice_id: input.invoiceId,
      code: 'outside_hours',
    });
    return 'outside_hours';
  }
  const summary = await sendReminders(store, sender, {
    now,
    schoolIds: [school.id],
    invoiceIds: [input.invoiceId],
    kinds: ['paid'],
    log: input.log,
    job: NOTIFY_PAID,
    ...(input.paymentLink ? { paymentLink: input.paymentLink } : {}),
  });
  if (summary.schoolsFailed > 0 || summary.refused > 0) return 'failed';
  return summary.changed > 0 ? 'sent' : 'nothing';
}
