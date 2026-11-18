import {
  announcementErrorMessage,
  type AnnouncementStatus,
  type CreateAnnouncementResponse,
} from '@futfuture/shared';
import { postApi } from '../lib/api';
import { supabase } from '../lib/supabase';
import type { Result } from '../classGroups/api';

// Comunicados (tarefa 16). Leitura direta com o token do usuário (o RLS decide: dono e admin
// leem todos; o treinador, só os enviados). Criar e cancelar pela API, que manda o aviso.

export interface Announcement {
  id: string;
  title: string;
  body: string;
  /** Vazio = escola toda. */
  classGroupIds: string[];
  status: AnnouncementStatus;
  /** ISO: quando o aviso sai (agendado) ou podia sair. */
  sendAt: string;
  sentAt: string | null;
  createdAt: string;
}

interface AnnouncementRow {
  id: string;
  title: string;
  body: string;
  class_group_ids: string[];
  status: AnnouncementStatus;
  send_at: string;
  sent_at: string | null;
  created_at: string;
}

const COLUMNS = 'id, title, body, class_group_ids, status, send_at, sent_at, created_at';

/** Quantos a lista mostra (os mais recentes). */
export const ANNOUNCEMENTS_PAGE = 50;

export const ANNOUNCEMENT_NOT_FOUND_MESSAGE =
  'Não encontramos esse comunicado. Volte para a lista e tente de novo.';

function toAnnouncement(row: AnnouncementRow): Announcement {
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    classGroupIds: row.class_group_ids,
    status: row.status,
    sendAt: row.send_at,
    sentAt: row.sent_at,
    createdAt: row.created_at,
  };
}

/** Mais recentes primeiro: pelo horário de envio e, no empate, pelo id (`sortAnnouncements`). */
export function sortAnnouncements(items: readonly Announcement[]): Announcement[] {
  return [...items].sort((a, b) => b.sendAt.localeCompare(a.sendAt) || a.id.localeCompare(b.id));
}

function readError(error: { code?: string } | null, status: number): string {
  if (status === 0 || !error) return announcementErrorMessage('network');
  if (error.code === '42501' || status === 401 || status === 403) {
    return announcementErrorMessage('forbidden');
  }
  return announcementErrorMessage(null);
}

export async function listAnnouncements(schoolId: string): Promise<Result<Announcement[]>> {
  const { data, error, status } = await supabase
    .from('announcements')
    .select(COLUMNS)
    .eq('school_id', schoolId)
    .order('send_at', { ascending: false })
    .order('id')
    .limit(ANNOUNCEMENTS_PAGE);
  if (error) return { data: null, error: readError(error, status) };
  return { data: sortAnnouncements((data as AnnouncementRow[]).map(toAnnouncement)), error: null };
}

export async function getAnnouncement(id: string): Promise<Result<Announcement>> {
  const { data, error, status } = await supabase
    .from('announcements')
    .select(COLUMNS)
    .eq('id', id)
    .maybeSingle();
  if (error) return { data: null, error: readError(error, status) };
  if (!data) return { data: null, error: ANNOUNCEMENT_NOT_FOUND_MESSAGE };
  return { data: toAnnouncement(data as AnnouncementRow), error: null };
}

/** Resumo dos envios (só dono e admin). */
export interface Deliveries {
  /** Responsáveis que o comunicado alcançou. */
  total: number;
  reached: number;
  inFlight: number;
  notReceived: { guardianId: string; name: string; phone: string }[];
  /** O WhatsApp não saiu porque ainda não autorizaram (tarefa 17), sem falha de envio. */
  withoutConsent: { guardianId: string; name: string; phone: string }[];
}

export async function getDeliveries(id: string): Promise<Result<Deliveries>> {
  const { data, error, status } = await supabase.rpc('announcement_deliveries', { p_id: id });
  if (error || data === null) return { data: null, error: readError(error, status) };
  const raw = data as {
    total: number;
    reached: number;
    in_flight: number;
    not_received: { guardian_id: string; name: string; phone: string }[];
    without_consent?: { guardian_id: string; name: string; phone: string }[];
  };
  const toGuardian = (g: { guardian_id: string; name: string; phone: string }) => ({
    guardianId: g.guardian_id,
    name: g.name,
    phone: g.phone,
  });
  return {
    data: {
      total: raw.total,
      reached: raw.reached,
      inFlight: raw.in_flight,
      notReceived: raw.not_received.map(toGuardian),
      withoutConsent: (raw.without_consent ?? []).map(toGuardian),
    },
    error: null,
  };
}

/** Prévia "Vai para N responsáveis" (só dono e admin). */
export async function countRecipients(
  schoolId: string,
  classGroupIds: readonly string[],
): Promise<Result<number>> {
  const { data, error, status } = await supabase.rpc('announcement_recipient_count', {
    p_school_id: schoolId,
    p_class_group_ids: classGroupIds,
  });
  if (error || typeof data !== 'number') return { data: null, error: readError(error, status) };
  return { data, error: null };
}

export interface CreateAnnouncementInput {
  schoolId: string;
  requestId: string;
  title: string;
  body: string;
  classGroupIds: string[];
}

export async function createAnnouncement(
  input: CreateAnnouncementInput,
): Promise<Result<CreateAnnouncementResponse>> {
  const result = await postApi<CreateAnnouncementResponse>('/announcements', input);
  if (result.error) {
    const code = result.error.status === 0 ? 'network' : result.error.code;
    return { data: null, error: announcementErrorMessage(code) };
  }
  return { data: result.data, error: null };
}

export async function cancelAnnouncement(id: string): Promise<Result<{ id: string }>> {
  const result = await postApi<{ id: string }>(`/announcements/${id}/cancel`, {});
  if (result.error) {
    const code = result.error.status === 0 ? 'network' : result.error.code;
    return { data: null, error: announcementErrorMessage(code) };
  }
  return { data: result.data, error: null };
}
