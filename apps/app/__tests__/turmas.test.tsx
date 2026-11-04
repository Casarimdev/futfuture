import { NETWORK_ERROR_MESSAGE } from '@futfuture/shared';
import { router } from 'expo-router';
import { act, fireEvent, screen, waitFor, within } from 'expo-router/testing-library';
import { renderApp } from '../test/renderApp';
import { supabaseMock } from '../test/supabaseMock';

jest.mock('../src/lib/supabase');

const {
  mockFailClassGroups,
  mockGetClassGroups,
  mockReset,
  mockSession,
  mockSetClassGroups,
  mockSetSchool,
  mockSetSession,
} = supabaseMock;

beforeEach(() => {
  mockReset();
  mockSetSession(mockSession());
  mockSetSchool({ id: 'escola-a', name: 'Escolinha Bola de Ouro' });
});

/** Do início, pelo atalho Turmas (como o dono faz). */
async function openList() {
  const app = await renderApp('/');
  await fireEvent.press(await screen.findByRole('button', { name: 'Turmas' }));
  await screen.findByRole('header', { name: 'Turmas' });
  return app;
}

async function openNew() {
  await openList();
  await fireEvent.press(screen.getByRole('button', { name: 'Nova turma' }));
  await screen.findByRole('header', { name: 'Nova turma' });
}

/** Nomes das turmas na ordem da tela (as linhas tocáveis com "nome, horário"). */
function rowNames() {
  return screen
    .getAllByRole('button')
    .map((button) => String(button.props.accessibilityLabel))
    .filter((label) => label.includes(' às '))
    .map((label) => label.split(',')[0]);
}

async function fill(label: string, value: string) {
  await fireEvent.changeText(screen.getByLabelText(label), value);
}

describe('Lista de turmas', () => {
  it('sem turmas: explica como criar e mostra o botão principal Nova turma', async () => {
    mockSetClassGroups([]);
    await openList();

    expect(
      await screen.findByText('Nenhuma turma ainda. Crie a primeira com o botão Nova turma.'),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Nova turma' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Voltar' })).toBeOnTheScreen();
  });

  it('ordena pelo primeiro dia da semana (segunda → domingo) e depois pelo horário', async () => {
    mockSetClassGroups([
      { name: 'Domingo cedo', weekdays: [0], start_time: '09:00:00', end_time: '10:00:00' },
      { name: 'Terça manhã', weekdays: [2, 4], start_time: '08:00:00', end_time: '09:00:00' },
      { name: 'Segunda noite', weekdays: [1], start_time: '19:00:00', end_time: '20:00:00' },
      {
        name: 'Segunda tarde',
        weekdays: [1, 3, 5],
        start_time: '18:00:00',
        end_time: '19:30:00',
        category: 'Sub-9',
      },
    ]);
    await openList();
    await screen.findByText('Segunda tarde');

    expect(rowNames()).toEqual(['Segunda tarde', 'Segunda noite', 'Terça manhã', 'Domingo cedo']);
    expect(screen.getByText('Seg, Qua e Sex, 18h às 19h30 · Sub-9')).toBeOnTheScreen();
  });

  it('arquivadas ficam numa seção que começa fechada e abre com um toque', async () => {
    mockSetClassGroups([
      { name: 'Ativa' },
      { name: 'Antiga', active: false },
      { name: 'Mais antiga', active: false, weekdays: [6] },
    ]);
    await openList();
    await screen.findByText('Ativa');

    const section = screen.getByRole('button', { name: 'Arquivadas (2)' });
    expect(section).toBeCollapsed();
    expect(screen.queryByText('Antiga')).toBeNull();

    await fireEvent.press(section);
    expect(screen.getByRole('button', { name: 'Arquivadas (2)' })).toBeExpanded();
    expect(screen.getByText('Antiga')).toBeOnTheScreen();
    expect(screen.getByText('Mais antiga')).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'Arquivadas (2)' }));
    expect(screen.queryByText('Antiga')).toBeNull();
  });

  it('sem internet: diz o que houve e tenta de novo', async () => {
    mockFailClassGroups();
    await openList();
    expect(await screen.findByText(NETWORK_ERROR_MESSAGE)).toBeOnTheScreen();

    mockFailClassGroups(false);
    mockSetClassGroups([{ name: 'Sub-11' }]);
    await fireEvent.press(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('Sub-11')).toBeOnTheScreen();
    expect(screen.queryByText(NETWORK_ERROR_MESSAGE)).toBeNull();
  });

  it('a seta Voltar leva ao início', async () => {
    const app = await openList();
    await fireEvent.press(screen.getByRole('button', { name: 'Voltar' }));
    await waitFor(() => expect(app.getPathname()).toBe('/inicio'));
  });
});

