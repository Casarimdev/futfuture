import { router } from 'expo-router';
import { act, fireEvent, screen, waitFor } from 'expo-router/testing-library';
import { clearPendingHref } from '../src/lib/pendingHref';
import { renderApp } from '../test/renderApp';
import { supabaseMock } from '../test/supabaseMock';

jest.mock('../src/lib/supabase');

const {
  mockFailTeam,
  mockGetInvites,
  mockGetSelfMember,
  mockReset,
  mockSession,
  mockSetInvites,
  mockSetSchool,
  mockSetSession,
  supabase,
} = supabaseMock;

const TOKEN = 'ConviteDeTesteSoParaOsTestes_0123456789abcd';
const DAY = 86_400_000;

function invite(overrides: Partial<ReturnType<typeof baseInvite>> = {}) {
  return { ...baseInvite(), ...overrides };
}

function baseInvite() {
  return {
    id: 'convite-1',
    school_id: 'escola-a',
    role: 'coach' as 'admin' | 'coach',
    created_at: new Date(Date.now() - DAY).toISOString(),
    expires_at: new Date(Date.now() + 6 * DAY).toISOString(),
    accepted_at: null as string | null,
    revoked_at: null as string | null,
    token: TOKEN,
    school_name: 'Escolinha Bola de Ouro',
  };
}

beforeEach(() => {
  mockReset();
  // O endereço pedido fica na memória do módulo: um teste não herda o do outro.
  clearPendingHref();
  mockSetInvites([invite()]);
});

afterEach(() => jest.restoreAllMocks());

/** Preenche o nome (e o apelido) na tela do convite. */
async function fillNames(fullName = 'Leonardo Souza', nickname = '') {
  await fireEvent.changeText(screen.getByLabelText('Nome completo'), fullName);
  await fireEvent.changeText(screen.getByLabelText('Apelido (opcional)'), nickname);
}

/** Logado sem escola (a conta nova do treinador). */
function signedInWithoutSchool() {
  mockSetSession(mockSession('treinador@escolinha.test'));
  mockSetSchool(null);
}

describe('convite: sem login', () => {
  it('explica e oferece criar conta ou entrar, sem chamar o banco', async () => {
    await renderApp(`/convite/${TOKEN}`);
    expect(await screen.findByRole('header', { name: 'Convite para a equipe' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Criar conta' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Já tenho conta' })).toBeOnTheScreen();
    expect(supabase.rpc).not.toHaveBeenCalled();
  });

  it('entra, volta para o convite (e não para o onboarding), aceita e cai na chamada', async () => {
    supabase.auth.signInWithPassword.mockImplementationOnce(async () => {
      signedInWithoutSchool();
      return { data: {}, error: null };
    });
    const app = await renderApp(`/convite/${TOKEN}`);
    await fireEvent.press(await screen.findByRole('button', { name: 'Já tenho conta' }));
    expect(app.getPathname()).toBe('/entrar');

    await fireEvent.changeText(screen.getByLabelText('E-mail'), 'treinador@escolinha.test');
    await fireEvent.changeText(screen.getByLabelText('Senha'), 'bola-1234');
    await fireEvent.press(screen.getByRole('button', { name: 'Entrar' }));

    expect(await screen.findByRole('header', { name: 'Entrar na equipe' })).toBeOnTheScreen();
    expect(app.getPathname()).toBe(`/convite/${TOKEN}`);
    expect(
      screen.getByText(
        'A Escolinha Bola de Ouro convidou você para a equipe no FUTFuture, na função de treinador.',
      ),
    ).toBeOnTheScreen();
    expect(screen.getByText(/Você vai entrar com treinador@escolinha\.test\./)).toBeOnTheScreen();

    await fillNames('  Leonardo   Souza ', ' Prof. Léo ');
    await fireEvent.press(screen.getByRole('button', { name: 'Entrar na equipe' }));
    await waitFor(() => expect(app.getPathname()).toBe('/chamada'));
    expect(supabase.rpc).toHaveBeenCalledWith('accept_school_invite', {
      p_token: TOKEN,
      p_full_name: 'Leonardo Souza',
      p_nickname: 'Prof. Léo',
    });
    expect(mockGetSelfMember()).toMatchObject({
      full_name: 'Leonardo Souza',
      nickname: 'Prof. Léo',
    });
    // Trocou o endereço (não empilhou): voltar não leva de novo ao convite.
    await act(async () => {
      if (router.canGoBack()) router.back();
    });
    expect(app.getPathname()).not.toContain('/convite/');
    expect(mockGetInvites()[0]?.accepted_at).not.toBeNull();
  });

  it('criar conta: a tela "confirme seu e-mail" avisa para abrir o link de novo', async () => {
    const app = await renderApp(`/convite/${TOKEN}`);
    await fireEvent.press(await screen.findByRole('button', { name: 'Criar conta' }));
    expect(app.getPathname()).toBe('/criar-conta');
    await act(async () =>
      router.push({ pathname: '/confirmar-email', params: { email: 'novo@escolinha.test' } }),
    );
    expect(
      await screen.findByText(
        'Se fechar esta tela antes de confirmar, abra o link do convite de novo.',
      ),
    ).toBeOnTheScreen();
  });

  it('sem convite pendente, "confirme seu e-mail" não fala de convite', async () => {
    await renderApp('/confirmar-email?email=dono@escolinha.test');
    await screen.findByRole('header', { name: 'Confirme seu e-mail' });
    expect(screen.queryByText(/link do convite/)).toBeNull();
  });
});

