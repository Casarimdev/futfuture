import { announcementCopyText, whatsAppLink } from '@futfuture/shared';
import { Stack } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import type { Announcement, Deliveries } from '../src/announcements/api';
import { sortAnnouncements } from '../src/announcements/api';
import {
  AnnouncementDetailView,
  type AnnouncementDetailApi,
} from '../src/announcements/AnnouncementDetailView';
import {
  AnnouncementsView,
  type AnnouncementsListApi,
} from '../src/announcements/AnnouncementsView';
import {
  audienceLabel,
  deliveriesLabel,
  guidedStep,
  recipientsLabel,
  sendingLabel,
  whenLabel,
} from '../src/announcements/format';
import {
  NewAnnouncementView,
  selectableGroups,
  type NewAnnouncementApi,
} from '../src/announcements/NewAnnouncementView';
import type { SchoolSummary } from '../src/auth/AuthProvider';
import type { ClassGroup } from '../src/classGroups/api';
import { ThemeProvider } from '../src/theme';

jest.mock('../src/lib/supabase');

const school: SchoolSummary = {
  id: 'escola-a',
  name: 'Escolinha Bola de Ouro',
  timezone: 'America/Sao_Paulo',
  city: 'Taubaté',
  role: 'owner',
} as SchoolSummary;

// 16/11/2026, 12:00 em São Paulo (dentro do horário de envio).
const G = {
  'g-9': '00000000-0000-4000-8000-000000000009',
  'g-11': '00000000-0000-4000-8000-000000000011',
  'g-13': '00000000-0000-4000-8000-000000000013',
  'g-x': '00000000-0000-4000-8000-0000000000ff',
} as const;

const NOON = new Date('2026-11-16T15:00:00.000Z');
// 16/11/2026, 22:00 em São Paulo (fora).
const NIGHT = new Date('2026-11-17T01:00:00.000Z');

function group(id: string, name: string, active = true): ClassGroup {
  return {
    id,
    school_id: school.id,
    name,
    weekdays: [1, 3],
    start_time: '18:00:00',
    end_time: '19:00:00',
    category: null,
    capacity: null,
    active,
  };
}

const GROUPS = [
  group(G['g-13'], 'Sub-13'),
  group(G['g-9'], 'Sub-9'),
  group(G['g-11'], 'Sub-11'),
  group(G['g-x'], 'Antiga', false),
];
const NAMES = new Map(GROUPS.map((g) => [g.id, g.name]));

function announcement(overrides: Partial<Announcement> = {}): Announcement {
  return {
    id: 'a-1',
    title: 'Treino de sábado cancelado',
    body: 'Por causa da chuva.\n\nNos vemos na terça.',
    classGroupIds: [G['g-13'], G['g-11']],
    status: 'sent',
    sendAt: '2026-11-16T14:00:00.000Z',
    sentAt: '2026-11-16T14:00:05.000Z',
    createdAt: '2026-11-16T14:00:00.000Z',
    ...overrides,
  };
}

function renderView(view: () => React.ReactElement) {
  return renderRouter(
    {
      _layout: () => (
        <ThemeProvider>
          <Stack screenOptions={{ headerShown: false }} />
        </ThemeProvider>
      ),
      'comunicados/index': view,
      'comunicados/novo': view,
      'comunicados/[id]': () => null,
    },
    { initialUrl: '/comunicados' },
  );
}

