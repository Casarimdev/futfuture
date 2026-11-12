import { NETWORK_ERROR_MESSAGE } from '@futfuture/shared';
import { router } from 'expo-router';
import { act, fireEvent, screen, waitFor, within } from 'expo-router/testing-library';
import { renderApp } from '../test/renderApp';
import { supabaseMock } from '../test/supabaseMock';

jest.mock('../src/lib/supabase');

const {
  mockFailClassGroups,
  mockGetClassGroups,
  mockHideGuardians,
  mockOpenClassGroupIds,
  mockReset,
  mockSession,
  mockSetClassGroups,
  mockSetSchool,
  mockSetSession,
  mockSetStudents,
} = supabaseMock;

beforeEach(() => {
  mockReset();
  mockSetSession(mockSession());
  mockSetSchool({ id: 'escola-a', name: 'Escolinha Bola de Ouro' });
});

/** Do início, pelo atalho Turmas (como o dono faz). */
async function openList() {
  const app = await renderApp('/');
  await fireEvent.press(await screen.findByRole('tab', { name: 'Turmas' }));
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
    // Turmas é tela raiz: sem voltar; a barra inferior leva às outras seções.
    expect(screen.queryByRole('button', { name: 'Voltar' })).not.toBeOnTheScreen();
    expect(screen.getByRole('tab', { name: 'Início' })).toBeOnTheScreen();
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

  it('a barra inferior leva ao início', async () => {
    const app = await openList();
    await fireEvent.press(screen.getByRole('tab', { name: 'Início' }));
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

  it('com o fim vazio, escolher o início preenche o fim com uma hora depois', async () => {
    await openNew();
    // No celular a máscara passa por "18" e "18:3": o fim só muda com a hora completa.
    await fill('Começa', '18');
    expect(screen.getByLabelText('Termina').props.value).toBe('');
    await fill('Começa', '18:3');
    await fill('Começa', '18:30');
    expect(screen.getByLabelText('Termina').props.value).toBe('19:30');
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
  /** Lista → tela da turma → Editar turma. */
  async function openEdit(name: string) {
    await openList();
    await fireEvent.press(await screen.findByRole('button', { name: new RegExp(`^${name},`) }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Editar turma' }));
    await screen.findByRole('header', { name: 'Editar turma' });
  }

  it('abre com os dados da turma, salva e volta para a tela da turma', async () => {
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

    expect(await screen.findByRole('header', { name: 'Sub-9 noite' })).toBeOnTheScreen();
    expect(mockGetClassGroups()[0]).toMatchObject({
      id: 'turma-x',
      name: 'Sub-9 noite',
      end_time: '19:30:00',
    });
    expect(screen.getByText('Seg e Qua, 18h às 19h30 · Sub-9')).toBeOnTheScreen();
  });

  it('mudar o início com o fim preenchido mantém a duração (18:00–19:30 → 18:15–19:45)', async () => {
    mockSetClassGroups([
      { id: 'turma-x', name: 'Sub-9', start_time: '18:00:00', end_time: '19:30:00' },
    ]);
    await openEdit('Sub-9');

    // Apagar e redigitar: os passos incompletos não mexem no fim.
    await fill('Começa', '');
    await fill('Começa', '18');
    await fill('Começa', '18:1');
    expect(screen.getByLabelText('Termina').props.value).toBe('19:30');
    await fill('Começa', '18:15');
    expect(screen.getByLabelText('Termina').props.value).toBe('19:45');
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar turma' }));

    await screen.findByRole('header', { name: 'Sub-9' });
    expect(mockGetClassGroups()[0]).toMatchObject({
      start_time: '18:15:00',
      end_time: '19:45:00',
    });
  });

  it('horário salvo fora dos 15 minutos (18:10) aparece como está', async () => {
    mockSetClassGroups([
      { id: 'turma-x', name: 'Sub-9', start_time: '18:10:00', end_time: '19:10:00' },
    ]);
    await openEdit('Sub-9');
    expect(screen.getByLabelText('Começa').props.value).toBe('18:10');
    expect(screen.getByLabelText('Termina').props.value).toBe('19:10');
  });

  it('sem alunos, arquiva sem confirmação; reativa pela seção Arquivadas', async () => {
    mockSetClassGroups([{ id: 'turma-x', name: 'Sub-13' }]);
    await openEdit('Sub-13');

    await fireEvent.press(screen.getByRole('button', { name: 'Arquivar turma' }));
    // Volta para a tela da turma, agora arquivada.
    expect(await screen.findByText(/^Turma arquivada\./)).toBeOnTheScreen();
    expect(screen.queryByTestId('confirm-card')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Adicionar aluno' })).toBeNull();
    expect(mockGetClassGroups()[0]?.active).toBe(false);

    await fireEvent.press(screen.getByRole('button', { name: 'Voltar' }));
    expect(
      await screen.findByText('Nenhuma turma ainda. Crie a primeira com o botão Nova turma.'),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Arquivadas (1)' }));
    await fireEvent.press(screen.getByRole('button', { name: /^Sub-13,/ }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Editar turma' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Reativar turma' }));

    expect(await screen.findByRole('button', { name: 'Adicionar aluno' })).toBeOnTheScreen();
    expect(mockGetClassGroups()[0]?.active).toBe(true);
    await fireEvent.press(screen.getByRole('button', { name: 'Voltar' }));
    await screen.findByRole('header', { name: 'Turmas' });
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

describe('Tela da turma', () => {
  async function openGroup(name: string) {
    await openList();
    await fireEvent.press(await screen.findByRole('button', { name: new RegExp(`^${name},`) }));
    return screen.findByRole('header', { name });
  }

  beforeEach(() => {
    mockSetClassGroups([
      { id: 'sub9', name: 'Sub-9 manhã', weekdays: [2, 4], category: 'Sub-9' },
      { id: 'sub13', name: 'Sub-13 noite', weekdays: [1] },
    ]);
  });

  it('"Filtrar por nome" filtra os alunos da turma (aluno ou responsável)', async () => {
    mockSetStudents([
      { name: 'Ana Clara Souza', classGroupIds: ['sub9'] },
      { name: 'Juliana Rocha', classGroupIds: ['sub9'] },
      {
        name: 'Pedro Alves',
        guardian: { name: 'Ana Paula Alves', phone: '+5512991110009' },
        classGroupIds: ['sub9'],
      },
    ]);
    await openGroup('Sub-9 manhã');
    await screen.findByText('Juliana Rocha');
    await fireEvent.changeText(screen.getByLabelText('Filtrar por nome'), 'ana');
    expect(screen.getByText('Ana Clara Souza')).toBeOnTheScreen();
    expect(screen.getByText('Pedro Alves')).toBeOnTheScreen();
    expect(screen.queryByText('Juliana Rocha')).toBeNull();
    // O número de alunos da turma não muda com o filtro.
    expect(screen.getByRole('header', { name: '3 alunos' })).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText('Filtrar por nome'), 'zé');
    expect(screen.getByText('Nenhum aluno com "zé" nesta turma.')).toBeOnTheScreen();
  });

  it('mostra o horário, quantos alunos e quem são, em ordem alfabética', async () => {
    mockSetStudents([
      {
        name: 'Pedro Souza',
        guardian: { name: 'Carla Souza', phone: '+5512991110001' },
        classGroupIds: ['sub9'],
      },
      {
        name: 'Ana Souza',
        guardian: { name: 'Carla Souza', phone: '+5512991110001' },
        classGroupIds: ['sub9', 'sub13'],
      },
      { name: 'Lucas Prado', classGroupIds: ['sub13'] },
      { name: 'Bruno Lima', active: false },
    ]);
    await openGroup('Sub-9 manhã');

    expect(await screen.findByText('Ter e Qui, 18h às 19h · Sub-9')).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: '2 alunos' })).toBeOnTheScreen();
    const names = screen
      .getAllByRole('button')
      .map((button) => String(button.props.accessibilityLabel).split(',')[0])
      .filter((name) => ['Pedro Souza', 'Ana Souza', 'Lucas Prado', 'Bruno Lima'].includes(name!));
    expect(names).toEqual(['Ana Souza', 'Pedro Souza']);
    // A turma atual não se repete: só as outras turmas e o responsável.
    expect(
      screen.getByRole('button', { name: 'Ana Souza, Sub-13 noite · Resp.: Carla Souza' }),
    ).toBeOnTheScreen();
    expect(
      screen.getByRole('button', { name: 'Pedro Souza, Resp.: Carla Souza' }),
    ).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: /^Ana Souza,/ }));
    await screen.findByRole('header', { name: 'Aluno' });
  });

  it('Adicionar aluno é o botão principal e abre o cadastro com a turma marcada', async () => {
    const app = await renderApp('/');
    await fireEvent.press(await screen.findByRole('tab', { name: 'Turmas' }));
    await fireEvent.press(await screen.findByRole('button', { name: /^Sub-13 noite,/ }));
    await screen.findByRole('header', { name: 'Sub-13 noite' });

    await fireEvent.press(screen.getByRole('button', { name: 'Adicionar aluno' }));
    await screen.findByRole('header', { name: 'Novo aluno' });
    expect(app.getPathname()).toBe('/alunos/novo');
    expect(await screen.findByRole('radio', { name: /^Sub-13 noite/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /^Sub-9 manhã/ })).not.toBeChecked();
  });

  it('turma sem alunos: diz isso e mantém o Adicionar aluno', async () => {
    await openGroup('Sub-9 manhã');
    expect(await screen.findByText('Nenhum aluno nesta turma ainda.')).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: '0 alunos' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Adicionar aluno' })).toBeEnabled();
  });

  it('quem não vê o responsável (coach): alunos sem "Resp.:", sem erro', async () => {
    mockSetStudents([{ name: 'Pedro Souza', classGroupIds: ['sub9'] }]);
    mockHideGuardians();
    await openGroup('Sub-9 manhã');
    expect(await screen.findByRole('header', { name: '1 aluno' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Pedro Souza' })).toBeOnTheScreen();
    expect(screen.queryByText(/Resp\.:/)).toBeNull();
  });
});

describe('Arquivar turma com alunos', () => {
  beforeEach(() => {
    mockSetClassGroups([
      { id: 'sub9', name: 'Sub-9 manhã' },
      { id: 'sub13', name: 'Sub-13 noite' },
    ]);
  });

  async function openEditOf(name: string) {
    await openList();
    await fireEvent.press(await screen.findByRole('button', { name: new RegExp(`^${name},`) }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Editar turma' }));
    await screen.findByRole('header', { name: 'Editar turma' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Arquivar turma' }));
  }

  it('avisa no singular com 1 aluno; Cancelar não arquiva', async () => {
    mockSetStudents([{ name: 'Pedro Souza', classGroupIds: ['sub9'] }]);
    await openEditOf('Sub-9 manhã');

    expect(await screen.findByRole('header', { name: 'Arquivar a turma?' })).toBeOnTheScreen();
    expect(
      screen.getByText('Esta turma tem 1 aluno. Mova o aluno antes ou arquive mesmo assim?'),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByTestId('confirm-card')).toBeNull();
    expect(screen.getByRole('button', { name: 'Arquivar turma' })).toBeOnTheScreen();
    expect(mockGetClassGroups().find((g) => g.id === 'sub9')?.active).toBe(true);
  });

  it('no plural; Arquivar mesmo assim fecha só as matrículas dela e os alunos ficam sem turma', async () => {
    mockSetStudents([
      { id: 'pedro', name: 'Pedro Souza', classGroupIds: ['sub9'] },
      { id: 'ana', name: 'Ana Souza', classGroupIds: ['sub9', 'sub13'] },
      { id: 'inativo', name: 'Bruno Lima', active: false },
    ]);
    await openEditOf('Sub-9 manhã');
    expect(
      await screen.findByText(
        'Esta turma tem 2 alunos. Mova os alunos antes ou arquive mesmo assim?',
      ),
    ).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'Arquivar mesmo assim' }));
    expect(await screen.findByText(/^Turma arquivada\./)).toBeOnTheScreen();
    expect(mockGetClassGroups().find((g) => g.id === 'sub9')?.active).toBe(false);
    expect(mockOpenClassGroupIds('pedro')).toEqual([]);
    expect(mockOpenClassGroupIds('ana')).toEqual(['sub13']);

    // Na lista de alunos, Pedro aparece em "Sem turma".
    await act(() => router.push('/alunos'));
    await fireEvent.press(await screen.findByRole('radio', { name: 'Sem turma' }));
    expect(screen.getByRole('button', { name: /^Pedro Souza, Sem turma/ })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /^Ana Souza,/ })).toBeNull();
  });

  it('Ver os alunos da turma abre a lista filtrada por ela', async () => {
    mockSetStudents([
      { name: 'Pedro Souza', classGroupIds: ['sub9'] },
      { name: 'Lucas Prado', classGroupIds: ['sub13'] },
    ]);
    const app = await openList();
    await fireEvent.press(await screen.findByRole('button', { name: /^Sub-9 manhã,/ }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Editar turma' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Arquivar turma' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Ver os alunos da turma' }));

    await screen.findByRole('header', { name: 'Alunos' });
    expect(app.getPathname()).toBe('/alunos');
    expect(await screen.findByRole('radio', { name: 'Sub-9 manhã' })).toBeChecked();
    expect(screen.getByRole('button', { name: /^Pedro Souza,/ })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /^Lucas Prado,/ })).toBeNull();
    expect(mockGetClassGroups().find((g) => g.id === 'sub9')?.active).toBe(true);
  });
});
