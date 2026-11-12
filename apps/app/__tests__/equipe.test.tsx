import { router } from 'expo-router';
import { act, fireEvent, screen, waitFor, within } from 'expo-router/testing-library';
import { Linking, Share } from 'react-native';
import { useLayoutMode } from '../src/frame/useLayoutMode';
import { renderApp } from '../test/renderApp';
import { supabaseMock } from '../test/supabaseMock';

jest.mock('../src/lib/supabase');
jest.mock('../src/frame/useLayoutMode', () => ({ useLayoutMode: jest.fn(() => 'narrow') }));

const {
  mockFailTeam,
  mockGetInvites,
  mockGetTeamMembers,
  mockReset,
  mockSession,
  mockSetInvites,
  mockSetSchool,
  mockSetSession,
  mockSetTeamMembers,
  supabase,
} = supabaseMock;

const school = { id: 'escola-a', name: 'Escolinha Bola de Ouro', city: 'Taubaté' };

const OWNER = {
  member_id: 'm-dono',
  role: 'owner' as const,
  email: 'dono@escolinha.test',
  created_at: '2026-11-01T12:00:00Z',
  is_me: true,
};
const COACH_B = {
  member_id: 'm-bruno',
  role: 'coach' as const,
  email: 'bruno@escolinha.test',
  created_at: '2026-11-03T12:00:00Z',
  is_me: false,
};
const COACH_A = {
  member_id: 'm-ana',
  role: 'coach' as const,
  email: 'Ana@escolinha.test',
  created_at: '2026-11-04T12:00:00Z',
  is_me: false,
};
const ADMIN = {
  member_id: 'm-carla',
  role: 'admin' as const,
  email: 'carla@escolinha.test',
  created_at: '2026-11-02T12:00:00Z',
  is_me: false,
};

function setup(role: 'owner' | 'admin' | 'coach' = 'owner') {
  mockReset();
  mockSetSession(mockSession());
  mockSetSchool(school, role);
  mockSetTeamMembers([COACH_B, OWNER, COACH_A, ADMIN]);
}

beforeEach(() => setup());
afterEach(() => {
  jest.mocked(useLayoutMode).mockReturnValue('narrow');
  jest.restoreAllMocks();
});

async function openTeam() {
  const app = await renderApp('/inicio');
  await screen.findByTestId('screen-content');
  await act(async () => router.push('/equipe'));
  return app;
}

async function openTeamReady() {
  const app = await openTeam();
  await screen.findByTestId('team-members');
  return app;
}

function rpcCalls(fn: string) {
  return supabase.rpc.mock.calls.filter(([name]) => name === fn);
}

function memberRows() {
  return within(screen.getByTestId('team-members')).getAllByTestId('member-row');
}

describe('Equipe: quem vê', () => {
  it('o dono tem o item Equipe na barra de baixo e no menu lateral', async () => {
    await renderApp('/inicio');
    const bar = await screen.findByTestId('bottom-nav');
    expect(within(bar).getByText('Equipe')).toBeOnTheScreen();
  });

  it('menu lateral do dono', async () => {
    jest.mocked(useLayoutMode).mockReturnValue('wide');
    await renderApp('/inicio');
    const sidebar = await screen.findByTestId('sidebar');
    expect(within(sidebar).getByRole('menuitem', { name: 'Equipe' })).toBeEnabled();
  });

  it.each(['admin', 'coach'] as const)(
    '%s: sem o item e, por link direto, o aviso',
    async (role) => {
      setup(role);
      jest.mocked(useLayoutMode).mockReturnValue('wide');
      await openTeam();
      const notice = await screen.findByTestId('not-allowed');
      expect(
        within(notice).getByText(
          'Só o dono da escola pode ver e mudar a equipe. Se precisar, fale com o dono.',
        ),
      ).toBeOnTheScreen();
      expect(
        within(notice).getByRole('button', { name: 'Voltar para o início' }),
      ).toBeOnTheScreen();
      const sidebar = screen.getByTestId('sidebar');
      expect(within(sidebar).queryByRole('menuitem', { name: 'Equipe' })).toBeNull();
      // A tela de verdade nem montou: nada da equipe foi pedido.
      expect(rpcCalls('list_school_members')).toHaveLength(0);
      expect(supabase.from.mock.calls.some(([table]) => table === 'school_invites')).toBe(false);
    },
  );
});

