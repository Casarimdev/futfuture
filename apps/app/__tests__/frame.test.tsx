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

  it('mostra os itens, todos ativos (Comunicados entrou na tarefa 16)', async () => {
    await openAt('/inicio');
    const sidebar = await screen.findByTestId('sidebar');
    for (const label of [
      'Início',
      'Chamada',
      'Turmas',
      'Alunos',
      'Financeiro',
      'Comunicados',
      'Equipe',
    ]) {
      expect(within(sidebar).getByRole('menuitem', { name: label })).toBeEnabled();
    }
    expect(within(sidebar).queryByRole('menuitem', { name: /em breve/ })).toBeNull();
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
  it.each(['/inicio', '/chamada', '/turmas', '/alunos', '/financeiro'])(
    'aparece na tela raiz %s',
    async (path) => {
      await openAt(path);
      const nav = await screen.findByTestId('bottom-nav');
      // Dono e admin: Início, Chamada, Turmas, Alunos e Financeiro (a Equipe fica no Início).
      expect(within(nav).getAllByRole('tab')).toHaveLength(5);
      for (const name of ['Início', 'Chamada', 'Turmas', 'Alunos', 'Financeiro']) {
        expect(within(nav).getByRole('tab', { name })).toBeOnTheScreen();
      }
      expect(within(nav).queryByRole('tab', { name: 'Equipe' })).toBeNull();
      expect(screen.queryByTestId('sidebar')).not.toBeOnTheScreen();
    },
  );

  it.each(['/turmas/nova', '/turmas/sub9', '/alunos/novo', '/equipe', '/financeiro/cobranca-1'])(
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

describe('alunos do cartão da escola', () => {
  beforeEach(() => jest.mocked(useLayoutMode).mockReturnValue('wide'));

  const countReads = () =>
    supabaseMock
      .mockGetSelects()
      .filter(([table, columns]) => table === 'students' && columns === 'id').length;

  it('lê uma vez e não relê a cada navegação', async () => {
    await openAt('/inicio');
    await screen.findByRole('button', { name: /· 2 alunos$/ });
    const reads = countReads();
    await act(async () => router.push('/turmas'));
    await act(async () => router.push('/alunos'));
    await screen.findByRole('header', { name: 'Alunos' });
    expect(countReads()).toBe(reads);
  });

  it('atualiza ao inativar um aluno', async () => {
    await openAt('/alunos');
    await screen.findByRole('button', { name: /· 2 alunos$/ });
    const arthur = mockGetStudentsId('Arthur Lima Teste');
    await act(async () => router.push({ pathname: '/alunos/[id]', params: { id: arthur } }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Inativar aluno' }));
    await fireEvent.press(
      within(screen.getByTestId('confirm-card')).getByRole('button', { name: 'Inativar aluno' }),
    );
    expect(await screen.findByRole('button', { name: /· 1 aluno$/ })).toBeOnTheScreen();
  });
});

describe('listas em colunas na web larga', () => {
  beforeEach(() => jest.mocked(useLayoutMode).mockReturnValue('wide'));

  it('turmas: cabeçalho e colunas com dias, horário e número de alunos', async () => {
    await openAt('/turmas');
    expect(
      await screen.findByTestId('data-header', { includeHiddenElements: true }),
    ).toBeOnTheScreen();
    const row = screen.getByRole('button', { name: /^Sub-9 manhã,/ });
    expect(within(row).getByText('Ter e Qui, 8h às 9h')).toBeOnTheScreen();
    expect(within(row).getByText('2 alunos')).toBeOnTheScreen();
  });

  it('alunos: colunas de turma, responsável e o selo Inativo', async () => {
    await openAt('/alunos');
    const row = await screen.findByRole('button', { name: /^Arthur Lima Teste,/ });
    expect(within(row).getByText('Sub-9 manhã')).toBeOnTheScreen();
    expect(within(row).getByText('Responsável de Arthur Lima Teste')).toBeOnTheScreen();
    expect(screen.getByText('Responsável', { includeHiddenElements: true })).toBeOnTheScreen();
  });

  it('coluna vazia em todas as linhas some: sem inativos, sem "Situação"', async () => {
    await openAt('/alunos');
    await screen.findByRole('button', { name: /^Arthur Lima Teste,/ });
    const header = screen.getAllByTestId('data-header', { includeHiddenElements: true })[0]!;
    expect(within(header).getByText('Turmas', { includeHiddenElements: true })).toBeOnTheScreen();
    expect(
      within(header).queryByText('Situação', { includeHiddenElements: true }),
    ).not.toBeOnTheScreen();
  });

  it('alunos: "Filtrar por nome" no cabeçalho do cartão da lista, ao lado dos chips', async () => {
    await openAt('/alunos');
    const header = await screen.findByTestId('students-list-header');
    expect(within(header).getByTestId('filter-field')).toBeOnTheScreen();
    expect(within(header).getByRole('radio', { name: 'Todas' })).toBeOnTheScreen();
  });

  it('para o coach, a coluna Responsável nem aparece', async () => {
    mockSetSchool(school, 'coach');
    supabaseMock.mockHideGuardians();
    await openAt('/alunos');
    await screen.findByRole('button', { name: /^Arthur Lima Teste/ });
    const header = screen.getAllByTestId('data-header', { includeHiddenElements: true })[0]!;
    expect(within(header).getByText('Turmas', { includeHiddenElements: true })).toBeOnTheScreen();
    expect(
      screen.queryByText('Responsável', { includeHiddenElements: true }),
    ).not.toBeOnTheScreen();
  });
});

function mockGetStudentsId(name: string): string {
  const student = supabaseMock.mockGetStudents().find((row) => row.name === name);
  if (!student) throw new Error(`Aluno ${name} não está no mock`);
  return student.id;
}
