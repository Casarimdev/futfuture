import {
  ANNOUNCEMENT_STATUS_LABELS,
  addDays,
  joinPtBr,
  schoolTime,
  schoolToday,
  type AnnouncementStatus,
} from '@futfuture/shared';
import { CircleCheck, CircleX, Clock, type LucideIcon } from 'lucide-react-native';
import type { TagTone } from '../components';
import type { Announcement, Deliveries } from './api';

// Textos das telas de comunicados (tarefa 16), puros para os testes. Datas e horas sempre no
// fuso da escola.

/** Para quem: "Escola toda" ou os nomes das turmas em ordem ("Sub-11 e Sub-13"). */
export function audienceLabel(
  classGroupIds: readonly string[],
  names: ReadonlyMap<string, string>,
): string {
  if (classGroupIds.length === 0) return 'Escola toda';
  const list = classGroupIds
    .map((id) => names.get(id) ?? 'Turma')
    .sort((a, b) => a.localeCompare(b, 'pt-BR'));
  return joinPtBr(list);
}

/** "hoje", "amanhã" ou "16/11", no fuso da escola. */
function dayLabel(iso: string, timeZone: string, now: Date): string {
  const day = schoolToday(timeZone, new Date(iso));
  const today = schoolToday(timeZone, now);
  if (day === today) return 'hoje';
  if (day === addDays(today, 1)) return 'amanhã';
  return `${day.slice(8, 10)}/${day.slice(5, 7)}`;
}

function clock(iso: string, timeZone: string): string {
  return schoolTime(timeZone, new Date(iso)).slice(0, 5);
}

/** "Enviado hoje às 14:30", "Agendado para amanhã às 08:00", "Cancelado". */
export function whenLabel(announcement: Announcement, timeZone: string, now: Date): string {
  if (announcement.status === 'cancelled') return 'Envio cancelado';
  const at =
    announcement.status === 'sent'
      ? (announcement.sentAt ?? announcement.sendAt)
      : announcement.sendAt;
  const when = `${dayLabel(at, timeZone, now)} às ${clock(at, timeZone)}`;
  return announcement.status === 'sent' ? `Enviado ${when}` : `Agendado para ${when}`;
}

/** Situação sempre com palavra e ícone, nunca só a cor. */
export const STATUS_TAG: Record<
  AnnouncementStatus,
  { label: string; tone: TagTone; Icon: LucideIcon }
> = {
  sent: { label: ANNOUNCEMENT_STATUS_LABELS.sent, tone: 'success', Icon: CircleCheck },
  scheduled: { label: ANNOUNCEMENT_STATUS_LABELS.scheduled, tone: 'warning', Icon: Clock },
  cancelled: { label: ANNOUNCEMENT_STATUS_LABELS.cancelled, tone: 'neutral', Icon: CircleX },
};

function guardians(count: number): string {
  return count === 1 ? '1 responsável' : `${count} responsáveis`;
}

/** Prévia do formulário: "Vai para 23 responsáveis." */
export function recipientsLabel(count: number): string {
  return `Vai para ${guardians(count)}.`;
}

/** "Enviado para 23 responsáveis · 2 não receberam." */
export function deliveriesLabel(deliveries: Deliveries): string {
  const parts = [`Enviado para ${guardians(deliveries.total)}`];
  const missing = deliveries.notReceived.length;
  if (missing > 0) parts.push(missing === 1 ? '1 não recebeu' : `${missing} não receberam`);
  const unauthorized = deliveries.withoutConsent.length;
  if (unauthorized > 0) {
    parts.push(
      unauthorized === 1
        ? '1 ainda não autorizou o WhatsApp'
        : `${unauthorized} ainda não autorizaram o WhatsApp`,
    );
  }
  if (deliveries.inFlight > 0) {
    parts.push(deliveries.inFlight === 1 ? '1 a caminho' : `${deliveries.inFlight} a caminho`);
  }
  return `${parts.join(' · ')}.`;
}

/** Aviso do formulário sobre a hora em que o aviso sai. */
export function sendingHoursNote(withinHours: boolean): string {
  return withinHours
    ? 'O aviso sai agora para cada responsável.'
    : 'Fora do horário de envio (08:00 às 21:00), a mensagem sai às 08:00.';
}

/** Envio automático em andamento: "Enviando para 23 responsáveis. Pode sair desta tela, o envio continua." */
export function sendingLabel(total: number): string {
  return `Enviando para ${guardians(total)}. Pode sair desta tela, o envio continua.`;
}

export interface GuidedStep<T> {
  /** O próximo a abrir: o primeiro da lista ainda não aberto. */
  next: T;
  /** Posição dele na lista, a partir de 1. */
  position: number;
  total: number;
}

/**
 * Envio guiado no "não receberam": o próximo é sempre o primeiro da lista (na ordem da tela)
 * que ainda não foi aberto no WhatsApp. `null` quando todos já foram abertos.
 */
export function guidedStep<T extends { guardianId: string }>(
  list: readonly T[],
  opened: ReadonlySet<string>,
): GuidedStep<T> | null {
  const index = list.findIndex((item) => !opened.has(item.guardianId));
  if (index < 0) return null;
  return { next: list[index]!, position: index + 1, total: list.length };
}

/** "Mandar para os 3 que não receberam". */
export function guidedStartLabel(total: number): string {
  return `Mandar para os ${total} que não receberam`;
}

/** "Todos os 3 foram abertos no WhatsApp." */
export function guidedDoneLabel(total: number): string {
  return `Todos os ${total} foram abertos no WhatsApp.`;
}
