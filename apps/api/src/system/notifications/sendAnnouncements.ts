import { withinSendingHours } from '@futfuture/shared';
import type { AnnouncementLinkFor } from '../../announcements/announcementLink';
import { deliverAnnouncement, errorCode } from '../../announcements/deliver';
import { StoreError, type AnnouncementStore } from '../../announcements/store';
import type { NotificationSender } from '../../notifications/sender';
import { summaryEntry, type JobLog, type JobSummary } from '../jobs/generateMonthlyInvoices';

export const SEND_ANNOUNCEMENTS = 'send-announcements';

/** Comunicados por escola numa rodada; o resto fica para a próxima. */
export const ANNOUNCEMENTS_PER_RUN = 20;

export interface SendAnnouncementsOptions {
  now?: Date;
  schoolIds?: readonly string[] | null;
  log: JobLog;
  linkFor?: AnnouncementLinkFor;
  perRun?: number;
}

/**
 * Manda os comunicados agendados que já podem sair (os criados fora do horário, para as 08:00,
 * e os que a API gravou e não chegou a mandar). Só das 08:00 às 21:00 no fuso de cada escola,
 * mesmo que o job rode atrasado. A trava de "uma vez por responsável" é a do banco
 * (claim_announcement), então duas rodadas ao mesmo tempo não mandam duas vezes.
 * Usa o store com o cliente da service role (createAdminClient, em run.ts).
 */
export async function sendAnnouncements(
  store: AnnouncementStore,
  sender: NotificationSender,
  options: SendAnnouncementsOptions,
): Promise<JobSummary> {
  const now = options.now ?? new Date();
  const perRun = options.perRun ?? ANNOUNCEMENTS_PER_RUN;
  const schools = await store.listSchools(options.schoolIds ?? null);
  const summary: JobSummary = { schools: schools.length, schoolsFailed: 0, changed: 0, refused: 0 };

  for (const school of schools) {
    try {
      if (!withinSendingHours(school.timezone, now)) {
        options.log({ job: SEND_ANNOUNCEMENTS, school_id: school.id, code: 'outside_hours' });
        continue;
      }
      const due = await store.listDue(school.id, now, perRun);
      let announcements = 0;
      for (const announcementId of due) {
        try {
          const result = await deliverAnnouncement(store, sender, {
            announcementId,
            job: SEND_ANNOUNCEMENTS,
            log: options.log,
            ...(options.linkFor ? { linkFor: options.linkFor } : {}),
          });
          summary.changed += result.sent;
          summary.refused += result.failed;
          announcements += 1;
        } catch (error) {
          // Relógio da API adiantado em relação ao banco: fica para a próxima rodada.
          if (error instanceof StoreError && error.code === 'announcement_not_due') continue;
          throw error;
        }
      }
      options.log({ job: SEND_ANNOUNCEMENTS, school_id: school.id, announcements });
    } catch (error) {
      summary.schoolsFailed += 1;
      options.log({ job: SEND_ANNOUNCEMENTS, school_id: school.id, error: errorCode(error) });
    }
  }

  options.log({ job: SEND_ANNOUNCEMENTS, ...summaryEntry(summary, 'sent') });
  return summary;
}
