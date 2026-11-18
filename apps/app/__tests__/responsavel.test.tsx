import { GUARDIAN_PAGE_MESSAGES, SCHOOL_COLOR_PRESETS, type GuardianPage } from '@futfuture/shared';
import { act, fireEvent, screen, waitFor, within } from 'expo-router/testing-library';
import { render } from '@testing-library/react-native';
import { Platform } from 'react-native';
import { GuardianPageView } from '../src/guardianPage/GuardianPageView';
import { useGuardianPage } from '../src/guardianPage/useGuardianPage';
import type { FetchGuardianPage, GuardianPageLoad } from '../src/guardianPage/api';
import { GuardianPageCard } from '../src/students/GuardianPageCard';
import type { GuardianLinkApi } from '../src/students/guardianLinkApi';
import { ThemeProvider } from '../src/theme';
import { renderApp } from '../test/renderApp';
import { renderWithTheme } from '../test/renderWithTheme';
import { supabaseMock } from '../test/supabaseMock';

jest.mock('../src/lib/supabase');
jest.mock('../src/lib/env', () => ({
  ...jest.requireActual('../src/lib/env'),
  readApiUrl: jest.fn(() => 'http://api.test'),
}));

const TOKEN = 'LinkDoResponsavelSoParaOsTestes_0123456789a';

const PAGE: GuardianPage = {
  school: {
    name: 'Escolinha Bola de Ouro',
    // Dado fictício: a cor que a escola grava no banco (o amarelo das cores prontas).
    brandColor: SCHOOL_COLOR_PRESETS.find((preset) => preset.name === 'Amarelo')!.value,
    timezone: 'America/Sao_Paulo',
    logoUrl: null,
  },
  guardian: { firstName: 'Marta' },
  children: [
    { id: '11111111-1111-4111-8111-111111111111', firstName: 'Ana' },
    { id: '22222222-2222-4222-8222-222222222222', firstName: 'Bruno' },
  ],
  // 02:30 UTC do dia 18 ainda é 17/12 em São Paulo.
  expiresAt: '2026-12-18T02:30:00Z',
  consent: {
    termsVersion: 'rascunho-2026-11-17',
    termsAccepted: true,
    whatsappVersion: 'rascunho-2026-11-17',
    whatsappAllowed: false,
  },
  invoices: { today: '2026-11-17', open: [], paid: [] },
  attendance: {
    month: '2026-11-01',
    today: '2026-11-17',
    children: [
      {
        id: '11111111-1111-4111-8111-111111111111',
        firstName: 'Ana',
        entries: [
          { date: '2026-11-16', classGroupName: 'Sub-11', status: 'present' },
          { date: '2026-11-17', classGroupName: 'Sub-11', status: 'excused' },
        ],
      },
      { id: '22222222-2222-4222-8222-222222222222', firstName: 'Bruno', entries: [] },
    ],
  },
  announcements: {
    items: [
      {
        id: '33333333-3333-4333-8333-333333333333',
        title: 'Treino de sábado',
        body: 'Primeira linha.\n\nSegunda linha.',
        sentAt: '2026-11-13T02:00:00Z',
        classGroupNames: ['Sub-11'],
      },
      {
        id: '44444444-4444-4444-8444-444444444444',
        title: 'Feriado',
        body: 'Sem treino na sexta.',
        sentAt: '2026-11-10T15:00:00Z',
        classGroupNames: [],
      },
    ],
  },
};

/** Simula a web: o token vem do `location.hash`. */
function onWeb(hash: string) {
  jest.replaceProperty(Platform, 'OS', 'web');
  const listeners: (() => void)[] = [];
  const location = { hash };
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      ...globalThis.window,
      location,
      addEventListener: (_: string, fn: () => void) => listeners.push(fn),
      removeEventListener: () => undefined,
    },
  });
  return {
    changeHash(next: string) {
      location.hash = next;
      listeners.forEach((fn) => fn());
    },
  };
}

const originalWindow = globalThis.window;
const originalFetch = globalThis.fetch;
afterEach(() => {
  jest.restoreAllMocks();
  Object.defineProperty(globalThis, 'window', { configurable: true, value: originalWindow });
  globalThis.fetch = originalFetch;
});

function HookProbe({ fetchPage }: { fetchPage: FetchGuardianPage }) {
  const { state, retry } = useGuardianPage(fetchPage);
  return <GuardianPageView state={state} onRetry={retry} />;
}

