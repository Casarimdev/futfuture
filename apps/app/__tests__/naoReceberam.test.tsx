import { renderNotification, whatsAppLink } from '@futfuture/shared';
import { router } from 'expo-router';
import { act, fireEvent, screen, within } from 'expo-router/testing-library';
import { Linking } from 'react-native';
import {
  failureDetail,
  failureMessage,
  failuresCountLabel,
} from '../src/finance/NotificationFailures';
import type { NotificationFailure } from '../src/finance/api';
import { guardianLinkApi } from '../src/students/guardianLinkApi';
import { useLayoutMode } from '../src/frame/useLayoutMode';
import { renderApp } from '../test/renderApp';
import { supabaseMock } from '../test/supabaseMock';

jest.mock('../src/lib/supabase');
jest.mock('../src/students/guardianLinkApi', () => ({
  guardianLinkApi: {
    issueGuardianLink: jest.fn(async () => ({
      data: {
        url: 'http://localhost:8081/responsavel#LinkDeTeste',
        expiresAt: '2026-12-17T13:00:00Z',
      },
      error: null,
    })),
    revokeGuardianLinks: jest.fn(),
    openUrl: jest.fn(),
  },
}));
jest.mock('../src/frame/useLayoutMode', () => ({ useLayoutMode: jest.fn(() => 'narrow') }));
jest.mock('../src/lib/env', () => ({
  ...jest.requireActual('../src/lib/env'),
  isDemoMode: jest.fn(() => false),
}));

const {
  mockReset,
  mockSession,
  mockSetClassGroups,
  mockSetNotificationFailures,
  mockSetSchool,
  mockSetSession,
  supabase,
} = supabaseMock;

const school = { id: 'escola-a', name: 'Escolinha Bola de Ouro', city: 'Taubaté' };

const failures = [
  {
    guardian_id: 'resp-maria',
    guardian_name: 'Maria Teste',
    guardian_phone: '+5512991234567',
    invoice_id: 'c-ana',
    student_name: 'Ana Teste',
    kind: 'due_today',
    channels: ['email', 'whatsapp'],
    // 23h30 do dia 15 em São Paulo.
    at: '2026-11-16T02:30:00Z',
    due_date: '2026-11-15',
    amount_cents: 15000,
    invoice_status: 'pending',
  },
  {
    guardian_id: 'resp-joao',
    guardian_name: 'João Teste',
    guardian_phone: null,
    invoice_id: 'c-bia',
    student_name: 'Bia Teste',
    kind: 'paid',
    channels: ['whatsapp'],
    at: '2026-11-14T15:00:00Z',
    due_date: '2026-11-10',
    amount_cents: 13500,
    invoice_status: 'paid',
  },
];

let openURL: jest.SpyInstance;

function setup(role: 'owner' | 'admin' | 'coach' = 'owner') {
  mockReset();
  mockSetSession(mockSession());
  mockSetSchool(school, role);
  mockSetClassGroups([]);
  mockSetNotificationFailures(failures);
  openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
}

async function openAt(path: string) {
  const app = await renderApp('/inicio');
  await screen.findByTestId('screen-content');
  await act(async () => router.push(path as never));
  return app;
}

beforeEach(() => setup());
afterEach(() => {
  openURL.mockRestore();
  jest.mocked(useLayoutMode).mockReturnValue('narrow');
});

describe('cartão no Financeiro', () => {
  it('mostra quantos não receberam e leva para a lista', async () => {
    const app = await openAt('/financeiro');
    const card = await screen.findByTestId('notification-failures-card');
    expect(
      within(card).getByText('2 responsáveis não receberam a última mensagem.'),
    ).toBeOnTheScreen();
    // Palavra e ícone, nunca só a cor.
    expect(within(card).getByText('Não chegou')).toBeOnTheScreen();
    expect(supabase.rpc).toHaveBeenCalledWith('notification_failures', {
      p_school_id: 'escola-a',
    });
    await fireEvent.press(within(card).getByRole('button', { name: 'Ver quem não recebeu' }));
    expect(app.getPathname()).toBe('/financeiro/nao-receberam');
  });

  it('todos receberam: o cartão não aparece', async () => {
    mockSetNotificationFailures([]);
    await openAt('/financeiro');
    await screen.findByTestId('finance-summary');
    expect(screen.queryByTestId('notification-failures-card')).toBeNull();
  });
});

