import { act, screen } from 'expo-router/testing-library';
import { supabaseMock } from '../test/supabaseMock';
import { renderApp } from '../test/renderApp';

jest.mock('../src/lib/supabase');

const { mockReset, mockSession, mockSetMemberRows, mockSetSession } = supabaseMock;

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
    mockSetMemberRows([{ school_id: 'escola-a' }]);
    const app = await renderApp('/entrar');

    expect(await screen.findByText('Você entrou como dono@escolinha.test')).toBeOnTheScreen();
    expect(app.getPathname()).toBe('/inicio');
  });

  it('ao entrar, sai da tela de login; ao sair, volta para ela', async () => {
    mockSetMemberRows([{ school_id: 'escola-a' }]);
    const app = await renderApp('/');
    await screen.findByLabelText('Senha');

    await act(async () => mockSetSession(mockSession()));
    expect(await screen.findByText('Você entrou como dono@escolinha.test')).toBeOnTheScreen();
    expect(app.getPathname()).toBe('/inicio');

    await act(async () => mockSetSession(null));
    expect(await screen.findByLabelText('Senha')).toBeOnTheScreen();
    expect(app.getPathname()).toBe('/entrar');
  });

  it('o catálogo abre sem login (só em desenvolvimento)', async () => {
    const app = await renderApp('/dev/componentes');

    expect(await screen.findByText('Tema claro')).toBeOnTheScreen();
    expect(app.getPathname()).toBe('/dev/componentes');
  });
});
