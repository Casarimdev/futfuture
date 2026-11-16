import { router } from 'expo-router';
import { act, fireEvent, screen, within } from 'expo-router/testing-library';
import { useLayoutMode } from '../src/frame/useLayoutMode';
import { renderApp } from '../test/renderApp';
import { supabaseMock } from '../test/supabaseMock';

jest.mock('../src/lib/supabase');
jest.mock('../src/frame/useLayoutMode', () => ({ useLayoutMode: jest.fn(() => 'narrow') }));

const {
  mockGetSelects,
  mockHideGuardians,
  mockReset,
  mockSession,
  mockSetClassGroups,
  mockSetSchool,
  mockSetInvoices,
  mockSetSession,
  mockSetStudents,
} = supabaseMock;

const school = { id: 'escola-a', name: 'Escolinha Bola de Ouro', city: 'Taubaté' };

type Role = 'owner' | 'admin' | 'coach';

function setup(role: Role) {
  mockReset();
  mockSetSession(mockSession());
  mockSetSchool(school, role);
  mockSetClassGroups([
    {
      id: 'sub9',
      name: 'Sub-9 manhã',
      weekdays: [2, 4],
      start_time: '08:00:00',
      end_time: '09:00:00',
    },
    {
      id: 'velha',
      name: 'Sub-15 antiga',
      weekdays: [3],
      start_time: '18:00:00',
      end_time: '19:00:00',
      active: false,
    },
  ]);
  mockSetStudents([{ id: 'pedro', name: 'Pedro Souza Teste', classGroupIds: ['sub9'] }]);
  // O RLS do coach esconde os responsáveis.
  if (role === 'coach') mockHideGuardians();
}

async function openAt(path: string) {
  const app = await renderApp('/inicio');
  await screen.findByTestId('screen-content');
  if (path !== '/inicio') {
    await act(async () => router.push(path as never));
  }
  return app;
}

afterEach(() => jest.mocked(useLayoutMode).mockReturnValue('narrow'));

