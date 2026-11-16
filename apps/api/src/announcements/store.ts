import type { SupabaseClient } from '@supabase/supabase-js';
import type { AnnouncementStatus, NotificationChannel } from '@futfuture/shared';
import { z } from 'zod';
import { StoreError, storeError, type DbError } from '../system/storeError';

// Acesso a dados do envio de comunicados (tarefa 16). A mesma implementação serve aos dois
// caminhos: a rota, com o cliente do token do dono ou admin (o RLS vale), e o job
// send-announcements, com o cliente da service role (em apps/api/src/system/). Nada aqui cria
// cliente: quem chama passa o seu. Toda consulta filtra `school_id` (a service role ignora o RLS).

export { StoreError };

export interface AnnouncementSchool {
  id: string;
  name: string;
  timezone: string;
}

export interface AnnouncementToSend {
  id: string;
  schoolId: string;
  title: string;
  body: string;
  /** Vazio = escola toda. */
  classGroupIds: string[];
}

/** Uma linha 'queued' do notification_log reservada por claim_announcement. */
export interface ClaimedDelivery {
  id: string;
  guardianId: string;
  channel: NotificationChannel;
  /** Turmas escolhidas em que os filhos do responsável estão (vazio na escola toda). */
  classGroupIds: string[];
}

export interface AnnouncementClaim {
  status: AnnouncementStatus;
  claimed: ClaimedDelivery[];
}

export interface AnnouncementRecipient {
  id: string;
  name: string;
  /** E.164. Nunca vai para log. */
  phone: string;
  email: string | null;
}

export interface AnnouncementStore {
  listSchools(schoolIds: readonly string[] | null): Promise<AnnouncementSchool[]>;
  load(announcementId: string): Promise<AnnouncementToSend | null>;
  /** Reserva o envio (claim_announcement). Agendado para depois: `StoreError('announcement_not_due')`. */
  claim(announcementId: string): Promise<AnnouncementClaim>;
  recipients(schoolId: string, guardianIds: readonly string[]): Promise<AnnouncementRecipient[]>;
  classGroupNames(schoolId: string, ids: readonly string[]): Promise<Map<string, string>>;
  /** Resultado do envio (finish_announcement_delivery); `false` se já tinha resultado. */
  finish(deliveryId: string, status: 'sent' | 'failed'): Promise<boolean>;
  /** Agendados da escola com `send_at` até `now`, mais antigos primeiro (só o job usa). */
  listDue(schoolId: string, now: Date, limit: number): Promise<string[]>;
}

/** Ids por pedido no `in` (o endereço do pedido tem limite). */
const ID_CHUNK = 200;

async function byChunks<T>(
  ids: readonly string[],
  load: (chunk: string[]) => PromiseLike<{ data: T[] | null; error: DbError | null }>,
): Promise<T[]> {
  const unique = [...new Set(ids)];
  const rows: T[] = [];
  for (let i = 0; i < unique.length; i += ID_CHUNK) {
    const { data, error } = await load(unique.slice(i, i + ID_CHUNK));
    if (error) throw storeError(error);
    rows.push(...(data ?? []));
  }
  return rows;
}

const claimSchema = z.object({
  status: z.enum(['scheduled', 'sent', 'cancelled']),
  claimed: z.array(
    z.object({
      id: z.uuid(),
      guardian_id: z.uuid(),
      channel: z.enum(['whatsapp', 'email']),
      class_group_ids: z.array(z.uuid()),
    }),
  ),
});

export function supabaseAnnouncementStore(client: SupabaseClient): AnnouncementStore {
  return {
    async listSchools(schoolIds) {
      let query = client.from('schools').select('id, name, timezone').order('id').limit(1000);
      if (schoolIds) query = query.in('id', [...schoolIds]);
      const { data, error } = await query;
      if (error) throw storeError(error);
      return (data ?? []) as AnnouncementSchool[];
    },

    async load(announcementId) {
      const { data, error } = await client
        .from('announcements')
        .select('id, school_id, title, body, class_group_ids')
        .eq('id', announcementId)
        .maybeSingle();
      if (error) throw storeError(error);
      if (!data) return null;
      const row = data as {
        id: string;
        school_id: string;
        title: string;
        body: string;
        class_group_ids: string[];
      };
      return {
        id: row.id,
        schoolId: row.school_id,
        title: row.title,
        body: row.body,
        classGroupIds: row.class_group_ids,
      };
    },

    async claim(announcementId) {
      const { data, error } = await client.rpc('claim_announcement', { p_id: announcementId });
      if (error) throw storeError(error);
      const parsed = claimSchema.safeParse(data);
      if (!parsed.success) throw new StoreError('invalid_response');
      return {
        status: parsed.data.status,
        claimed: parsed.data.claimed.map((c) => ({
          id: c.id,
          guardianId: c.guardian_id,
          channel: c.channel,
          classGroupIds: c.class_group_ids,
        })),
      };
    },

    async recipients(schoolId, guardianIds) {
      return byChunks<AnnouncementRecipient>(guardianIds, (chunk) =>
        client
          .from('guardians')
          .select('id, name, phone, email')
          .eq('school_id', schoolId)
          .in('id', chunk),
      );
    },

    async classGroupNames(schoolId, ids) {
      const rows = await byChunks<{ id: string; name: string }>(ids, (chunk) =>
        client.from('class_groups').select('id, name').eq('school_id', schoolId).in('id', chunk),
      );
      return new Map(rows.map((r) => [r.id, r.name]));
    },

    async finish(deliveryId, status) {
      const { data, error } = await client.rpc('finish_announcement_delivery', {
        p_id: deliveryId,
        p_status: status,
      });
      if (error) throw storeError(error);
      return data === true;
    },

    async listDue(schoolId, now, limit) {
      const { data, error } = await client
        .from('announcements')
        .select('id')
        .eq('school_id', schoolId)
        .eq('status', 'scheduled')
        .lte('send_at', now.toISOString())
        .order('send_at')
        .order('id')
        .limit(limit);
      if (error) throw storeError(error);
      return ((data ?? []) as { id: string }[]).map((r) => r.id);
    },
  };
}