describe('Nova turma', () => {
  it('cria só com nome, dias e horário e volta para a lista com a turma', async () => {
    mockSetClassGroups([]);
    const app = await openList();
    await fireEvent.press(screen.getByRole('button', { name: 'Nova turma' }));
    await screen.findByRole('header', { name: 'Nova turma' });

    await fill('Nome da turma', ' Sub-9 manhã ');
    await fireEvent.press(screen.getByRole('checkbox', { name: 'terça-feira' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'quinta-feira' }));
    await fill('Começa', '800');
    expect(screen.getByLabelText('Começa').props.value).toBe('8:00');
    await fill('Termina', '0930');
    await fireEvent.press(screen.getByRole('button', { name: 'Criar turma' }));

    await screen.findByRole('header', { name: 'Turmas' });
    expect(app.getPathname()).toBe('/turmas');
    expect(mockGetClassGroups()).toEqual([
      expect.objectContaining({
        school_id: 'escola-a',
        name: 'Sub-9 manhã',
        weekdays: [2, 4],
        start_time: '08:00:00',
        end_time: '09:30:00',
        category: null,
        capacity: null,
        active: true,
      }),
    ]);
    expect(await screen.findByText('Ter e Qui, 8h às 9h30')).toBeOnTheScreen();
  });

  it('mostra o que falta sem gravar nada', async () => {
    await openNew();

    await fill('Começa', '19:00');
    await fill('Termina', '18:00');
    await fill('Limite de alunos (opcional)', '0');
    await fireEvent.press(screen.getByRole('button', { name: 'Criar turma' }));

    expect(screen.getByText('Digite o nome da turma.')).toBeOnTheScreen();
    expect(screen.getByText('Escolha pelo menos um dia de treino.')).toBeOnTheScreen();
    expect(
      screen.getByText('O fim precisa ser depois do início, ex.: 18:00 às 19:00.'),
    ).toBeOnTheScreen();
    expect(screen.getByText('Digite só números de 1 a 999, ou deixe em branco.')).toBeOnTheScreen();
    expect(mockGetClassGroups()).toEqual([]);
  });

  it('sem internet ao salvar: fica na tela com a mensagem', async () => {
    await openNew();
    await fill('Nome da turma', 'Sub-9');
    await fireEvent.press(screen.getByRole('checkbox', { name: 'segunda-feira' }));
    await fill('Começa', '18:00');
    await fill('Termina', '19:00');
    mockFailClassGroups();

    await fireEvent.press(screen.getByRole('button', { name: 'Criar turma' }));

    expect(await screen.findByText(NETWORK_ERROR_MESSAGE)).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Nova turma' })).toBeOnTheScreen();
  });
});

describe('Editar turma', () => {
  async function openEdit(name: string) {
    await openList();
    await fireEvent.press(await screen.findByRole('button', { name: new RegExp(`^${name},`) }));
    await screen.findByRole('header', { name: 'Editar turma' });
  }

  it('abre com os dados da turma, salva e volta para a lista', async () => {
    mockSetClassGroups([
      { id: 'turma-x', name: 'Sub-9', weekdays: [1, 3], category: 'Sub-9', capacity: 20 },
    ]);
    await openEdit('Sub-9');

    expect(screen.getByLabelText('Nome da turma').props.value).toBe('Sub-9');
    expect(screen.getByLabelText('Começa').props.value).toBe('18:00');
    expect(screen.getByLabelText('Limite de alunos (opcional)').props.value).toBe('20');
    expect(screen.getByRole('checkbox', { name: 'segunda-feira' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'terça-feira' })).not.toBeChecked();

    await fill('Nome da turma', 'Sub-9 noite');
    await fill('Termina', '19:30');
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar turma' }));

    await screen.findByRole('header', { name: 'Turmas' });
    expect(mockGetClassGroups()[0]).toMatchObject({
      id: 'turma-x',
      name: 'Sub-9 noite',
      end_time: '19:30:00',
    });
    expect(await screen.findByText('Sub-9 noite')).toBeOnTheScreen();
  });

  it('arquiva sem confirmação e reativa pela seção Arquivadas', async () => {
    mockSetClassGroups([{ id: 'turma-x', name: 'Sub-13' }]);
    await openEdit('Sub-13');

    await fireEvent.press(screen.getByRole('button', { name: 'Arquivar turma' }));
    await screen.findByRole('header', { name: 'Turmas' });
    expect(mockGetClassGroups()[0]?.active).toBe(false);
    expect(
      await screen.findByText('Nenhuma turma ainda. Crie a primeira com o botão Nova turma.'),
    ).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'Arquivadas (1)' }));
    await fireEvent.press(screen.getByRole('button', { name: /^Sub-13,/ }));
    await screen.findByRole('header', { name: 'Editar turma' });
    await fireEvent.press(screen.getByRole('button', { name: 'Reativar turma' }));

    await screen.findByRole('header', { name: 'Turmas' });
    expect(mockGetClassGroups()[0]?.active).toBe(true);
    await waitFor(() => expect(screen.queryByRole('button', { name: /^Arquivadas/ })).toBeNull());
    expect(within(screen.getByTestId('screen-content')).getByText('Sub-13')).toBeOnTheScreen();
  });

  it('turma que não existe (ou de outra escola): avisa e oferece tentar de novo', async () => {
    mockSetClassGroups([]);
    await openList();
    await act(() => router.push('/turmas/nao-existe'));
    expect(
      await screen.findByText('Não encontramos essa turma. Volte para a lista e tente de novo.'),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeOnTheScreen();
  });
});