describe.each<Role>(['owner', 'admin'])('%s vê as ações de alunos e turmas', (role) => {
  beforeEach(() => setup(role));

  it('lista de alunos: Importar planilha e Novo aluno', async () => {
    await openAt('/alunos');
    expect(await screen.findByRole('button', { name: 'Novo aluno' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Importar planilha' })).toBeOnTheScreen();
  });

  it('turmas: Nova turma; turma: Editar turma e Adicionar aluno', async () => {
    await openAt('/turmas');
    expect(await screen.findByRole('button', { name: 'Nova turma' })).toBeOnTheScreen();
    await act(async () => router.push('/turmas/sub9'));
    expect(await screen.findByRole('button', { name: 'Editar turma' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Adicionar aluno' })).toBeOnTheScreen();
  });

  it('aluno: formulário, turmas e inativar', async () => {
    await openAt('/alunos/pedro');
    expect(await screen.findByLabelText('Nome do aluno')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Inativar aluno' })).toBeOnTheScreen();
  });

  it('rota direta abre o formulário', async () => {
    await openAt('/turmas/nova');
    expect(await screen.findByRole('button', { name: 'Criar turma' })).toBeOnTheScreen();
    expect(screen.queryByTestId('not-allowed')).toBeNull();
  });

  it('menu lateral com Financeiro, que abre o painel', async () => {
    jest.mocked(useLayoutMode).mockReturnValue('wide');
    const app = await openAt('/inicio');
    const sidebar = await screen.findByTestId('sidebar');
    const item = within(sidebar).getByRole('menuitem', { name: 'Financeiro' });
    expect(item).toBeEnabled();
    await fireEvent.press(item);
    expect(app.getPathname()).toBe('/financeiro');
  });

  it('Financeiro na barra de baixo do celular', async () => {
    await openAt('/inicio');
    const nav = await screen.findByTestId('bottom-nav');
    expect(within(nav).getByRole('tab', { name: 'Financeiro' })).toBeOnTheScreen();
  });
});

describe('coach: sem as ações que o banco recusaria', () => {
  beforeEach(() => setup('coach'));

  it('lista de alunos sem Importar planilha nem Novo aluno', async () => {
    await openAt('/alunos');
    await screen.findByText('Pedro Souza Teste');
    expect(screen.queryByRole('button', { name: 'Novo aluno' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Importar planilha' })).toBeNull();
  });

  it('lista de alunos vazia não manda usar um botão que ele não tem', async () => {
    mockSetStudents([]);
    await openAt('/alunos');
    expect(
      await screen.findByText('Nenhum aluno ainda. O dono ou um administrador cadastra os alunos.'),
    ).toBeOnTheScreen();
  });

  it('turmas sem Nova turma; turma sem Editar turma nem Adicionar aluno', async () => {
    await openAt('/turmas');
    await screen.findByText('Sub-9 manhã');
    expect(screen.queryByRole('button', { name: 'Nova turma' })).toBeNull();
    await act(async () => router.push('/turmas/sub9'));
    await screen.findByRole('header', { name: 'Sub-9 manhã' });
    expect(screen.queryByRole('button', { name: 'Editar turma' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Adicionar aluno' })).toBeNull();
  });

  it('turma arquivada não manda reativar em Editar turma', async () => {
    await openAt('/turmas/velha');
    expect(await screen.findByText('Turma arquivada.')).toBeOnTheScreen();
    expect(screen.queryByText(/reative a turma/)).toBeNull();
  });

  it('aluno: só nome e turmas, sem editar, trocar, tirar nem inativar', async () => {
    await openAt('/alunos/pedro');
    expect(await screen.findByText('Sub-9 manhã')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Nome do aluno')).toBeNull();
    for (const name of [/Inativar/, /Trocar/, /Tirar/, /Adicionar a/]) {
      expect(screen.queryByRole('button', { name })).toBeNull();
    }
  });

  it.each([
    ['/alunos/novo', 'cadastrar alunos', 'Voltar para Alunos'],
    ['/alunos/importar', 'importar alunos', 'Voltar para Alunos'],
    ['/turmas/nova', 'criar turmas', 'Voltar para Turmas'],
    ['/turmas/sub9/editar', 'editar ou arquivar turmas', 'Voltar para a turma'],
    ['/alunos/pedro/turma', 'mudar a turma de um aluno', 'Voltar para o aluno'],
  ])('link direto para %s: aviso no lugar do formulário', async (path, action, back) => {
    await openAt(path);
    const notice = await screen.findByTestId('not-allowed');
    expect(
      within(notice).getByText(
        `Só o dono ou um administrador da escola pode ${action}. Se precisar, fale com o dono.`,
      ),
    ).toBeOnTheScreen();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(within(notice).getByRole('button', { name: back })).toBeOnTheScreen();
  });

  it('o aviso leva de volta, e a tela de verdade nem lê o banco', async () => {
    const app = await openAt('/inicio');
    const before = mockGetSelects().length;
    await act(async () => router.push('/turmas/sub9/editar'));
    await screen.findByTestId('not-allowed');
    // Com o aviso aberto, nada da turma (nem a contagem de alunos) foi pedido.
    expect(mockGetSelects().slice(before)).toEqual([]);
    await fireEvent.press(screen.getByRole('button', { name: 'Voltar para a turma' }));
    expect(app.getPathname()).toBe('/turmas/sub9');
  });

  it.each(['/financeiro', '/financeiro/cobranca-1', '/financeiro/nao-receberam'])(
    'link direto para %s: aviso, sem ler cobrança nenhuma',
    async (path) => {
      mockSetInvoices([{ id: 'cobranca-1', student_id: 'pedro' }]);
      const app = await openAt('/inicio');
      const selects = mockGetSelects().length;
      const rpcs = supabaseMock.supabase.rpc.mock.calls.length;
      await act(async () => router.push(path as never));
      const notice = await screen.findByTestId('not-allowed');
      expect(
        within(notice).getByText(
          'Só o dono ou um administrador da escola pode ver o financeiro. Se precisar, fale com o dono.',
        ),
      ).toBeOnTheScreen();
      // A tela de verdade nem montou: nada de invoices nem de finance_invoices.
      expect(mockGetSelects().slice(selects)).toEqual([]);
      expect(supabaseMock.supabase.rpc.mock.calls.slice(rpcs)).toEqual([]);
      await fireEvent.press(within(notice).getByRole('button', { name: 'Voltar para o início' }));
      expect(app.getPathname()).toBe('/inicio');
    },
  );

  it('barra de baixo do celular sem Financeiro', async () => {
    await openAt('/inicio');
    const nav = await screen.findByTestId('bottom-nav');
    expect(within(nav).queryByRole('tab', { name: 'Financeiro' })).toBeNull();
    expect(within(nav).getAllByRole('tab')).toHaveLength(4);
  });

  it('menu lateral sem Financeiro', async () => {
    jest.mocked(useLayoutMode).mockReturnValue('wide');
    await openAt('/inicio');
    const sidebar = await screen.findByTestId('sidebar');
    expect(within(sidebar).getByRole('menuitem', { name: 'Chamada' })).toBeEnabled();
    expect(within(sidebar).queryByRole('menuitem', { name: /Financeiro/ })).toBeNull();
  });
});
