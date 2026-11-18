import type { ClassGroup } from '../classGroups/api';
import type { Announcement, Deliveries } from './api';
import type { AnnouncementDetailApi } from './AnnouncementDetailView';
import type { AnnouncementsListApi } from './AnnouncementsView';
import type { NewAnnouncementApi } from './NewAnnouncementView';

// Comunicados fictícios do /dev/telas (só desenvolvimento): títulos e textos longos de
// propósito, para ver a quebra de linha. Nada vai para o banco nem para a API.

const HOUR = 3_600_000;

/** As turmas do /dev/telas com ids uuid (o formulário confere o formato). */
export function devAnnouncementGroups(groups: readonly ClassGroup[]): ClassGroup[] {
  return groups.map((group, index) => ({
    ...group,
    id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
  }));
}

function devItems(groups: readonly ClassGroup[], at: Date): Announcement[] {
  const [a, b, c] = groups.map((g) => g.id);
  const iso = (offsetHours: number) => new Date(at.getTime() + offsetHours * HOUR).toISOString();
  // Amanhã às 08:00 em São Paulo (11:00 UTC), para o agendado.
  const tomorrow = new Date(at.getTime() + 24 * HOUR);
  const eight = `${tomorrow.toISOString().slice(0, 10)}T11:00:00.000Z`;
  return [
    {
      id: 'dev-agendado',
      title: 'Festa de encerramento do semestre com as famílias no campo principal',
      body: 'A festa vai ser no sábado, das 9h às 12h.\n\nCada família pode levar um prato doce ou salgado. Traga a camisa da escolinha!',
      classGroupIds: [],
      status: 'scheduled',
      sendAt: eight,
      sentAt: null,
      createdAt: iso(-1),
    },
    {
      id: 'dev-enviado',
      title: 'Treino de sábado cancelado',
      body: 'Por causa da previsão de chuva forte, o treino deste sábado está cancelado.\n\nNos vemos na terça, no horário de sempre.',
      classGroupIds: [a!, b!],
      status: 'sent',
      sendAt: iso(-3),
      sentAt: iso(-3),
      createdAt: iso(-3),
    },
    {
      id: 'dev-cancelado',
      title: 'Uniforme novo',
      body: 'Os uniformes novos chegam na semana que vem.',
      classGroupIds: [c!],
      status: 'cancelled',
      sendAt: iso(-30),
      sentAt: null,
      createdAt: iso(-30),
    },
  ];
}

const DELIVERIES: Deliveries = {
  total: 23,
  reached: 20,
  inFlight: 0,
  notReceived: [
    { guardianId: 'r1', name: 'Juliana Rocha', phone: '+5512991230001' },
    {
      guardianId: 'r2',
      name: 'Maria Aparecida de Figueiredo Albuquerque',
      phone: '+5512991230002',
    },
    {
      guardianId: 'r3',
      name: 'Carlos Eduardo Nascimento Pereira',
      phone: '+5512991230003',
    },
  ],
  // Tarefa 17: o WhatsApp não saiu porque ainda não autorizaram.
  withoutConsent: [
    { guardianId: 'r4', name: 'Patrícia Gonçalves Lima', phone: '+5512991230004' },
    { guardianId: 'r5', name: 'Rodrigo Souza', phone: '+5512991230005' },
  ],
};

/** Logo depois de enviar: o segundo plano ainda manda para 18 dos 23. */
const SENDING: Deliveries = {
  total: 23,
  reached: 5,
  inFlight: 18,
  notReceived: [],
  withoutConsent: [],
};

export interface DevAnnouncementsApi {
  list: AnnouncementsListApi;
  form: NewAnnouncementApi;
  detail: AnnouncementDetailApi;
}

/** `empty`: escola sem comunicado; `coach`: só os enviados, como o RLS devolve ao treinador. */
export function devAnnouncementsApi(
  groups: readonly ClassGroup[],
  at: Date,
  options: { empty?: boolean; coach?: boolean; sending?: boolean } = {},
): DevAnnouncementsApi {
  let items = options.empty ? [] : devItems(groups, at);
  const visible = () => (options.coach ? items.filter((i) => i.status === 'sent') : items);
  const names = new Map(groups.map((g) => [g.id, g.name]));
  return {
    list: {
      listAnnouncements: async () => ({ data: visible(), error: null }),
      listClassGroupNames: async () => ({ data: names, error: null }),
    },
    form: {
      listClassGroups: async () => ({ data: [...groups], error: null }),
      countRecipients: async (_school, ids) => ({
        data: ids.length === 0 ? 48 : ids.length * 11,
        error: null,
      }),
      createAnnouncement: async () => ({
        data: null,
        error: 'Só desenvolvimento: nada é enviado daqui.',
      }),
      newRequestId: () => '00000000-0000-4000-8000-0000000000aa',
    },
    detail: {
      // Só desenvolvimento: o link é fictício e o WhatsApp não abre daqui.
      issueGuardianLink: async () => ({
        data: {
          url: 'http://localhost:8081/responsavel#LinkFicticioSoParaAsTelasDeDesenvolvimento',
          expiresAt: new Date(at.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString(),
        },
        error: null,
      }),
      getAnnouncement: async (id) => {
        const item = visible().find((i) => i.id === id);
        return item ? { data: item, error: null } : { data: null, error: 'Não encontrado.' };
      },
      getDeliveries: async () => ({
        data: options.sending ? SENDING : DELIVERIES,
        error: null,
      }),
      listClassGroupNames: async () => ({ data: names, error: null }),
      cancelAnnouncement: async (id) => {
        items = items.map((i) => (i.id === id ? { ...i, status: 'cancelled' } : i));
        return { data: { id }, error: null };
      },
      copyText: async () => true,
      openUrl: async () => undefined,
    },
  };
}
