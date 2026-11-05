import { router } from 'expo-router';
import { act, fireEvent, screen, waitFor, within } from 'expo-router/testing-library';
import { useLayoutMode } from '../src/frame/useLayoutMode';
import { renderApp } from '../test/renderApp';
import { supabaseMock } from '../test/supabaseMock';

jest.mock('../src/lib/supabase');
jest.mock('../src/frame/useLayoutMode', () => ({ useLayoutMode: jest.fn(() => 'narrow') }));

const {
  mockReset,
  mockSession,
  mockSetClassGroups,
  mockSetSchool,
  mockSetSession,
  mockSetStudents,
} = supabaseMock;

const school = { id: 'escola-a', name: 'Escolinha Bola de Ouro', city: 'Taubaté' };

beforeEach(() => {
  mockReset();
  mockSetSession(mockSession());
  mockSetSchool(school);
  mockSetClassGroups([
    {
      id: 'sub9',
      name: 'Sub-9 manhã',
      weekdays: [2, 4],
      start_time: '08:00:00',
      end_time: '09:00:00',
    },
  ]);
  mockSetStudents([
    { name: 'Arthur Lima Teste', classGroupIds: ['sub9'] },
    { name: 'Davi Rocha Teste', classGroupIds: ['sub9'] },
    { name: 'Enzo Martins Teste', active: false },
  ]);
});

/** Link direto ainda cai no início (tarefa 21): abre o início e navega. */
async function openAt(path: string) {
  const app = await renderApp('/inicio');
  await screen.findByTestId('screen-content');
  if (path !== '/inicio') {
    await act(async () => router.push(path as never));
  }
  return app;
}

afterEach(() => jest.mocked(useLayoutMode).mockReturnValue('narrow'));

describe('web larga: menu lateral', () => {
  beforeEach(() => jest.mocked(useLayoutMode).mockReturnValue('wide'));

  it('mostra os 6 itens; Financeiro e Comunicados desabilitados com "Em breve"', async () => {
    await openAt('/inicio');
    const sidebar = await screen.findByTestId('sidebar');
    for (const label of ['Início', 'Chamada', 'Turmas', 'Alunos']) {
      expect(within(sidebar).getByRole('menuitem', { name: label })).toBeEnabled();
    }
    for (const label of ['Financeiro', 'Comunicados']) {
      expect(within(sidebar).getByRole('menuitem', { name: `${label}, em breve` })).toBeDisabled();
    }
    expect(screen.queryByTestId('bottom-nav')).not.toBeOnTheScreen();
  });

  it('o item da seção fica ativo, inclusive nas telas internas, e tocar navega', async () => {
    const app = await openAt('/turmas/nova');
    const sidebar = await screen.findByTestId('sidebar');
    await waitFor(() =>
      expect(within(sidebar).getByRole('menuitem', { name: 'Turmas' })).toBeSelected(),
    );
    expect(within(sidebar).getByRole('menuitem', { name: 'Início' })).not.toBeSelected();

    await fireEvent.press(within(sidebar).getByRole('menuitem', { name: 'Alunos' }));
    expect(app.getPathname()).toBe('/alunos');
    expect(within(sidebar).getByRole('menuitem', { name: 'Alunos' })).toBeSelected();
  });

  it('cartão da escola com nome, cidade e alunos ativos; abre "Sair da conta"', async () => {
    const app = await openAt('/inicio');
    const card = await screen.findByRole('button', {
      name: 'Escolinha Bola de Ouro, Taubaté · 2 alunos',
    });
    await fireEvent.press(card);
    await fireEvent.press(screen.getByRole('button', { name: 'Sair da conta' }));
    expect(await screen.findByLabelText('Senha')).toBeOnTheScreen();
    expect(app.getPathname()).toBe('/entrar');
  });
});

describe('celular: barra inferior', () => {
  it.each(['/inicio', '/chamada', '/turmas', '/alunos'])(
    'aparece na tela raiz %s',
    async (path) => {
      await openAt(path);
      const nav = await screen.findByTestId('bottom-nav');
      expect(within(nav).getAllByRole('tab')).toHaveLength(4);
      expect(screen.queryByTestId('sidebar')).not.toBeOnTheScreen();
    },
  );

  it.each(['/turmas/nova', '/turmas/sub9', '/alunos/novo'])(
    'não aparece na tela interna %s',
    async (path) => {
      await openAt(path);
      await screen.findByTestId('screen-content');
      expect(screen.queryByTestId('bottom-nav')).not.toBeOnTheScreen();
    },
  );

  it('tocar num item navega e marca o item', async () => {
    const app = await openAt('/inicio');
    const nav = await screen.findByTestId('bottom-nav');
    expect(within(nav).getByRole('tab', { name: 'Início' })).toBeSelected();
    await fireEvent.press(within(nav).getByRole('tab', { name: 'Turmas' }));
    expect(app.getPathname()).toBe('/turmas');
    expect(
      within(screen.getByTestId('bottom-nav')).getByRole('tab', { name: 'Turmas' }),
    ).toBeSelected();
  });
});