describe('página do responsável: estados', () => {
  it('pronta: escola no topo, primeiro nome, os filhos e a validade no fuso da escola', async () => {
    await renderWithTheme(
      <GuardianPageView state={{ status: 'ready', page: PAGE }} onRetry={() => {}} />,
    );
    expect(screen.getByRole('header', { name: 'Escolinha Bola de Ouro' })).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Oi, Marta!' })).toBeOnTheScreen();
    expect(
      screen.getByText('Aqui você acompanha Ana e Bruno na Escolinha Bola de Ouro.'),
    ).toBeOnTheScreen();
    // Sem o cartão "Alunos" (bloco 3): cada filho tem o cartão de presença.
    expect(screen.queryByRole('header', { name: 'Alunos' })).toBeNull();
    expect(screen.getByText(/Este link vale até 17\/12/)).toBeOnTheScreen();
  });

  it('sem aluno ativo: diz o que fazer', async () => {
    await renderWithTheme(
      <GuardianPageView
        state={{ status: 'ready', page: { ...PAGE, children: [] } }}
        onRetry={() => {}}
      />,
    );
    expect(screen.getByText(/Nenhum aluno ativo/)).toBeOnTheScreen();
    expect(screen.queryByRole('header', { name: /Aluno/ })).toBeNull();
  });

  it.each<[GuardianPageLoad['status'], string, boolean]>([
    ['invalid', GUARDIAN_PAGE_MESSAGES.invalid, false],
    ['limited', GUARDIAN_PAGE_MESSAGES.tooManyAttempts, false],
    ['network', GUARDIAN_PAGE_MESSAGES.network, true],
    ['error', GUARDIAN_PAGE_MESSAGES.unknown, true],
  ])('%s: a frase, sem nada da escola', async (status, message, retry) => {
    const onRetry = jest.fn();
    await renderWithTheme(
      <GuardianPageView state={{ status } as GuardianPageLoad} onRetry={onRetry} />,
    );
    expect(screen.getByText(message)).toBeOnTheScreen();
    expect(screen.queryByText(/Escolinha/)).toBeNull();
    const button = screen.queryByRole('button', { name: 'Tentar de novo' });
    if (retry) {
      await fireEvent.press(button!);
      expect(onRetry).toHaveBeenCalledTimes(1);
    } else {
      expect(button).toBeNull();
    }
  });
});

describe('página do responsável: presença e comunicados', () => {
  it('a ordem das seções: em aberto, presença, comunicados, pagamentos (sem o cartão Alunos)', async () => {
    await renderWithTheme(
      <GuardianPageView state={{ status: 'ready', page: PAGE }} onRetry={() => {}} />,
    );
    const headers = screen
      .getAllByRole('header')
      .map((node) => String(node.props.children))
      .filter((text) =>
        [
          'Mensalidades em aberto',
          'Presença em novembro',
          'Comunicados',
          'Pagamentos',
          'Alunos',
        ].includes(text),
      );
    expect(headers).toEqual([
      'Mensalidades em aberto',
      'Presença em novembro',
      'Comunicados',
      'Pagamentos',
    ]);
  });

  it('presença de cada filho: resumo, linhas com selo e o filho sem chamada', async () => {
    await renderWithTheme(
      <GuardianPageView state={{ status: 'ready', page: PAGE }} onRetry={() => {}} />,
    );
    const ana = screen.getByTestId('attendance-11111111-1111-4111-8111-111111111111');
    expect(within(ana).getByText('1 presença em 2 treinos, 1 falta justificada')).toBeOnTheScreen();
    expect(within(ana).getByLabelText('Seg, 16 nov · Sub-11: presente')).toBeOnTheScreen();
    expect(
      within(ana).getByTestId('attendance-chip-present', { includeHiddenElements: true }),
    ).toBeOnTheScreen();
    expect(
      within(ana).getByTestId('attendance-chip-excused', { includeHiddenElements: true }),
    ).toBeOnTheScreen();
    const bruno = screen.getByTestId('attendance-22222222-2222-4222-8222-222222222222');
    expect(within(bruno).getByText('Nenhuma chamada em novembro ainda.')).toBeOnTheScreen();
  });

  it('comunicados: título, para quem e quando, e o texto inteiro', async () => {
    await renderWithTheme(
      <GuardianPageView state={{ status: 'ready', page: PAGE }} onRetry={() => {}} />,
    );
    const first = screen.getByTestId('announcement-33333333-3333-4333-8333-333333333333');
    expect(within(first).getByRole('header', { name: 'Treino de sábado' })).toBeOnTheScreen();
    expect(within(first).getByText('Para a turma Sub-11 · 12 de novembro')).toBeOnTheScreen();
    expect(within(first).getByText('Primeira linha.\n\nSegunda linha.')).toBeOnTheScreen();
    const second = screen.getByTestId('announcement-44444444-4444-4444-8444-444444444444');
    expect(within(second).getByText('Para toda a escola · 10 de novembro')).toBeOnTheScreen();
  });

  it('sem comunicados: a frase', async () => {
    await renderWithTheme(
      <GuardianPageView
        state={{ status: 'ready', page: { ...PAGE, announcements: { items: [] } } }}
        onRetry={() => {}}
      />,
    );
    expect(screen.getByText('Nenhum comunicado por aqui ainda.')).toBeOnTheScreen();
  });
});

