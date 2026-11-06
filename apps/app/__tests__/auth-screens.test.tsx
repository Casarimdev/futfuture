import { PASSWORD_RESET_SENT_MESSAGE, PASSWORD_RULE_MESSAGE } from '@futfuture/shared';
import { act, fireEvent, screen, waitFor } from 'expo-router/testing-library';
import { StyleSheet } from 'react-native';
import { createTheme } from '../src/theme';
import { renderApp } from '../test/renderApp';
import { supabaseMock } from '../test/supabaseMock';

jest.mock('../src/lib/supabase');

const { supabase, mockReset, mockSession, mockSetSchool, mockSetSession } = supabaseMock;

function authError(code: string, status = 400) {
  return { name: 'AuthApiError', code, status, message: code };
}

beforeEach(() => {
  mockReset();
});

async function fill(label: string, value: string) {
  await fireEvent.changeText(await screen.findByLabelText(label), value);
}

async function press(label: string) {
  await fireEvent.press(screen.getByRole('button', { name: label }));
}

describe('Entrar', () => {
  it('mostra o que falta sem chamar o servidor', async () => {
    await renderApp('/entrar');
    await screen.findByLabelText('Senha');

    await press('Entrar');

    expect(screen.getByText('Digite seu e-mail.')).toBeOnTheScreen();
    expect(screen.getByText('Digite sua senha.')).toBeOnTheScreen();
    expect(supabase.auth.signInWithPassword).not.toHaveBeenCalled();
  });

  it('entra com e-mail e senha', async () => {
    mockSetSchool({ id: 'escola-a', name: 'Escolinha Bola de Ouro' });
    supabase.auth.signInWithPassword.mockImplementationOnce(async () => {
      mockSetSession(mockSession());
      return { data: {}, error: null };
    });
    const app = await renderApp('/entrar');

    await fill('E-mail', ' Dono@Escolinha.test ');
    await fill('Senha', 'bola-1234');
    await press('Entrar');

    expect(supabase.auth.signInWithPassword).toHaveBeenCalledWith({
      email: 'dono@escolinha.test',
      password: 'bola-1234',
    });
    // O início abre com os dados da escola (os treinos de hoje só aparecem com ela carregada).
    expect(await screen.findByRole('header', { name: 'Treinos de hoje' })).toBeOnTheScreen();
    expect(app.getPathname()).toBe('/inicio');
  });

  it('traduz senha errada', async () => {
    supabase.auth.signInWithPassword.mockResolvedValueOnce({
      data: {},
      error: authError('invalid_credentials'),
    } as never);
    await renderApp('/entrar');

    await fill('E-mail', 'dono@escolinha.test');
    await fill('Senha', 'errada');
    await press('Entrar');

    expect(
      await screen.findByText('E-mail ou senha não conferem. Confira e tente de novo.'),
    ).toBeOnTheScreen();
  });

  it('leva para criar conta', async () => {
    const app = await renderApp('/entrar');
    await screen.findByLabelText('Senha');

    await press('Criar conta');

    await waitFor(() => expect(app.getPathname()).toBe('/criar-conta'));
  });
});

describe('Criar conta', () => {
  it('mostra a regra da senha embaixo do campo', async () => {
    await renderApp('/criar-conta');

    expect(await screen.findByText(PASSWORD_RULE_MESSAGE)).toBeOnTheScreen();
  });

  it.each(['1234', 'senhasemnumero'])(
    'recusa a senha %j sem chamar o servidor',
    async (password) => {
      await renderApp('/criar-conta');

      await fill('E-mail', 'dono@escolinha.test');
      await fill('Senha', password);
      await press('Criar conta');

      // Vira erro (em vermelho) no lugar da dica, com o mesmo texto.
      expect(screen.getAllByText(PASSWORD_RULE_MESSAGE)).toHaveLength(1);
      const message = screen.getByText(PASSWORD_RULE_MESSAGE);
      expect(StyleSheet.flatten(message.props.style).color).toBe(createTheme().colors.danger);
      expect(supabase.auth.signUp).not.toHaveBeenCalled();
    },
  );

  it('senha fraca recusada pelo Supabase mostra a mesma regra', async () => {
    supabase.auth.signUp.mockResolvedValueOnce({
      data: { session: null, user: null },
      error: authError('weak_password', 422),
    } as never);
    await renderApp('/criar-conta');

    await fill('E-mail', 'dono@escolinha.test');
    await fill('Senha', 'bola1234');
    await press('Criar conta');

    // Dica do campo + mensagem do formulário.
    expect(await screen.findAllByText(PASSWORD_RULE_MESSAGE)).toHaveLength(2);
  });

  it('com a confirmação desligada, cria e vai para o onboarding', async () => {
    supabase.auth.signUp.mockImplementationOnce(async () => {
      const session = mockSession();
      mockSetSession(session);
      return { data: { session, user: session.user }, error: null };
    });
    const app = await renderApp('/criar-conta');

    await fill('E-mail', 'dono@escolinha.test');
    await fill('Senha', 'bola-1234');
    await press('Criar conta');

    expect(await screen.findByText('Vamos criar sua escola')).toBeOnTheScreen();
    expect(app.getPathname()).toBe('/onboarding');
  });

  it('com a confirmação ligada, pede o código e entra com ele', async () => {
    supabase.auth.signUp.mockResolvedValueOnce({
      data: { session: null, user: null },
      error: null,
    } as never);
    supabase.auth.verifyOtp.mockImplementationOnce(async () => {
      mockSetSession(mockSession());
      return { data: {}, error: null };
    });
    const app = await renderApp('/criar-conta');

    await fill('E-mail', 'dono@escolinha.test');
    await fill('Senha', 'bola-1234');
    await press('Criar conta');

    expect(await screen.findByText('Confirme seu e-mail')).toBeOnTheScreen();
    expect(app.getPathname()).toBe('/confirmar-email');

    await fill('Código', '123 456');
    await press('Confirmar e-mail');

    expect(supabase.auth.verifyOtp).toHaveBeenCalledWith({
      email: 'dono@escolinha.test',
      token: '123456',
      type: 'email',
    });
    expect(await screen.findByText('Vamos criar sua escola')).toBeOnTheScreen();
  });
});

