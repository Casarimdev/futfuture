import {
  announcementAudience,
  renderAnnouncementNotice,
  type AnnouncementStatus,
} from '@futfuture/shared';
import { NotificationSendError, type NotificationSender } from '../notifications/sender';
import {
  announcementLinkFor as defaultLinkFor,
  type AnnouncementLinkFor,
} from './announcementLink';
import { StoreError, type AnnouncementStore, type ClaimedDelivery } from './store';

/** Uma linha de log: só ids, canal, códigos e contagens. */
export type AnnouncementLog = (entry: Record<string, string | number>) => void;

export interface DeliverResult {
  status: AnnouncementStatus;
  /** Canais enviados e que falharam. */
  sent: number;
  failed: number;
}

export function errorCode(error: unknown): string {
  if (error instanceof StoreError || error instanceof NotificationSendError) return error.code;
  return 'unknown';
}

/**
 * Manda um comunicado: reserva no banco (claim_announcement, que trava "uma vez por
 * responsável e canal"), monta o aviso de cada responsável com as turmas dos filhos dele,
 * manda pelo `NotificationSender` e grava `sent` ou `failed`. Envio que falha não se repete
 * (aparece no resumo dos envios). Comunicado já enviado ou cancelado: nada sai.
 * Agendado para depois: `StoreError('announcement_not_due')`.
 * O log nunca leva nome, telefone, e-mail, link nem texto.
 */
export async function deliverAnnouncement(
  store: AnnouncementStore,
  sender: NotificationSender,
  options: {
    announcementId: string;
    log: AnnouncementLog;
    job: string;
    linkFor?: AnnouncementLinkFor;
  },
): Promise<DeliverResult> {
  const { announcementId, log, job } = options;
  const linkFor = options.linkFor ?? defaultLinkFor;
  const announcement = await store.load(announcementId);
  if (!announcement) throw new StoreError('announcement_not_found');
  const [school] = await store.listSchools([announcement.schoolId]);
  if (!school) throw new StoreError('school_not_found');

  const { status, claimed } = await store.claim(announcementId);
  if (claimed.length === 0) {
    log({ job, school_id: school.id, announcement_id: announcementId, status, sent: 0, failed: 0 });
    return { status, sent: 0, failed: 0 };
  }

  const [recipients, names] = await Promise.all([
    store.recipients(
      school.id,
      claimed.map((c) => c.guardianId),
    ),
    store.classGroupNames(school.id, announcement.classGroupIds),
  ]);
  const byId = new Map(recipients.map((r) => [r.id, r]));
  const wholeSchool = announcement.classGroupIds.length === 0;

  const send = async (delivery: ClaimedDelivery) => {
    const guardian = byId.get(delivery.guardianId);
    if (!guardian) throw new NotificationSendError('recipient_missing');
    const classNames = delivery.classGroupIds.map((id) => names.get(id));
    if (!wholeSchool && (classNames.length === 0 || classNames.some((n) => n === undefined))) {
      throw new NotificationSendError('class_group_missing');
    }
    const link = await linkFor({
      schoolId: school.id,
      guardianId: guardian.id,
      announcementId,
    });
    const message = renderAnnouncementNotice(
      {
        guardianName: guardian.name,
        schoolName: school.name,
        title: announcement.title,
        audience: announcementAudience(classNames as string[], wholeSchool),
        body: announcement.body,
      },
      link,
    );
    const to = delivery.channel === 'whatsapp' ? guardian.phone : guardian.email;
    if (!to) throw new NotificationSendError('no_destination');
    await sender.send({
      channel: delivery.channel,
      to,
      ...(delivery.channel === 'email' ? { subject: message.subject } : {}),
      text: delivery.channel === 'email' ? message.emailText : message.text,
      notificationId: delivery.id,
    });
  };

  let sent = 0;
  let failed = 0;
  for (const delivery of claimed) {
    let result: 'sent' | 'failed' = 'failed';
    try {
      await send(delivery);
      result = 'sent';
    } catch (error) {
      log({
        job,
        school_id: school.id,
        announcement_id: announcementId,
        notification_id: delivery.id,
        channel: delivery.channel,
        code: errorCode(error),
      });
    }
    try {
      await store.finish(delivery.id, result);
    } catch (error) {
      log({ job, school_id: school.id, notification_id: delivery.id, code: errorCode(error) });
    }
    if (result === 'sent') sent += 1;
    else failed += 1;
  }

  log({ job, school_id: school.id, announcement_id: announcementId, status, sent, failed });
  return { status, sent, failed };
}
