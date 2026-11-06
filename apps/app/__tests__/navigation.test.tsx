import { act, fireEvent, screen } from 'expo-router/testing-library';
import { supabaseMock } from '../test/supabaseMock';
import { renderApp } from '../test/renderApp';
import { clearPendingHref, getPendingHref, setPendingHref } from '../src/lib/pendingHref';

jest.mock('../src/lib/supabase');

const { mockFailSchoolCheck, mockReset, mockSession, mockSetSchool, mockSetSession } = supabaseMock;

const schoolA = { id: 'escola-a', name: 'Escolinha Bola de Ouro' };

beforeEach(() => {
  mockReset();
  clearPendingHref();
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

    // O início abre com os dados da escola (os treinos de hoje só aparecem com ela carregada).
    expect(await screen.findByRole('header', { name: 'Treinos de hoje' })).toBeOnTheScreen();
    expect(app.getPathname()).toBe('/inicio');
  });

  it('ao entrar, sai da tela de login; ao sair, volta para ela', async () => {
    mockSetSchool(schoolA);
    const app = await renderApp('/');
    await screen.findByLabelText('Senha');

    await act(async () => mockSetSession(mockSession()));
    // O início abre com os dados da escola (os treinos de hoje só aparecem com ela carregada).
    expect(await screen.findByRole('header', { name: 'Treinos de hoje' })).toBeOnTheScreen();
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
    // O início abre com os dados da escola (os treinos de hoje só aparecem com ela carregada).
    expect(await screen.findByRole('header', { name: 'Treinos de hoje' })).toBeOnTheScreen();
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

  it('o link direto ou recarregar mantém a tela', async () => {
    mockSetSession(mockSession());
    mockSetSchool(schoolA);
    const app = await renderApp('/turmas');

    expect(await screen.findByRole('header', { name: 'Turmas' })).toBeOnTheScreen();
    expect(app.getPathname()).toBe('/turmas');
  });

  it('o endereço pedido guarda a query (filtro da turma em Alunos)', async () => {
    mockSetSession(mockSession());
    mockSetSchool(schoolA);
    const app = await renderApp('/alunos?turma=turma-1');

    expect(await screen.findByRole('header', { name: 'Alunos' })).toBeOnTheScreen();
    expect(app.getPathname()).toBe('/alunos');
    expect(app.getSearchParams()).toEqual({ turma: 'turma-1' });
  });

  it('recarregar numa tela com parâmetro no caminho (/turmas/[id]) mantém a tela', async () => {
    mockSetSession(mockSession());
    mockSetSchool(schoolA);
    supabaseMock.mockSetClassGroups([
      {
        id: 'sub9',
        name: 'Sub-9 manhã',
        weekdays: [1],
        start_time: '08:00:00',
        end_time: '09:00:00',
      },
    ]);
    const app = await renderApp('/turmas/sub9');

    expect(await screen.findByRole('header', { name: 'Sub-9 manhã' })).toBeOnTheScreen();
    expect(app.getPathname()).toBe('/turmas/sub9');
    expect(getPendingHref()).toBeNull();
  });

  it('link sem sessão → entrar; ao entrar, volta para a tela pedida', async () => {
    mockSetSchool(schoolA);
    const app = await renderApp('/turmas');
    await screen.findByLabelText('Senha');
    expect(app.getPathname()).toBe('/entrar');

    await act(async () => mockSetSession(mockSession()));
    expect(await screen.findByRole('header', { name: 'Turmas' })).toBeOnTheScreen();
    expect(app.getPathname()).toBe('/turmas');
  });

  it('link para tela que não existe → início, sem ficar em laço', async () => {
    mockSetSession(mockSession());
    mockSetSchool(schoolA);
    const app = await renderApp('/tela-que-nao-existe');

    expect(await screen.findByRole('header', { name: 'Treinos de hoje' })).toBeOnTheScreen();
    expect(app.getPathname()).toBe('/inicio');
  });

  it('link sem escola → onboarding; depois de criar a escola, o pedido não volta', async () => {
    mockSetSession(mockSession());
    const app = await renderApp('/turmas');

    expect(await screen.findByText('Vamos criar sua escola')).toBeOnTheScreen();
    expect(app.getPathname()).toBe('/onboarding');
    expect(getPendingHref()).toBeNull();
  });

  it('sair da conta esquece a tela pedida', async () => {
    mockSetSession(mockSession());
    mockSetSchool(schoolA);
    await renderApp('/inicio');
    await screen.findByRole('header', { name: 'Treinos de hoje' });

    setPendingHref('/turmas');
    await fireEvent.press(await screen.findByRole('button', { name: 'Sair' }));
    expect(await screen.findByLabelText('Senha')).toBeOnTheScreen();
    expect(getPendingHref()).toBeNull();
  });

  it('o catálogo abre sem login (só em desenvolvimento)', async () => {
    const app = await renderApp('/dev/componentes');

    expect(await screen.findByText('Tema claro')).toBeOnTheScreen();
    expect(app.getPathname()).toBe('/dev/componentes');
  });
});