describe('página do responsável: o token', () => {
  it('lê o token do fragmento e manda só ele para a busca', async () => {
    onWeb(`#${TOKEN}`);
    const fetchPage = jest.fn<Promise<GuardianPageLoad>, [string]>(async () => ({
      status: 'ready',
      page: PAGE,
    }));
    await render(
      <ThemeProvider>
        <HookProbe fetchPage={fetchPage} />
      </ThemeProvider>,
    );
    expect(await screen.findByRole('header', { name: 'Oi, Marta!' })).toBeOnTheScreen();
    expect(fetchPage).toHaveBeenCalledWith(TOKEN);
  });

  it('sem token no formato certo: link que não vale, sem buscar', async () => {
    onWeb('#curto');
    const fetchPage = jest.fn<Promise<GuardianPageLoad>, [string]>();
    await render(
      <ThemeProvider>
        <HookProbe fetchPage={fetchPage} />
      </ThemeProvider>,
    );
    expect(screen.getByText(GUARDIAN_PAGE_MESSAGES.invalid)).toBeOnTheScreen();
    expect(fetchPage).not.toHaveBeenCalled();
  });

  it('outro link na mesma aba busca de novo; "Tentar de novo" repete', async () => {
    const web = onWeb('#curto');
    const fetchPage = jest
      .fn<Promise<GuardianPageLoad>, [string]>()
      .mockResolvedValueOnce({ status: 'network' })
      .mockResolvedValueOnce({ status: 'ready', page: PAGE });
    await render(
      <ThemeProvider>
        <HookProbe fetchPage={fetchPage} />
      </ThemeProvider>,
    );
    await act(async () => web.changeHash(`#${TOKEN}`));
    expect(await screen.findByText(GUARDIAN_PAGE_MESSAGES.network)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByRole('header', { name: 'Oi, Marta!' })).toBeOnTheScreen();
    expect(fetchPage).toHaveBeenCalledTimes(2);
  });

  it('"Já pagou? Atualizar" busca de novo sem tirar a página da tela', async () => {
    onWeb(`#${TOKEN}`);
    let resolveSecond: (load: GuardianPageLoad) => void = () => undefined;
    const fetchPage = jest
      .fn<Promise<GuardianPageLoad>, [string]>()
      .mockResolvedValueOnce({ status: 'ready', page: PAGE })
      .mockImplementationOnce(() => new Promise((resolve) => (resolveSecond = resolve)));
    await render(
      <ThemeProvider>
        <HookProbe fetchPage={fetchPage} />
      </ThemeProvider>,
    );
    await fireEvent.press(await screen.findByRole('button', { name: 'Já pagou? Atualizar' }));
    expect(screen.getByRole('header', { name: 'Oi, Marta!' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Atualizando…' })).toBeOnTheScreen();
    await act(async () => resolveSecond({ status: 'ready', page: PAGE }));
    expect(await screen.findByRole('button', { name: 'Já pagou? Atualizar' })).toBeOnTheScreen();
    expect(fetchPage).toHaveBeenCalledTimes(2);
  });

  it('a rota abre sem login, sem a abertura do app, e o token vai no corpo, nunca no endereço', async () => {
    onWeb(`#${TOKEN}`);
    const fetchMock = jest.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => PAGE,
    }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    await renderApp('/responsavel');
    expect(await screen.findByRole('header', { name: 'Oi, Marta!' })).toBeOnTheScreen();
    expect(screen.queryByTestId('auth-loading')).toBeNull();
    expect(screen.queryByTestId('opening')).toBeNull();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toMatch(/\/guardian-page$/);
    expect(url).not.toContain(TOKEN);
    expect(init).toMatchObject({
      method: 'POST',
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
    });
    expect(JSON.parse(String(init.body))).toEqual({ token: TOKEN });
    // Nada vai ao Supabase: a página não usa o cliente.
    expect(supabaseMock.supabase.rpc).not.toHaveBeenCalled();
  });

  it('404 da API vira a frase do link que não vale', async () => {
    onWeb(`#${TOKEN}`);
    globalThis.fetch = jest.fn(async () => ({
      ok: false,
      status: 404,
      json: async () => ({ error: 'link_invalid' }),
    })) as unknown as typeof fetch;
    await renderApp('/responsavel');
    expect(await screen.findByText(GUARDIAN_PAGE_MESSAGES.invalid)).toBeOnTheScreen();
  });
});

describe('ficha do aluno: cartão da página do responsável', () => {
  const guardian = { id: 'resp-1', name: 'Marta Fictícia Souza', phone: '+5512999990000' };
  const school = { name: 'Escolinha Bola de Ouro', timezone: 'America/Sao_Paulo' };

  function fakeApi(overrides: Partial<GuardianLinkApi> = {}): jest.Mocked<GuardianLinkApi> {
    return {
      issueGuardianLink: jest.fn(async () => ({
        data: { url: `http://localhost:8081/responsavel#${TOKEN}`, expiresAt: PAGE.expiresAt },
        error: null,
      })),
      revokeGuardianLinks: jest.fn(async () => ({ data: { revoked: 2 }, error: null })),
      openUrl: jest.fn(async () => undefined),
      ...overrides,
    } as jest.Mocked<GuardianLinkApi>;
  }

  it('"Enviar link da página" cria o link e abre o WhatsApp do responsável com o texto aprovado', async () => {
    const api = fakeApi();
    await renderWithTheme(
      <GuardianPageCard
        guardian={guardian}
        childrenNames={['Ana Clara Souza', 'Bruno Souza']}
        school={school}
        api={api}
      />,
    );
    await fireEvent.press(
      screen.getByRole('button', { name: /Enviar link da página para Marta Fictícia Souza/ }),
    );
    await waitFor(() => expect(api.openUrl).toHaveBeenCalledTimes(1));
    expect(api.issueGuardianLink).toHaveBeenCalledWith('resp-1');
    const url = api.openUrl.mock.calls[0]![0];
    expect(url.startsWith('https://wa.me/5512999990000?text=')).toBe(true);
    expect(decodeURIComponent(url.split('?text=')[1]!)).toBe(
      'Oi, Marta! Aqui é da Escolinha Bola de Ouro. Pela página abaixo você acompanha as ' +
        'mensalidades, a presença e os comunicados de Ana e Bruno: ' +
        `http://localhost:8081/responsavel#${TOKEN} (vale até 17/12).`,
    );
    expect(screen.getByText(/Link criado/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Abrir o WhatsApp de novo' }));
    expect(api.openUrl).toHaveBeenCalledTimes(2);
  });

  it('erro ao criar: a frase, sem abrir o WhatsApp', async () => {
    const api = fakeApi({
      issueGuardianLink: jest.fn(async () => ({ data: null, error: 'Sem conexão.' })),
    });
    await renderWithTheme(
      <GuardianPageCard guardian={guardian} childrenNames={['Ana']} school={school} api={api} />,
    );
    await fireEvent.press(screen.getByRole('button', { name: /Enviar link da página/ }));
    expect(await screen.findByText('Sem conexão.')).toBeOnTheScreen();
    expect(api.openUrl).not.toHaveBeenCalled();
  });

  it('"Desativar links da página" pede confirmação antes', async () => {
    const api = fakeApi();
    await renderWithTheme(
      <GuardianPageCard guardian={guardian} childrenNames={['Ana']} school={school} api={api} />,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Desativar links da página' }));
    expect(screen.getByRole('header', { name: 'Desativar os links da página?' })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Cancelar' }));
    expect(api.revokeGuardianLinks).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole('button', { name: 'Desativar links da página' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Desativar links' }));
    expect(await screen.findByText(/Links desativados/)).toBeOnTheScreen();
    expect(api.revokeGuardianLinks).toHaveBeenCalledWith('resp-1');
  });
});

describe('ficha do aluno: quem vê o cartão', () => {
  const {
    mockReset,
    mockSession,
    mockSetSchool,
    mockSetSession,
    mockSetStudents,
    mockHideGuardians,
  } = supabaseMock;

  beforeEach(() => {
    mockReset();
    mockSetSession(mockSession());
  });

  it('dono: o cartão aparece', async () => {
    mockSetSchool({ id: 'escola-a', name: 'Escolinha Bola de Ouro' }, 'owner');
    mockSetStudents([{ id: 'pedro', name: 'Pedro Souza', classGroupIds: ['sub9'] }]);
    await renderApp('/alunos/pedro');
    expect(await screen.findByRole('header', { name: 'Página do responsável' })).toBeOnTheScreen();
  });

  it('treinador: sem o cartão', async () => {
    mockSetSchool({ id: 'escola-a', name: 'Escolinha Bola de Ouro' }, 'coach');
    mockSetStudents([{ id: 'pedro', name: 'Pedro Souza', classGroupIds: ['sub9'] }]);
    mockHideGuardians();
    await renderApp('/alunos/pedro');
    await screen.findByText(
      'Os dados do responsável aparecem só para o dono e os administradores.',
    );
    expect(screen.queryByRole('header', { name: 'Página do responsável' })).toBeNull();
  });
});