describe('textos', () => {
  it('para quem: escola toda ou turmas em ordem de nome', () => {
    expect(audienceLabel([], NAMES)).toBe('Escola toda');
    expect(audienceLabel([G['g-13'], G['g-11']], NAMES)).toBe('Sub-11 e Sub-13');
  });

  it('quando: enviado hoje, agendado para amanhã às 08:00, cancelado', () => {
    expect(whenLabel(announcement(), school.timezone, NOON)).toBe('Enviado hoje às 11:00');
    expect(
      whenLabel(
        announcement({ status: 'scheduled', sentAt: null, sendAt: '2026-11-17T11:00:00.000Z' }),
        school.timezone,
        NIGHT,
      ),
    ).toBe('Agendado para amanhã às 08:00');
    expect(whenLabel(announcement({ status: 'cancelled' }), school.timezone, NOON)).toBe(
      'Envio cancelado',
    );
  });

  it('contagens no singular e no plural', () => {
    expect(recipientsLabel(1)).toBe('Vai para 1 responsável.');
    expect(recipientsLabel(23)).toBe('Vai para 23 responsáveis.');
    expect(
      deliveriesLabel({
        total: 23,
        reached: 21,
        inFlight: 0,
        withoutConsent: [],
        notReceived: [
          { guardianId: 'r1', name: 'Ana', phone: '+5512991234567' },
          { guardianId: 'r2', name: 'Bia', phone: '+5512991234568' },
        ],
      }),
    ).toBe('Enviado para 23 responsáveis · 2 não receberam.');
  });

  it('lista: mais recente primeiro; empate pelo id', () => {
    const items = [
      announcement({ id: 'b', sendAt: '2026-11-10T10:00:00.000Z' }),
      announcement({ id: 'c', sendAt: '2026-11-16T10:00:00.000Z' }),
      announcement({ id: 'a', sendAt: '2026-11-16T10:00:00.000Z' }),
    ];
    expect(sortAnnouncements(items).map((i) => i.id)).toEqual(['a', 'c', 'b']);
  });

  it('chips: só turmas ativas, em ordem de nome', () => {
    expect(selectableGroups(GROUPS).map((g) => g.name)).toEqual(['Sub-11', 'Sub-13', 'Sub-9']);
  });
});

