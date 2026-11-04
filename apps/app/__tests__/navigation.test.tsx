import { act, fireEvent, screen } from 'expo-router/testing-library';
import { supabaseMock } from '../test/supabaseMock';
import { renderApp } from '../test/renderApp';

jest.mock('../src/lib/supabase');

const { mockFailSchoolCheck, mockReset, mockSession, mockSetSchool, mockSetSession } = supabaseMock;

const schoolA = { id: 'escola-a', name: 'Escolinha Bola de Ouro' };

beforeEach(() => {
  mockReset();
});

describe('para onde o app leva', () => {
  it('sem sessão → tela de entrar', async () => {
    const app = await renderApp('/');

    expect(await screen.findByLabelText('Senha')).toBeOnTheScreen();
    expect(app.getPathname()).toBe('/entrar');
  });

  it('logado sem escola → onboarding', async () => {
    mockSetSession(mockSession());
    const app = await renderApp('/');

    expect(await screen.findByText('Vamos criar sua escola')).toBeOnTheScreen();
    expect(app.getPathname()).toBe('/onboarding');
  });

  it('logado com escola → início', async () => {
    mockSetSession(mockSession());
    mockSetSchool(schoolA);
    const app = await renderApp('/entrar');

    expect(await screen.findByText('Escolinha Bola de Ouro')).toBeOnTheScreen();
    expect(app.getPathname()).toBe('/inicio');
  });

  it('ao entrar, sai da tela de login; ao sair, volta para ela', async () => {
    mockSetSchool(schoolA);
    const app = await renderApp('/');
    await screen.findByLabelText('Senha');

    await act(async () => mockSetSession(mockSession()));
    expect(await screen.findByText('Escolinha Bola de Ouro')).toBeOnTheScreen();
    expect(app.getPathname()).toBe('/inicio');

    await act(async () => mockSetSession(null));
    expect(await screen.findByLabelText('Senha')).toBeOnTheScreen();
    expect(app.getPathname()).toBe('/entrar');
  });

  it('sem conexão na checagem da escola → "Sem conexão", nunca o onboarding', async () => {
    mockSetSession(mockSession());
    mockSetSchool(schoolA);
    mockFailSchoolCheck();
    const app = await renderApp('/');

    expect(await screen.findByText('Sem conexão. Tente de novo')).toBeOnTheScreen();
    expect(screen.queryByText('Vamos criar sua escola')).toBeNull();
    expect(app.getPathname()).not.toBe('/onboarding');

    // A internet volta: "Tentar de novo" leva ao início da escola.
    mockFailSchoolCheck(false);
    await fireEvent.press(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('Escolinha Bola de Ouro')).toBeOnTheScreen();
    expect(screen.queryByText('Sem conexão. Tente de novo')).toBeNull();
    expect(app.getPathname()).toBe('/inicio');
  });

  it('"Tentar de novo" sem internet continua em "Sem conexão"', async () => {
    mockSetSession(mockSession());
    mockFailSchoolCheck();
    await renderApp('/');

    await fireEvent.press(await screen.findByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('Sem conexão. Tente de novo')).toBeOnTheScreen();
    expect(screen.queryByText('Vamos criar sua escola')).toBeNull();
  });

  it('o catálogo abre sem login (só em desenvolvimento)', async () => {
    const app = await renderApp('/dev/componentes');

    expect(await screen.findByText('Tema claro')).toBeOnTheScreen();
    expect(app.getPathname()).toBe('/dev/componentes');
  });
});
