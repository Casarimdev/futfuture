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
  it('celular: a Equipe saiu da barra de baixo e fica no fim do Início, com o voltar', async () => {
    const app = await renderApp('/inicio');
    const bar = await screen.findByTestId('bottom-nav');
    expect(within(bar).queryByText('Equipe')).toBeNull();
    await fireEvent.press(await screen.findByRole('button', { name: 'Equipe' }));
    expect(app.getPathname()).toBe('/equipe');
    expect(await screen.findByRole('header', { name: 'Equipe' })).toBeOnTheScreen();
    // No celular não é tela raiz: sem a barra, com o voltar para o Início.
    expect(screen.queryByTestId('bottom-nav')).not.toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Voltar' }));
    expect(app.getPathname()).toBe('/inicio');
  });

  it.each(['admin', 'coach'] as const)('%s: sem o botão Equipe no Início', async (role) => {
    setup(role);
    await renderApp('/inicio');
    await screen.findByRole('button', { name: 'Meus dados' });
    expect(screen.queryByRole('button', { name: 'Equipe' })).toBeNull();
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
    // Na linha do dono, só editar o próprio nome.
    expect(
      within(owner!)
        .getAllByRole('button')
        .map((b) => b.props.accessibilityLabel),
    ).toEqual(['Editar meu nome']);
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

describe('Equipe: nomes', () => {
  const LEO = {
    ...COACH_B,
    full_name: 'Leonardo Souza',
    nickname: 'Prof. Léo',
  };
  const CARLA = { ...ADMIN, full_name: 'Carla Mendes', nickname: null };

  it('apelido (ou nome) em destaque e o e-mail embaixo; sem nome, só o e-mail', async () => {
    mockSetTeamMembers([LEO, OWNER, COACH_A, CARLA]);
    await openTeamReady();
    const [, admin, coachA, coachB] = memberRows();
    expect(within(admin!).getByText('Carla Mendes')).toBeOnTheScreen();
    expect(within(admin!).getByText('carla@escolinha.test')).toBeOnTheScreen();
    expect(within(coachB!).getByText('Prof. Léo')).toBeOnTheScreen();
    expect(within(coachB!).getByText('bruno@escolinha.test')).toBeOnTheScreen();
    // Membro antigo, sem nome: o e-mail uma vez só.
    expect(within(coachA!).getAllByText('Ana@escolinha.test')).toHaveLength(1);
    expect(
      within(coachB!).getByRole('button', { name: 'Remover Prof. Léo da equipe' }),
    ).toBeOnTheScreen();
  });

  it('dentro do papel, ordena pelo nome mostrado', async () => {
    mockSetTeamMembers([
      { ...COACH_A, full_name: 'Zélia Prado', nickname: null },
      { ...COACH_B, full_name: 'Bruno Lima', nickname: 'Ângelo' },
      OWNER,
    ]);
    await openTeamReady();
    const titles = memberRows().map((row) => within(row).getAllByText(/./)[0]!.props.children);
    expect(titles).toEqual(['dono@escolinha.test', 'Ângelo', 'Zélia Prado']);
  });

  it('dono sem nome: aviso no topo leva a Meus dados', async () => {
    const app = await openTeamReady();
    const notice = screen.getByTestId('name-notice');
    expect(within(notice).getByText('Como você quer aparecer na equipe?')).toBeOnTheScreen();
    await fireEvent.press(within(notice).getByRole('button', { name: 'Informar meu nome' }));
    await waitFor(() => expect(app.getPathname()).toBe('/meus-dados'));
  });

  it('dono com nome: sem o aviso', async () => {
    mockSetTeamMembers([{ ...OWNER, full_name: 'Dono Fictício', nickname: null }, COACH_A]);
    await openTeamReady();
    expect(screen.queryByTestId('name-notice')).toBeNull();
  });

  it('o dono edita o nome de outra pessoa na janela e a lista mostra o novo', async () => {
    mockSetTeamMembers([OWNER, COACH_A]);
    await openTeamReady();
    await fireEvent.press(
      screen.getByRole('button', { name: 'Editar o nome de Ana@escolinha.test' }),
    );
    const dialog = await screen.findByTestId('name-dialog');
    await fireEvent.changeText(within(dialog).getByLabelText('Nome completo'), 'Ana');
    await fireEvent.press(within(dialog).getByRole('button', { name: 'Salvar' }));
    expect(within(dialog).getByText('Digite nome e sobrenome.')).toBeOnTheScreen();
    expect(rpcCalls('set_member_name')).toHaveLength(0);

    await fireEvent.changeText(within(dialog).getByLabelText('Nome completo'), ' Ana  Beatriz ');
    await fireEvent.changeText(within(dialog).getByLabelText('Apelido (opcional)'), 'Tia Ana');
    await fireEvent.press(within(dialog).getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(screen.queryByTestId('name-dialog')).toBeNull());
    expect(supabase.rpc).toHaveBeenCalledWith('set_member_name', {
      p_member_id: COACH_A.member_id,
      p_full_name: 'Ana Beatriz',
      p_nickname: 'Tia Ana',
    });
    expect(await screen.findByText('Tia Ana')).toBeOnTheScreen();
    expect(mockGetTeamMembers().find((m) => m.member_id === COACH_A.member_id)).toMatchObject({
      full_name: 'Ana Beatriz',
      nickname: 'Tia Ana',
    });
  });

  it('a janela abre com o nome atual', async () => {
    mockSetTeamMembers([OWNER, LEO]);
    await openTeamReady();
    await fireEvent.press(screen.getByRole('button', { name: 'Editar o nome de Prof. Léo' }));
    const dialog = await screen.findByTestId('name-dialog');
    expect(within(dialog).getByLabelText('Nome completo')).toHaveDisplayValue('Leonardo Souza');
    expect(within(dialog).getByLabelText('Apelido (opcional)')).toHaveDisplayValue('Prof. Léo');
  });

  it('o dono preenche o próprio nome e o aviso some', async () => {
    mockSetTeamMembers([OWNER, COACH_A]);
    await openTeamReady();
    await fireEvent.press(screen.getByRole('button', { name: 'Editar meu nome' }));
    const dialog = await screen.findByTestId('name-dialog');
    await fireEvent.changeText(within(dialog).getByLabelText('Nome completo'), 'Dono Fictício');
    await fireEvent.press(within(dialog).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByTestId('name-notice')).toBeNull());
    expect(screen.getByText('Dono Fictício')).toBeOnTheScreen();
  });

  it('erro do banco aparece na janela, sem fechar', async () => {
    mockSetTeamMembers([OWNER, COACH_A]);
    await openTeamReady();
    await fireEvent.press(
      screen.getByRole('button', { name: 'Editar o nome de Ana@escolinha.test' }),
    );
    const dialog = await screen.findByTestId('name-dialog');
    await fireEvent.changeText(within(dialog).getByLabelText('Nome completo'), 'Ana Beatriz');
    supabase.rpc.mockResolvedValueOnce({
      data: null,
      error: { message: '', details: '', hint: 'member_not_found', code: 'P0002' },
      status: 400,
    });
    await fireEvent.press(within(dialog).getByRole('button', { name: 'Salvar' }));
    expect(
      await within(dialog).findByText('Não encontramos essa pessoa na equipe. Atualize a lista.'),
    ).toBeOnTheScreen();
    expect(screen.getByTestId('name-dialog')).toBeOnTheScreen();
  });

  it('volta de Meus dados: a lista é lida de novo', async () => {
    await openTeamReady();
    const before = rpcCalls('list_school_members').length;
    await act(async () => router.push('/meus-dados'));
    await screen.findByTestId('my-data');
    await act(async () => router.back());
    await waitFor(() => expect(rpcCalls('list_school_members').length).toBeGreaterThan(before));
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