describe('lista', () => {
  function listApi(items: Announcement[]): AnnouncementsListApi {
    return {
      listAnnouncements: async () => ({ data: items, error: null }),
      listClassGroupNames: async () => ({ data: NAMES, error: null }),
    };
  }

  it('dono: "Novo comunicado" e a situação com palavra', async () => {
    const items = [
      announcement({ id: 'a-2', status: 'scheduled', sentAt: null, title: 'Festa junina' }),
      announcement(),
    ];
    await renderView(() => (
      <AnnouncementsView school={school} canWrite api={listApi(items)} now={() => NOON} />
    ));
    expect(await screen.findByRole('button', { name: 'Novo comunicado' })).toBeOnTheScreen();
    const list = await screen.findByTestId('announcements');
    expect(within(list).getByText('Agendado')).toBeOnTheScreen();
    expect(within(list).getByText('Enviado')).toBeOnTheScreen();
    expect(
      within(list).getByRole('button', {
        name: /^Treino de sábado cancelado, Enviado, Sub-11 e Sub-13/,
      }),
    ).toBeOnTheScreen();
  });

  it('treinador: sem o botão; vazio diz que não há enviados', async () => {
    await renderView(() => (
      <AnnouncementsView school={school} canWrite={false} api={listApi([])} now={() => NOON} />
    ));
    expect(await screen.findByText('Nenhum comunicado enviado ainda.')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Novo comunicado' })).toBeNull();
  });
});

describe('novo comunicado', () => {
  function newApi(overrides: Partial<NewAnnouncementApi> = {}) {
    const created = jest.fn(async () => ({
      data: {
        id: 'a-9',
        status: 'sent' as const,
        sendAt: NOON.toISOString(),
        duplicate: false,
        recipients: 2,
      },
      error: null,
    }));
    const counted = jest.fn(async () => ({ data: 23, error: null }));
    const api: NewAnnouncementApi = {
      listClassGroups: async () => ({ data: GROUPS, error: null }),
      countRecipients: counted,
      createAnnouncement: created,
      newRequestId: () => '7d3f2a1e-4b5c-4d6e-8f90-a1b2c3d4e5f6',
      ...overrides,
    };
    return { api, created, counted };
  }

  it('valida título e texto, e pede turma quando escolhe turmas', async () => {
    const { api, created } = newApi();
    await renderView(() => <NewAnnouncementView school={school} api={api} now={() => NOON} />);
    await fireEvent.press(await screen.findByTestId('review-announcement'));
    expect(screen.getByText('Escreva um título.')).toBeOnTheScreen();
    expect(screen.getByText('Escreva o texto do comunicado.')).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('radio', { name: /^Escolher turmas/ }));
    await fireEvent.changeText(screen.getByTestId('announcement-title'), 'Treino');
    await fireEvent.changeText(screen.getByTestId('announcement-body'), 'Texto.');
    await fireEvent.press(screen.getByTestId('review-announcement'));
    expect(screen.getByText('Escolha pelo menos uma turma.')).toBeOnTheScreen();
    expect(created).not.toHaveBeenCalled();
  });

  it('contador por letra e chips em ordem com estado marcado', async () => {
    const { api } = newApi();
    await renderView(() => <NewAnnouncementView school={school} api={api} now={() => NOON} />);
    await fireEvent.changeText(await screen.findByTestId('announcement-title'), 'Oi 🚀');
    expect(screen.getByText(/^4\/80/)).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('radio', { name: /^Escolher turmas/ }));
    const chips = await screen.findByTestId('class-group-chips');
    expect(
      within(chips)
        .getAllByRole('checkbox')
        .map((c) => c.props.accessibilityLabel),
    ).toEqual(['Sub-11', 'Sub-13', 'Sub-9']);
    await fireEvent.press(within(chips).getByRole('checkbox', { name: 'Sub-13' }));
    expect(within(chips).getByRole('checkbox', { name: 'Sub-13' })).toBeChecked();
  });

  it('no horário: confirma com o número de responsáveis e envia uma vez com o texto limpo', async () => {
    const { api, created, counted } = newApi();
    const onCreated = jest.fn();
    await renderView(() => (
      <NewAnnouncementView school={school} api={api} now={() => NOON} onCreated={onCreated} />
    ));
    await fireEvent.press(await screen.findByRole('radio', { name: /^Escolher turmas/ }));
    await fireEvent.press(await screen.findByRole('checkbox', { name: 'Sub-13' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Sub-11' }));
    await fireEvent.changeText(screen.getByTestId('announcement-title'), '  Treino  cancelado ');
    await fireEvent.changeText(screen.getByTestId('announcement-body'), 'Linha 1\r\nLinha 2 ');
    await waitFor(() => expect(screen.getByText('Vai para 23 responsáveis.')).toBeOnTheScreen());
    expect(counted).toHaveBeenLastCalledWith(school.id, [G['g-11'], G['g-13']]);
    expect(screen.getByText('O aviso sai agora para cada responsável.')).toBeOnTheScreen();

    await fireEvent.press(screen.getByTestId('review-announcement'));
    expect(screen.getByText('Enviar para 23 responsáveis?')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Enviar agora' }));
    await waitFor(() => expect(onCreated).toHaveBeenCalledWith('a-9'));
    expect(created).toHaveBeenCalledTimes(1);
    expect(created).toHaveBeenCalledWith({
      schoolId: school.id,
      requestId: '7d3f2a1e-4b5c-4d6e-8f90-a1b2c3d4e5f6',
      title: 'Treino cancelado',
      body: 'Linha 1\nLinha 2',
      classGroupIds: [G['g-11'], G['g-13']],
    });
  });

  it('fora do horário: avisa que sai às 08:00 e o botão diz "Agendar"', async () => {
    const { api } = newApi();
    await renderView(() => <NewAnnouncementView school={school} api={api} now={() => NIGHT} />);
    await fireEvent.changeText(await screen.findByTestId('announcement-title'), 'Treino');
    await fireEvent.changeText(screen.getByTestId('announcement-body'), 'Texto.');
    expect(
      screen.getByText('Fora do horário de envio (08:00 às 21:00), a mensagem sai às 08:00.'),
    ).toBeOnTheScreen();
    await waitFor(() => expect(screen.getByText('Vai para 23 responsáveis.')).toBeOnTheScreen());
    await fireEvent.press(screen.getByTestId('review-announcement'));
    expect(screen.getByRole('button', { name: 'Agendar para as 08:00' })).toBeOnTheScreen();
  });

  it('erro da API volta para o formulário com a frase', async () => {
    const { api } = newApi({
      createAnnouncement: async () => ({
        data: null,
        error: 'Uma das turmas foi arquivada. Escolha outra.',
      }),
    });
    await renderView(() => <NewAnnouncementView school={school} api={api} now={() => NOON} />);
    await fireEvent.changeText(await screen.findByTestId('announcement-title'), 'Treino');
    await fireEvent.changeText(screen.getByTestId('announcement-body'), 'Texto.');
    await waitFor(() => expect(screen.getByText('Vai para 23 responsáveis.')).toBeOnTheScreen());
    await fireEvent.press(screen.getByTestId('review-announcement'));
    await fireEvent.press(screen.getByRole('button', { name: 'Enviar agora' }));
    expect(
      await screen.findByText('Uma das turmas foi arquivada. Escolha outra.'),
    ).toBeOnTheScreen();
    expect(screen.getByTestId('review-announcement')).toBeOnTheScreen();
  });
});

describe('detalhe', () => {
  const deliveries: Deliveries = {
    total: 2,
    reached: 1,
    inFlight: 0,
    withoutConsent: [],
    notReceived: [{ guardianId: 'r2', name: 'Bia Teste', phone: '+5512991234568' }],
  };

  function detailApi(item: Announcement, overrides: Partial<AnnouncementDetailApi> = {}) {
    const copyText = jest.fn(async () => true);
    const openUrl = jest.fn(async () => undefined);
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- só o tipo do argumento
    const cancel = jest.fn(async (_id: string) => ({ data: { id: item.id }, error: null }));
    const getDeliveries = jest.fn(async () => ({ data: deliveries, error: null }));
    let current = item;
    const api: AnnouncementDetailApi = {
      issueGuardianLink: async () => ({
        data: {
          url: 'http://localhost:8081/responsavel#LinkDeTeste',
          expiresAt: '2026-12-17T13:00:00Z',
        },
        error: null,
      }),
      getAnnouncement: async () => ({ data: current, error: null }),
      getDeliveries,
      listClassGroupNames: async () => ({ data: NAMES, error: null }),
      cancelAnnouncement: async (id) => {
        current = { ...current, status: 'cancelled' };
        return cancel(id);
      },
      copyText,
      openUrl,
      ...overrides,
    };
    return { api, copyText, openUrl, cancel, getDeliveries };
  }

  it('todos copiam o texto; dono vê quem não recebeu e manda pelo WhatsApp', async () => {
    const item = announcement();
    const { api, copyText, openUrl } = detailApi(item);
    await renderView(() => (
      <AnnouncementDetailView
        school={school}
        announcementId={item.id}
        canWrite
        api={api}
        now={() => NOON}
      />
    ));
    expect(await screen.findByText('Para: Sub-11 e Sub-13')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('copy-text'));
    expect(copyText).toHaveBeenCalledWith(announcementCopyText(item.title, item.body));

    const card = await screen.findByTestId('deliveries');
    expect(
      within(card).getByText('Enviado para 2 responsáveis · 1 não recebeu.'),
    ).toBeOnTheScreen();
    await fireEvent.press(
      within(card).getByRole('button', { name: 'Mandar pelo WhatsApp para Bia Teste' }),
    );
    expect(openUrl).toHaveBeenCalledWith(
      whatsAppLink('+5512991234568', announcementCopyText(item.title, item.body)),
    );
  });

  it('treinador: lê o texto, sem envios nem cancelar (e nem pede os envios)', async () => {
    const item = announcement();
    const { api, getDeliveries } = detailApi(item);
    await renderView(() => (
      <AnnouncementDetailView
        school={school}
        announcementId={item.id}
        canWrite={false}
        api={api}
        now={() => NOON}
      />
    ));
    expect(await screen.findByTestId('announcement-body')).toHaveTextContent(item.body);
    expect(screen.getByTestId('copy-text')).toBeOnTheScreen();
    expect(screen.queryByTestId('deliveries')).toBeNull();
    expect(screen.queryByTestId('cancel-announcement')).toBeNull();
    expect(getDeliveries).not.toHaveBeenCalled();
  });

  it('agendado: cancela só depois de confirmar', async () => {
    const item = announcement({
      status: 'scheduled',
      sentAt: null,
      sendAt: '2026-11-17T11:00:00.000Z',
    });
    const { api, cancel } = detailApi(item);
    await renderView(() => (
      <AnnouncementDetailView
        school={school}
        announcementId={item.id}
        canWrite
        api={api}
        now={() => NIGHT}
      />
    ));
    expect(await screen.findByText('Agendado para amanhã às 08:00')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('cancel-announcement'));
    expect(cancel).not.toHaveBeenCalled();
    expect(screen.getByText('Cancelar o envio?')).toBeOnTheScreen();
    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: 'Cancelar envio' }));
    });
    await waitFor(() => expect(cancel).toHaveBeenCalledWith(item.id));
    expect(
      await screen.findByText('Envio cancelado. O comunicado não vai sair.'),
    ).toBeOnTheScreen();
    expect(await screen.findByText('Cancelado')).toBeOnTheScreen();
    expect(screen.queryByTestId('cancel-announcement')).toBeNull();
  });
});