describe('Equipe: lista', () => {
  it('dono, administradores e treinadores; dentro do papel, por e-mail', async () => {
    await openTeamReady();
    expect(
      memberRows().map((row) => within(row).getByText(/@escolinha\.test$/).props.children),
    ).toEqual([
      'dono@escolinha.test',
      'carla@escolinha.test',
      'Ana@escolinha.test',
      'bruno@escolinha.test',
    ]);
    const [owner, admin] = memberRows();
    expect(within(owner!).getByText('Dono')).toBeOnTheScreen();
    expect(within(owner!).getByText('Você')).toBeOnTheScreen();
    expect(within(admin!).getByText('Administrador')).toBeOnTheScreen();
  });

  it('a linha do dono não tem trocar nem remover; as outras têm', async () => {
    await openTeamReady();
    const [owner, admin, coach] = memberRows();
    expect(within(owner!).queryAllByRole('button')).toHaveLength(0);
    expect(
      within(admin!).getByRole('button', {
        name: 'Mudar a função de carla@escolinha.test para treinador',
      }),
    ).toBeOnTheScreen();
    expect(
      within(coach!).getByRole('button', {
        name: 'Mudar a função de Ana@escolinha.test para administrador',
      }),
    ).toBeOnTheScreen();
    expect(
      within(coach!).getByRole('button', { name: 'Remover Ana@escolinha.test da equipe' }),
    ).toBeOnTheScreen();
  });

  it('sem internet: diz o que houve e tenta de novo', async () => {
    mockFailTeam();
    await openTeam();
    expect(await screen.findByText(/Confira sua internet/)).toBeOnTheScreen();
    mockFailTeam(false);
    await fireEvent.press(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByTestId('team-members')).toBeOnTheScreen();
  });
});