describe('lista "quem não recebeu"', () => {
  it('responsável, aluno, o que não chegou, canais e a data no fuso da escola', async () => {
    await openAt('/financeiro/nao-receberam');
    const list = await screen.findByTestId('notification-failures');
    const maria = within(list).getByTestId('failure-resp-maria');
    expect(
      within(maria).getByText('Ana Teste · Vencimento hoje · E-mail e WhatsApp · 15/11'),
    ).toBeOnTheScreen();
    expect(within(maria).getByText('Não chegou')).toBeOnTheScreen();
    expect(
      within(list).getByText('Bia Teste · Pagamento confirmado · WhatsApp · 14/11'),
    ).toBeOnTheScreen();
  });

  it('"Mandar pelo WhatsApp" abre a mesma mensagem, com o link da página, e marca a linha', async () => {
    await openAt('/financeiro/nao-receberam');
    const maria = await screen.findByTestId('failure-resp-maria');
    await fireEvent.press(
      within(maria).getByRole('button', { name: 'Mandar pelo WhatsApp para Maria Teste' }),
    );
    const text = renderNotification(
      'due_today',
      {
        guardianName: 'Maria Teste',
        schoolName: 'Escolinha Bola de Ouro',
        studentName: 'Ana Teste',
        dueDate: '2026-11-15',
        amountCents: 15000,
      },
      'http://localhost:8081/responsavel#LinkDeTeste',
    ).text;
    expect(guardianLinkApi.issueGuardianLink).toHaveBeenCalledWith('resp-maria');
    expect(openURL).toHaveBeenCalledWith(whatsAppLink('+5512991234567', text));
    expect(text).toContain('http://localhost:8081/responsavel#LinkDeTeste');
    expect(openURL.mock.calls[0]![0]).toMatch(
      /^https:\/\/wa\.me\/5512991234567\?text=Oi%2C%20Maria/,
    );
    expect(within(maria).getByText('Aberto no WhatsApp')).toBeOnTheScreen();
    expect(
      within(maria).getByLabelText(
        'Maria Teste, aberto no WhatsApp: Ana Teste · Vencimento hoje · E-mail e WhatsApp · 15/11',
      ),
    ).toBeOnTheScreen();
    expect(within(maria).queryByRole('button')).toBeNull();
  });

  it('sem telefone: avisa e não mostra o botão', async () => {
    await openAt('/financeiro/nao-receberam');
    const joao = await screen.findByTestId('failure-resp-joao');
    expect(within(joao).getByText('Sem telefone cadastrado')).toBeOnTheScreen();
    expect(within(joao).queryByRole('button')).toBeNull();
  });

  it('WhatsApp que não abre: diz o que fazer', async () => {
    openURL.mockRejectedValueOnce(new Error('no app'));
    await openAt('/financeiro/nao-receberam');
    const maria = await screen.findByTestId('failure-resp-maria');
    await fireEvent.press(within(maria).getByRole('button'));
    expect(
      await screen.findByText(
        'Não deu para abrir o WhatsApp. Confira se ele está instalado e tente de novo.',
      ),
    ).toBeOnTheScreen();
  });

  it('todos receberam: estado vazio', async () => {
    mockSetNotificationFailures([]);
    await openAt('/financeiro/nao-receberam');
    expect(
      await screen.findByText('Todos os responsáveis receberam as últimas mensagens.'),
    ).toBeOnTheScreen();
  });

  it('admin também vê', async () => {
    setup('admin');
    await openAt('/financeiro/nao-receberam');
    expect(await screen.findByTestId('notification-failures')).toBeOnTheScreen();
  });
});

describe('textos', () => {
  it('quantidade no singular e no plural', () => {
    expect(failuresCountLabel(1)).toBe('1 responsável não recebeu a última mensagem.');
    expect(failuresCountLabel(3)).toBe('3 responsáveis não receberam a última mensagem.');
  });

  it('sem nome do aluno, "Aluno"', () => {
    expect(
      failureDetail(
        {
          guardianId: 'g',
          guardianName: null,
          guardianPhone: null,
          invoiceId: 'i',
          studentName: null,
          kind: 'overdue_7',
          channels: ['whatsapp'],
          at: '2026-11-16T15:00:00Z',
          dueDate: '2026-11-09',
          amountCents: 15000,
          invoiceStatus: 'overdue',
          reason: 'failed',
        },
        'America/Sao_Paulo',
      ),
    ).toBe('Aluno · 7 dias de atraso · WhatsApp · 16/11');
  });
});

describe('link da página na mensagem (tarefa 17)', () => {
  it('erro ao criar o link: a frase na tela e o WhatsApp não abre', async () => {
    jest
      .mocked(guardianLinkApi.issueGuardianLink)
      .mockResolvedValueOnce({ data: null, error: 'Sem conexão com a internet.' });
    await openAt('/financeiro/nao-receberam');
    const maria = await screen.findByTestId('failure-resp-maria');
    await fireEvent.press(
      within(maria).getByRole('button', { name: 'Mandar pelo WhatsApp para Maria Teste' }),
    );
    expect(await screen.findByText('Sem conexão com a internet.')).toBeOnTheScreen();
    expect(openURL).not.toHaveBeenCalled();
  });

  it('o aviso de pago sai sempre sem link', () => {
    const paid = {
      guardianId: 'resp-joao',
      guardianName: 'João Teste',
      guardianPhone: '+5512990000000',
      invoiceId: 'c-bia',
      studentName: 'Bia Teste',
      kind: 'paid',
      channels: ['whatsapp'],
      at: '2026-11-14T15:00:00Z',
      dueDate: '2026-11-10',
      amountCents: 13500,
      invoiceStatus: 'paid',
      reason: 'failed',
    } satisfies NotificationFailure;
    expect(failureMessage(paid, 'Escolinha', 'http://link.test#x')).not.toContain('link.test');
  });
});