describe('Esqueci a senha', () => {
  async function requestCode(email: string) {
    await fill('E-mail', email);
    await press('Enviar código');
  }

  async function sentMessageAfterRequest(email: string): Promise<string> {
    await renderApp('/esqueci-a-senha');
    await requestCode(email);
    const message = await screen.findByText(PASSWORD_RESET_SENT_MESSAGE);
    expect(screen.getByLabelText('Código')).toBeOnTheScreen();
    return String(message.props.children);
  }

  it('mostra a mesma mensagem com e sem conta para o e-mail', async () => {
    // Com conta: o Supabase responde OK.
    const withAccount = await sentMessageAfterRequest('dono@escolinha.test');
    await act(async () => screen.unmount());

    // Sem conta: mesmo se o servidor devolver um erro, a tela é a mesma.
    mockReset();
    supabase.auth.resetPasswordForEmail.mockResolvedValueOnce({
      data: null,
      error: authError('user_not_found', 404),
    } as never);
    const withoutAccount = await sentMessageAfterRequest('ninguem@escolinha.test');

    expect(withoutAccount).toBe(withAccount);
  });

  it('avisa quando o limite de e-mails estoura', async () => {
    supabase.auth.resetPasswordForEmail.mockResolvedValueOnce({
      data: null,
      error: authError('over_email_send_rate_limit', 429),
    } as never);
    await renderApp('/esqueci-a-senha');
    await requestCode('dono@escolinha.test');

    expect(await screen.findByText(/Espere alguns minutos/)).toBeOnTheScreen();
    expect(screen.queryByLabelText('Código')).toBeNull();
  });

  it('com o código certo, salva a senha nova e entra', async () => {
    mockSetSchool({ id: 'escola-a', name: 'Escolinha Bola de Ouro' });
    supabase.auth.verifyOtp.mockImplementationOnce(async () => {
      mockSetSession(mockSession());
      return { data: {}, error: null };
    });
    const app = await renderApp('/esqueci-a-senha');
    await requestCode('dono@escolinha.test');
    // Passo 2: a regra da senha aparece embaixo do campo.
    expect(await screen.findByText(PASSWORD_RULE_MESSAGE)).toBeOnTheScreen();

    await fill('Código', '654321');
    await fill('Senha nova', 'nova-senha-1');
    await press('Salvar senha nova');

    expect(supabase.auth.verifyOtp).toHaveBeenCalledWith({
      email: 'dono@escolinha.test',
      token: '654321',
      type: 'recovery',
    });
    expect(supabase.auth.updateUser).toHaveBeenCalledWith({ password: 'nova-senha-1' });
    // O início abre com os dados da escola (os treinos de hoje só aparecem com ela carregada).
    expect(await screen.findByRole('header', { name: 'Treinos de hoje' })).toBeOnTheScreen();
    expect(app.getPathname()).toBe('/inicio');
  });

  it('se a senha nova for recusada, fica na tela e não pede o código de novo', async () => {
    supabase.auth.verifyOtp.mockImplementationOnce(async () => {
      mockSetSession(mockSession());
      return { data: {}, error: null };
    });
    supabase.auth.updateUser.mockResolvedValueOnce({
      data: {},
      error: authError('same_password', 422),
    } as never);
    const app = await renderApp('/esqueci-a-senha');
    await requestCode('dono@escolinha.test');

    await fill('Código', '654321');
    await fill('Senha nova', 'mesma-senha-1');
    await press('Salvar senha nova');

    expect(
      await screen.findByText('A nova senha precisa ser diferente da anterior.'),
    ).toBeOnTheScreen();
    expect(app.getPathname()).toBe('/esqueci-a-senha');
    expect(screen.queryByLabelText('Código')).toBeNull();
  });
});

describe('Início', () => {
  beforeEach(() => {
    mockSetSession(mockSession());
    mockSetSchool({ id: 'escola-a', name: 'Escolinha Bola de Ouro' });
  });

  it('em desenvolvimento, tem o atalho para o catálogo de componentes', async () => {
    const app = await renderApp('/inicio');

    await fireEvent.press(await screen.findByRole('button', { name: 'Catálogo de componentes' }));

    await waitFor(() => expect(app.getPathname()).toBe('/dev/componentes'));
  });

  it('Sair volta para a tela de entrar', async () => {
    const app = await renderApp('/inicio');

    await fireEvent.press(await screen.findByRole('button', { name: 'Sair' }));

    expect(supabase.auth.signOut).toHaveBeenCalled();
    expect(await screen.findByLabelText('Senha')).toBeOnTheScreen();
    expect(app.getPathname()).toBe('/entrar');
  });
});