describe('Equipe: trocar papel e remover', () => {
  it('trocar papel pede confirmação com o e-mail e grava', async () => {
    await openTeamReady();
    await fireEvent.press(
      screen.getByRole('button', {
        name: 'Mudar a função de Ana@escolinha.test para administrador',
      }),
    );
    expect(
      screen.getByText('Mudar a função de Ana@escolinha.test para administrador?'),
    ).toBeOnTheScreen();
    // Ainda não gravou.
    expect(mockGetTeamMembers().find((m) => m.member_id === 'm-ana')?.role).toBe('coach');

    await fireEvent.press(screen.getByRole('button', { name: 'Mudar para administrador' }));
    await waitFor(() =>
      expect(mockGetTeamMembers().find((m) => m.member_id === 'm-ana')?.role).toBe('admin'),
    );
    // A lista recarrega: Ana sobe para os administradores, por e-mail.
    await waitFor(() =>
      expect(
        memberRows().map((row) => within(row).getByText(/@escolinha\.test$/).props.children),
      ).toEqual([
        'dono@escolinha.test',
        'Ana@escolinha.test',
        'carla@escolinha.test',
        'bruno@escolinha.test',
      ]),
    );
  });

  it('cancelar a confirmação não muda nada', async () => {
    await openTeamReady();
    await fireEvent.press(
      screen.getByRole('button', { name: 'Remover bruno@escolinha.test da equipe' }),
    );
    expect(screen.getByText('Remover bruno@escolinha.test da equipe?')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByText('Remover bruno@escolinha.test da equipe?')).toBeNull();
    expect(mockGetTeamMembers()).toHaveLength(4);
  });

  it('remover pede confirmação com o e-mail e tira da lista', async () => {
    await openTeamReady();
    await fireEvent.press(
      screen.getByRole('button', { name: 'Remover bruno@escolinha.test da equipe' }),
    );
    expect(
      screen.getByText(
        'A pessoa perde o acesso à escola na hora. Para voltar, precisa de um convite novo.',
      ),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Remover da equipe' }));
    await waitFor(() => expect(screen.queryByText('bruno@escolinha.test')).toBeNull());
    expect(mockGetTeamMembers().map((m) => m.member_id)).not.toContain('m-bruno');
  });
});

describe('Equipe: convite', () => {
  async function createInvite(role: 'Treinador' | 'Administrador' = 'Treinador') {
    await fireEvent.press(screen.getByRole('button', { name: 'Convidar pessoa' }));
    const panel = screen.getByTestId('invite-panel');
    if (role === 'Administrador') {
      await fireEvent.press(within(panel).getByRole('radio', { name: /^Administrador/ }));
    }
    await fireEvent.press(within(panel).getByRole('button', { name: 'Criar link do convite' }));
    await screen.findByText('Convite pronto');
  }

  it('treinador já vem marcado; com o convite aberto, o botão do topo some', async () => {
    await openTeamReady();
    await fireEvent.press(screen.getByRole('button', { name: 'Convidar pessoa' }));
    const panel = screen.getByTestId('invite-panel');
    expect(within(panel).getByRole('radio', { name: /^Treinador/ })).toBeChecked();
    expect(screen.queryByRole('button', { name: 'Convidar pessoa' })).toBeNull();
  });

  it('cria o link, mostra uma vez e lista o convite pendente', async () => {
    await openTeamReady();
    await createInvite('Administrador');
    const [invite] = mockGetInvites();
    expect(invite?.role).toBe('admin');
    expect(screen.getByTestId('invite-link').props.children).toContain(`/convite/${invite!.token}`);
    const pending = await screen.findByTestId('team-invites');
    expect(within(pending).getByText('Administrador')).toBeOnTheScreen();
  });

  it('WhatsApp com o texto aprovado e a validade', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await openTeamReady();
    await createInvite();
    const [invite] = mockGetInvites();
    await fireEvent.press(screen.getByRole('button', { name: 'Mandar pelo WhatsApp' }));
    const url = String(open.mock.calls[0]?.[0]);
    expect(url.startsWith('https://wa.me/?text=')).toBe(true);
    const text = decodeURIComponent(url.slice('https://wa.me/?text='.length));
    expect(text).toMatch(
      /^Oi! A Escolinha Bola de Ouro convidou você para a equipe no FUTFuture, na função de treinador\. Para entrar, abra o link: \S+ \(vale até \d{2}\/\d{2}\)\.$/,
    );
    expect(text).toContain(`/convite/${invite!.token}`);
  });

  it('WhatsApp que não abre: diz o que fazer', async () => {
    jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('sem app'));
    await openTeamReady();
    await createInvite();
    await fireEvent.press(screen.getByRole('button', { name: 'Mandar pelo WhatsApp' }));
    expect(
      await screen.findByText(
        'Não deu para abrir o WhatsApp. Confira se ele está instalado ou copie o link.',
      ),
    ).toBeOnTheScreen();
  });

  it('no celular, Compartilhar abre o compartilhar do sistema com a mensagem', async () => {
    const share = jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: 'sharedAction', activityType: undefined });
    await openTeamReady();
    await createInvite();
    await fireEvent.press(screen.getByRole('button', { name: 'Compartilhar' }));
    expect(share).toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringContaining('convidou você para a equipe') }),
    );
  });

  it('"Pronto" tira o link da tela e o botão do topo volta', async () => {
    await openTeamReady();
    await createInvite();
    await fireEvent.press(screen.getByRole('button', { name: 'Pronto' }));
    expect(screen.queryByTestId('invite-link')).toBeNull();
    expect(screen.getByRole('button', { name: 'Convidar pessoa' })).toBeOnTheScreen();
  });

  it('sair da tela e voltar: o link sumiu (só o convite pendente fica)', async () => {
    await openTeamReady();
    await createInvite();
    // Outra tela por cima (a Equipe continua montada embaixo) e volta.
    await act(async () => router.push('/alunos/novo'));
    await screen.findByRole('header', { name: 'Novo aluno' });
    await act(async () => router.back());
    await screen.findByTestId('team-invites');
    expect(screen.queryByTestId('invite-link')).toBeNull();
    expect(screen.queryByText('Convite pronto')).toBeNull();
  });

  it('cancelar um convite pendente', async () => {
    mockSetInvites([
      {
        id: 'convite-velho',
        school_id: 'escola-a',
        role: 'coach',
        created_at: new Date(Date.now() - 86_400_000).toISOString(),
        expires_at: new Date(Date.now() + 6 * 86_400_000).toISOString(),
        accepted_at: null,
        revoked_at: null,
        token: 'x'.repeat(43),
      },
    ]);
    await openTeamReady();
    const pending = await screen.findByTestId('team-invites');
    await fireEvent.press(
      within(pending).getByRole('button', {
        name: /^Cancelar o convite de treinador que vale até/,
      }),
    );
    // Pede confirmação; "Manter convite" não cancela.
    expect(screen.getByText('Cancelar este convite?')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Manter convite' }));
    expect(mockGetInvites()[0]?.revoked_at).toBeNull();
    await fireEvent.press(
      within(pending).getByRole('button', {
        name: /^Cancelar o convite de treinador que vale até/,
      }),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Cancelar convite' }));
    await waitFor(() => expect(screen.queryByTestId('team-invites')).toBeNull());
    expect(mockGetInvites()[0]?.revoked_at).not.toBeNull();
  });

  it('convites pendentes do mais novo para o mais antigo; vencidos não aparecem', async () => {
    const day = 86_400_000;
    const invite = (id: string, role: 'admin' | 'coach', ageDays: number) => ({
      id,
      school_id: 'escola-a',
      role,
      created_at: new Date(Date.now() - ageDays * day).toISOString(),
      expires_at: new Date(Date.now() + (7 - ageDays) * day).toISOString(),
      accepted_at: null,
      revoked_at: null,
      token: id.padEnd(43, 'x'),
    });
    mockSetInvites([invite('a', 'coach', 5), invite('b', 'admin', 1), invite('c', 'coach', 9)]);
    await openTeamReady();
    const rows = within(await screen.findByTestId('team-invites')).getAllByTestId('invite-row');
    expect(
      rows.map((row) => within(row).getByText(/^(Treinador|Administrador)$/).props.children),
    ).toEqual(['Administrador', 'Treinador']);
  });

  it('limite de convites: a frase do banco', async () => {
    const day = 86_400_000;
    mockSetInvites(
      Array.from({ length: 20 }, (_, index) => ({
        id: `p${index}`,
        school_id: 'escola-a',
        role: 'coach' as const,
        created_at: new Date(Date.now() - day).toISOString(),
        expires_at: new Date(Date.now() + day).toISOString(),
        accepted_at: null,
        revoked_at: null,
        token: `p${index}`.padEnd(43, 'x'),
      })),
    );
    await openTeamReady();
    await fireEvent.press(screen.getByRole('button', { name: 'Convidar pessoa' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Criar link do convite' }));
    expect(
      await screen.findByText(
        'A escola já tem 20 convites esperando resposta. Cancele algum antes de criar outro.',
      ),
    ).toBeOnTheScreen();
    expect(screen.queryByTestId('invite-link')).toBeNull();
  });
});