describe('convite: logado', () => {
  it('convite de administrador leva ao início', async () => {
    mockSetInvites([invite({ role: 'admin' })]);
    signedInWithoutSchool();
    const app = await renderApp(`/convite/${TOKEN}`);
    await screen.findByText(/na função de administrador\./);
    await fillNames();
    await fireEvent.press(screen.getByRole('button', { name: 'Entrar na equipe' }));
    await waitFor(() => expect(app.getPathname()).toBe('/inicio'));
  });

  it('pede nome e sobrenome antes de entrar, sem gastar o convite', async () => {
    signedInWithoutSchool();
    await renderApp(`/convite/${TOKEN}`);
    await screen.findByRole('header', { name: 'Entrar na equipe' });

    await fireEvent.press(screen.getByRole('button', { name: 'Entrar na equipe' }));
    expect(screen.getByText('Digite o nome completo.')).toBeOnTheScreen();

    await fillNames(' Léo ');
    await fireEvent.press(screen.getByRole('button', { name: 'Entrar na equipe' }));
    expect(screen.getByText('Digite nome e sobrenome.')).toBeOnTheScreen();

    await fillNames('Leonardo Souza', 'x'.repeat(31));
    await fireEvent.press(screen.getByRole('button', { name: 'Entrar na equipe' }));
    expect(screen.getByText('O apelido pode ter até 30 letras.')).toBeOnTheScreen();

    expect(supabase.rpc).not.toHaveBeenCalledWith('accept_school_invite', expect.anything());
    expect(mockGetInvites()[0]?.accepted_at).toBeNull();
  });

  it('apelido em branco vai como null', async () => {
    signedInWithoutSchool();
    await renderApp(`/convite/${TOKEN}`);
    await screen.findByRole('header', { name: 'Entrar na equipe' });
    await fillNames('Leonardo Souza', '   ');
    await fireEvent.press(screen.getByRole('button', { name: 'Entrar na equipe' }));
    await waitFor(() =>
      expect(supabase.rpc).toHaveBeenCalledWith(
        'accept_school_invite',
        expect.objectContaining({ p_full_name: 'Leonardo Souza', p_nickname: null }),
      ),
    );
  });

  it('se o banco recusa o nome, o erro aparece no campo e o convite continua na tela', async () => {
    signedInWithoutSchool();
    await renderApp(`/convite/${TOKEN}`);
    await screen.findByRole('header', { name: 'Entrar na equipe' });
    await fillNames();
    supabase.rpc.mockResolvedValueOnce({
      data: null,
      error: { message: '', details: '', hint: 'member_full_name_short', code: '22023' },
      status: 400,
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Entrar na equipe' }));
    expect(await screen.findByText('Digite nome e sobrenome.')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Entrar na equipe' })).toBeOnTheScreen();
    expect(screen.getByLabelText('Nome completo')).toHaveDisplayValue('Leonardo Souza');
  });

  it.each([
    [
      'vencido',
      { expires_at: new Date(Date.now() - DAY).toISOString() },
      'Este convite venceu. Peça um novo ao dono da escola.',
    ],
    [
      'usado',
      { accepted_at: new Date().toISOString() },
      'Este convite já foi usado. Peça um novo ao dono da escola.',
    ],
    [
      'cancelado',
      { revoked_at: new Date().toISOString() },
      'Este convite foi cancelado. Peça um novo ao dono da escola.',
    ],
    [
      'de outro token',
      { token: 'OutroTokenQueNaoEhOdoLink_0123456789abcdefg' },
      'Não encontramos esse convite. Confira se o link veio inteiro ou peça um novo.',
    ],
  ])('convite %s é recusado, sem "Entrar na equipe"', async (_name, overrides, message) => {
    mockSetInvites([invite(overrides)]);
    signedInWithoutSchool();
    await renderApp(`/convite/${TOKEN}`);
    expect(await screen.findByText(message)).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Entrar na equipe' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Tentar de novo' })).toBeNull();
  });

  it('link cortado: nem chama o banco', async () => {
    signedInWithoutSchool();
    await renderApp(`/convite/${TOKEN.slice(0, 20)}`);
    expect(await screen.findByRole('header', { name: 'Convite não encontrado' })).toBeOnTheScreen();
    expect(supabase.rpc).not.toHaveBeenCalled();
  });

  it('conta que já é de outra escola: explica e oferece sair', async () => {
    mockSetSession(mockSession());
    mockSetSchool({ id: 'escola-b', name: 'Outra Escolinha' });
    await renderApp(`/convite/${TOKEN}`);
    expect(await screen.findByText(/Esta conta já faz parte de outra escola/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Sair e usar outra conta' }));
    expect(await screen.findByRole('header', { name: 'Convite para a equipe' })).toBeOnTheScreen();
  });

  it('quem já é da equipe: "Você já está na equipe" e ir para o início', async () => {
    mockSetSession(mockSession());
    mockSetSchool({ id: 'escola-a', name: 'Escolinha Bola de Ouro' }, 'coach');
    const app = await renderApp(`/convite/${TOKEN}`);
    expect(await screen.findByRole('header', { name: 'Você já está na equipe' })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Ir para o início' }));
    await waitFor(() => expect(app.getPathname()).toBe('/inicio'));
  });

  it('sem internet: tenta de novo', async () => {
    signedInWithoutSchool();
    mockFailTeam();
    await renderApp(`/convite/${TOKEN}`);
    expect(await screen.findByText(/Confira sua internet/)).toBeOnTheScreen();
    mockFailTeam(false);
    await fireEvent.press(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByRole('button', { name: 'Entrar na equipe' })).toBeOnTheScreen();
  });

  it('o token não vai para o texto da tela nem para erros', async () => {
    mockSetInvites([invite({ expires_at: new Date(Date.now() - DAY).toISOString() })]);
    signedInWithoutSchool();
    await renderApp(`/convite/${TOKEN}`);
    await screen.findByText(/venceu/);
    expect(screen.queryByText(new RegExp(TOKEN))).toBeNull();
  });
});

describe('convite: navegação das telas de entrada', () => {
  it('de "Criar conta", "Já tenho conta" ainda leva para Entrar', async () => {
    const app = await renderApp(`/convite/${TOKEN}`);
    await fireEvent.press(await screen.findByRole('button', { name: 'Criar conta' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Já tenho conta' }));
    await waitFor(() => expect(app.getPathname()).toBe('/entrar'));
  });
});