describe('envio em segundo plano e envio guiado', () => {
  const three: Deliveries = {
    total: 23,
    reached: 20,
    inFlight: 0,
    withoutConsent: [],
    notReceived: [
      { guardianId: 'r1', name: 'Ana Souza', phone: '+5512991230001' },
      { guardianId: 'r2', name: 'Bia Lima', phone: '+5512991230002' },
      { guardianId: 'r3', name: 'Caio Rocha', phone: '+5512991230003' },
    ],
  };

  function detailWith(deliveries: Deliveries) {
    const item = announcement();
    const openUrl = jest.fn<Promise<void>, [string]>(async () => undefined);
    const api: AnnouncementDetailApi = {
      issueGuardianLink: async () => ({
        data: {
          url: 'http://localhost:8081/responsavel#LinkDeTeste',
          expiresAt: '2026-12-17T13:00:00Z',
        },
        error: null,
      }),
      getAnnouncement: async () => ({ data: item, error: null }),
      getDeliveries: async () => ({ data: deliveries, error: null }),
      listClassGroupNames: async () => ({ data: NAMES, error: null }),
      cancelAnnouncement: async (id) => ({ data: { id }, error: null }),
      copyText: async () => true,
      openUrl,
    };
    return { item, api, openUrl };
  }

  const linkFor = (phone: string, item: Announcement) =>
    whatsAppLink(phone, announcementCopyText(item.title, item.body));

  it('textos: enviando e o próximo da lista', () => {
    expect(sendingLabel(23)).toBe(
      'Enviando para 23 responsáveis. Pode sair desta tela, o envio continua.',
    );
    expect(guidedStep(three.notReceived, new Set())).toMatchObject({ position: 1, total: 3 });
    // O próximo é o primeiro ainda não aberto, mesmo que um do meio já tenha sido.
    expect(guidedStep(three.notReceived, new Set(['r2']))?.next.guardianId).toBe('r1');
    expect(guidedStep(three.notReceived, new Set(['r1', 'r2']))).toMatchObject({ position: 3 });
    expect(guidedStep(three.notReceived, new Set(['r1', 'r2', 'r3']))).toBeNull();
  });

  it('enquanto há envio a caminho, o detalhe diz que pode sair da tela', async () => {
    const { item, api } = detailWith({ ...three, inFlight: 5, notReceived: [] });
    await renderView(() => (
      <AnnouncementDetailView
        school={school}
        announcementId={item.id}
        canWrite
        api={api}
        now={() => NOON}
      />
    ));
    expect(await screen.findByTestId('sending')).toHaveTextContent(
      'Enviando para 23 responsáveis. Pode sair desta tela, o envio continua.',
    );
  });

  it('sem nada a caminho, a mensagem não aparece', async () => {
    const { item, api } = detailWith({ ...three, notReceived: [] });
    await renderView(() => (
      <AnnouncementDetailView
        school={school}
        announcementId={item.id}
        canWrite
        api={api}
        now={() => NOON}
      />
    ));
    await screen.findByTestId('deliveries');
    expect(screen.queryByTestId('sending')).toBeNull();
  });

  it('abre um por vez, para, continua e termina; quem foi aberto fica marcado', async () => {
    const { item, api, openUrl } = detailWith(three);
    await renderView(() => (
      <AnnouncementDetailView
        school={school}
        announcementId={item.id}
        canWrite
        api={api}
        now={() => NOON}
      />
    ));
    await fireEvent.press(
      await screen.findByRole('button', { name: 'Mandar para os 3 que não receberam' }),
    );
    expect(openUrl).toHaveBeenLastCalledWith(linkFor('+5512991230001', item));
    expect(await screen.findByText('Próximo: Bia (2 de 3)')).toBeOnTheScreen();
    expect(screen.getByLabelText('Ana Souza, aberto no WhatsApp')).toBeOnTheScreen();
    expect(screen.getByText('Aberto no WhatsApp')).toBeOnTheScreen();

    await fireEvent.press(
      screen.getByRole('button', { name: 'Abrir o próximo no WhatsApp: Bia Lima' }),
    );
    expect(openUrl).toHaveBeenLastCalledWith(linkFor('+5512991230002', item));
    expect(await screen.findByText('Próximo: Caio (3 de 3)')).toBeOnTheScreen();

    // Parar e continuar de onde parou.
    await fireEvent.press(screen.getByRole('button', { name: 'Parar' }));
    expect(screen.queryByTestId('guided-next')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Continuar com Caio (3 de 3)' }));
    expect(openUrl).toHaveBeenLastCalledWith(linkFor('+5512991230003', item));
    expect(await screen.findByTestId('guided-done')).toHaveTextContent(
      'Todos os 3 foram abertos no WhatsApp.',
    );
    expect(screen.getAllByText('Aberto no WhatsApp')).toHaveLength(3);
    expect(openUrl).toHaveBeenCalledTimes(3);
  });

  it('o botão da linha também marca, e o guiado pula quem já foi aberto', async () => {
    const { item, api, openUrl } = detailWith(three);
    await renderView(() => (
      <AnnouncementDetailView
        school={school}
        announcementId={item.id}
        canWrite
        api={api}
        now={() => NOON}
      />
    ));
    await fireEvent.press(
      await screen.findByRole('button', { name: 'Mandar pelo WhatsApp para Ana Souza' }),
    );
    expect(await screen.findByLabelText('Ana Souza, aberto no WhatsApp')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Continuar com Bia (2 de 3)' }));
    expect(openUrl).toHaveBeenLastCalledWith(linkFor('+5512991230002', item));
  });

  it('WhatsApp que não abre: avisa e não marca como aberto', async () => {
    const { item, api } = detailWith(three);
    api.openUrl = async () => {
      throw new Error('sem WhatsApp');
    };
    await renderView(() => (
      <AnnouncementDetailView
        school={school}
        announcementId={item.id}
        canWrite
        api={api}
        now={() => NOON}
      />
    ));
    await fireEvent.press(
      await screen.findByRole('button', { name: 'Mandar para os 3 que não receberam' }),
    );
    expect(
      await screen.findByText(
        'Não deu para abrir o WhatsApp. Confira se ele está instalado e tente de novo.',
      ),
    ).toBeOnTheScreen();
    expect(screen.queryByText('Aberto no WhatsApp')).toBeNull();
  });

  it('com 1 só que não recebeu, sem o envio guiado (basta o botão da linha)', async () => {
    const { item, api } = detailWith({ ...three, notReceived: three.notReceived.slice(0, 1) });
    await renderView(() => (
      <AnnouncementDetailView
        school={school}
        announcementId={item.id}
        canWrite
        api={api}
        now={() => NOON}
      />
    ));
    await screen.findByRole('button', { name: 'Mandar pelo WhatsApp para Ana Souza' });
    expect(screen.queryByTestId('guided-start')).toBeNull();
  });
});
