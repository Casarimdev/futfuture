import { NETWORK_ERROR_MESSAGE } from '@futfuture/shared';
import { router } from 'expo-router';
import { act, fireEvent, screen, waitFor, within } from 'expo-router/testing-library';
import { renderApp } from '../test/renderApp';
import { supabaseMock } from '../test/supabaseMock';

jest.mock('../src/lib/supabase');

const {
  mockFailStudents,
  mockGetEnrollments,
  mockGetGuardians,
  mockGetStudents,
  mockHideGuardians,
  mockOpenClassGroupIds,
  mockReset,
  mockSession,
  mockSetClassGroups,
  mockGetSelects,
  mockSetSchool,
  mockSetSession,
  mockSetStudents,
} = supabaseMock;

const SUB9 = {
  id: 'sub9',
  name: 'Sub-9 manhã',
  weekdays: [2, 4],
  start_time: '08:00:00',
  end_time: '09:00:00',
};
const SUB13 = {
  id: 'sub13',
  name: 'Sub-13 noite',
  weekdays: [1, 3, 5],
  start_time: '18:30:00',
  end_time: '20:00:00',
};

beforeEach(() => {
  mockReset();
  mockSetSession(mockSession());
  mockSetSchool({ id: 'escola-a', name: 'Escolinha Bola de Ouro' });
  mockSetClassGroups([SUB9, SUB13, { id: 'velha', name: 'Antiga', active: false }]);
});

/** Do início, pelo atalho Alunos (como o dono faz). */
async function openList() {
  const app = await renderApp('/');
  await fireEvent.press(await screen.findByRole('tab', { name: 'Alunos' }));
  await screen.findByRole('header', { name: 'Alunos' });
  return app;
}

/** Nomes dos alunos nas linhas, na ordem da tela. */
function rowNames(names: string[]) {
  return screen
    .getAllByRole('button')
    .map((button) => String(button.props.accessibilityLabel))
    .map((label) => names.find((name) => label === name || label.startsWith(`${name},`)))
    .filter((name): name is string => name !== undefined);
}

async function fill(label: string, value: string) {
  await fireEvent.changeText(screen.getByLabelText(label), value);
}

const sampleStudents = () =>
  mockSetStudents([
    {
      id: 'joao',
      name: 'João Silva',
      guardian: { name: 'Carla Lima', phone: '+5512991110001' },
      classGroupIds: ['sub13'],
    },
    {
      id: 'ana',
      name: 'Ana Souza',
      guardian: { name: 'Márcia Souza', phone: '+5512991110002' },
      classGroupIds: ['sub9', 'sub13'],
    },
    {
      id: 'agata',
      name: 'Ágata Reis',
      guardian: { name: 'José Reis', phone: '+5512991110003' },
      classGroupIds: [],
    },
    {
      id: 'bruno',
      name: 'Bruno Lima',
      active: false,
      guardian: { name: 'Marta Lima', phone: '+5512991110004' },
    },
  ]);

const ALL = ['João Silva', 'Ana Souza', 'Ágata Reis', 'Bruno Lima'];

describe('Lista de alunos', () => {
  it('sem alunos: explica como cadastrar, com o botão principal Novo aluno', async () => {
    await openList();
    expect(
      await screen.findByText('Nenhum aluno ainda. Cadastre o primeiro com o botão Novo aluno.'),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Novo aluno' })).toBeEnabled();
  });

  it('ativos em ordem alfabética, com as turmas e o responsável; inativos numa seção fechada', async () => {
    sampleStudents();
    await openList();
    await screen.findByText('João Silva');

    expect(rowNames(ALL)).toEqual(['Ágata Reis', 'Ana Souza', 'João Silva']);
    expect(screen.getByText('Sub-13 noite, Sub-9 manhã · Resp.: Márcia Souza')).toBeOnTheScreen();
    expect(screen.getByText('Sem turma · Resp.: José Reis')).toBeOnTheScreen();

    const section = screen.getByRole('button', { name: 'Inativos (1)' });
    expect(section).toBeCollapsed();
    expect(screen.queryByText('Bruno Lima')).toBeNull();
    await fireEvent.press(section);
    expect(screen.getByText('Bruno Lima')).toBeOnTheScreen();
    expect(screen.getByText('Resp.: Marta Lima')).toBeOnTheScreen();
  });

  it('uma busca só: sem campo próprio na tela; a do topo acha aluno, turma e responsável', async () => {
    sampleStudents();
    await openList();
    await screen.findByText('João Silva');
    expect(screen.queryByLabelText('Buscar aluno')).toBeNull();
    // No celular, a busca geral fica no topo do início (busca.test.tsx).
    expect(screen.queryByLabelText('Buscar aluno ou turma')).toBeNull();
  });

  it('"Filtrar por nome" filtra só a lista: aluno ou responsável, pelo começo das palavras', async () => {
    mockSetStudents([
      { id: 'clara', name: 'Ana Clara Souza', classGroupIds: ['sub9'] },
      { id: 'juliana', name: 'Juliana Rocha', classGroupIds: ['sub9'] },
      { id: 'adriana', name: 'Adriana Lima', classGroupIds: ['sub13'] },
      {
        id: 'pedro',
        name: 'Pedro Alves',
        guardian: { name: 'Ana Paula Alves', phone: '+5512991110009' },
        classGroupIds: ['sub13'],
      },
    ]);
    const names = ['Ana Clara Souza', 'Juliana Rocha', 'Adriana Lima', 'Pedro Alves'];
    await openList();
    await screen.findByText('Ana Clara Souza');

    await fill('Filtrar por nome', 'ana');
    // Pelo nome (Ana Clara) e pelo responsável (Ana Paula); nunca Juliana nem Adriana.
    expect(rowNames(names)).toEqual(['Ana Clara Souza', 'Pedro Alves']);
    // Os chips continuam valendo junto.
    await fireEvent.press(screen.getByRole('radio', { name: 'Sub-13 noite' }));
    expect(rowNames(names)).toEqual(['Pedro Alves']);
    await fill('Filtrar por nome', 'zé');
    expect(screen.getByText('Nenhum aluno com "zé".')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Limpar o filtro' }));
    expect(rowNames(names)).toEqual(['Adriana Lima', 'Pedro Alves']);
  });

  it('no celular, o filtro fica na largura toda, acima dos chips', async () => {
    sampleStudents();
    await openList();
    await screen.findByText('João Silva');
    expect(screen.getByTestId('filter-field')).toBeOnTheScreen();
    // No celular não há cabeçalho de cartão com os chips: o campo fica solto, na largura toda.
    expect(screen.queryByTestId('students-list-header')).toBeNull();
  });

  it('chips de turma: Todas primeiro, turmas ativas em ordem alfabética e Sem turma por último', async () => {
    sampleStudents();
    await openList();
    await screen.findByText('João Silva');

    expect(screen.getAllByRole('radio').map((chip) => chip.props.accessibilityLabel)).toEqual([
      'Todas',
      'Sub-13 noite',
      'Sub-9 manhã',
      'Sem turma',
    ]);
    expect(screen.getByRole('radio', { name: 'Todas' })).toBeChecked();

    await fireEvent.press(screen.getByRole('radio', { name: 'Sub-13 noite' }));
    expect(screen.getByRole('radio', { name: 'Sub-13 noite' })).toBeChecked();
    expect(rowNames(ALL)).toEqual(['Ana Souza', 'João Silva']);
    // Com filtro de turma, a seção de inativos some.
    expect(screen.queryByRole('button', { name: /^Inativos/ })).toBeNull();

    await fireEvent.press(screen.getByRole('radio', { name: 'Sem turma' }));
    expect(rowNames(ALL)).toEqual(['Ágata Reis']);
  });

  it('com "Todas" e só alunos inativos: "Nenhum aluno ativo."', async () => {
    mockSetStudents([{ name: 'Bruno Lima', active: false }]);
    await openList();
    expect(await screen.findByText('Nenhum aluno ativo.')).toBeOnTheScreen();
    expect(screen.queryByText(/nesta turma/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Inativos (1)' })).toBeOnTheScreen();
  });

  it('turma filtrada sem alunos: "Nenhum aluno nesta turma ainda."', async () => {
    mockSetStudents([
      { name: 'João Silva', classGroupIds: ['sub13'] },
      { name: 'Ágata Reis', classGroupIds: [] },
    ]);
    await openList();
    await screen.findByText('João Silva');

    await fireEvent.press(screen.getByRole('radio', { name: 'Sub-9 manhã' }));
    expect(screen.getByText('Nenhum aluno nesta turma ainda.')).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('radio', { name: 'Sem turma' }));
    expect(rowNames(ALL)).toEqual(['Ágata Reis']);
  });

  it('o chip Sem turma só aparece se há aluno ativo sem turma', async () => {
    mockSetStudents([{ name: 'Ana Souza', classGroupIds: ['sub9'] }]);
    await openList();
    await screen.findByText('Ana Souza');
    expect(screen.queryByRole('radio', { name: 'Sem turma' })).toBeNull();
  });

  it('quem não vê o responsável (coach): linha sem "Resp.:", sem erro', async () => {
    sampleStudents();
    mockHideGuardians();
    await openList();
    await screen.findByText('João Silva');
    expect(screen.getByRole('button', { name: 'João Silva, Sub-13 noite' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Ágata Reis, Sem turma' })).toBeOnTheScreen();
    expect(screen.queryByText(/Resp\.:/)).toBeNull();
  });

  it('sem internet: diz o que houve e tenta de novo', async () => {
    mockFailStudents();
    await openList();
    expect(await screen.findByText(NETWORK_ERROR_MESSAGE)).toBeOnTheScreen();

    mockFailStudents(false);
    mockSetStudents([{ name: 'Ana Souza', classGroupIds: ['sub9'] }]);
    await fireEvent.press(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('Ana Souza')).toBeOnTheScreen();
  });
});

describe('Novo aluno', () => {
  async function openNew() {
    await openList();
    await fireEvent.press(screen.getByRole('button', { name: 'Novo aluno' }));
    await screen.findByRole('header', { name: 'Novo aluno' });
    await screen.findByLabelText('Nome do aluno');
  }

  it('turmas ativas em ordem alfabética, nenhuma marcada quando há mais de uma', async () => {
    await openNew();
    expect(screen.getAllByRole('radio').map((row) => row.props.accessibilityLabel)).toEqual([
      'Sub-13 noite, Seg, Qua e Sex, 18h30 às 20h',
      'Sub-9 manhã, Ter e Qui, 8h às 9h',
    ]);
    for (const row of screen.getAllByRole('radio')) expect(row).not.toBeChecked();
  });

  it('cadastra só com nome, turma e nome e telefone do responsável, e volta para a lista', async () => {
    const app = await (async () => {
      const rendered = await openList();
      await fireEvent.press(screen.getByRole('button', { name: 'Novo aluno' }));
      await screen.findByLabelText('Nome do aluno');
      return rendered;
    })();

    await fill('Nome do aluno', ' Pedro Souza ');
    await fireEvent.press(screen.getByRole('radio', { name: /^Sub-9 manhã/ }));
    await fill('Telefone ou WhatsApp do responsável', '12991234567');
    expect(screen.getByLabelText('Telefone ou WhatsApp do responsável').props.value).toBe(
      '(12) 99123-4567',
    );
    await fill('Nome do responsável', 'Carla Souza');
    await fireEvent.press(screen.getByRole('button', { name: 'Cadastrar aluno' }));

    await screen.findByRole('header', { name: 'Alunos' });
    expect(app.getPathname()).toBe('/alunos');
    expect(mockGetStudents()).toEqual([
      expect.objectContaining({ name: 'Pedro Souza', birth_date: null, document: null }),
    ]);
    expect(mockGetGuardians()).toEqual([
      expect.objectContaining({ name: 'Carla Souza', phone: '+5512991234567', email: null }),
    ]);
    expect(mockOpenClassGroupIds(mockGetStudents()[0]!.id)).toEqual(['sub9']);
    expect(await screen.findByText('Sub-9 manhã · Resp.: Carla Souza')).toBeOnTheScreen();
  });

  it('mostra o que falta sem gravar nada', async () => {
    await openNew();
    await fireEvent.press(screen.getByRole('button', { name: 'Cadastrar aluno' }));

    expect(screen.getByText('Digite o nome do aluno.')).toBeOnTheScreen();
    expect(screen.getByText('Escolha a turma do aluno.')).toBeOnTheScreen();
    expect(screen.getByText('Digite o telefone ou WhatsApp do responsável.')).toBeOnTheScreen();
    expect(screen.getByText('Digite o nome do responsável.')).toBeOnTheScreen();
    expect(mockGetStudents()).toEqual([]);
  });

  it('dados opcionais ficam em "Mais dados", que abre sozinho quando um deles está errado', async () => {
    await openNew();
    const more = screen.getByRole('button', { name: 'Mais dados (opcional)' });
    expect(more).toBeCollapsed();
    expect(screen.queryByLabelText('CPF do aluno (opcional)')).toBeNull();
    await fireEvent.press(more);
    await fill('CPF do aluno (opcional)', '52998224724');
    expect(screen.getByLabelText('CPF do aluno (opcional)').props.value).toBe('529.982.247-24');
    await fill('Data de nascimento (opcional)', '10052016');
    expect(screen.getByLabelText('Data de nascimento (opcional)').props.value).toBe('10/05/2016');
    await fireEvent.press(screen.getByRole('button', { name: 'Mais dados (opcional)' }));

    await fireEvent.press(screen.getByRole('button', { name: 'Cadastrar aluno' }));
    expect(screen.getByRole('button', { name: 'Mais dados (opcional)' })).toBeExpanded();
    expect(
      screen.getByText('Esse CPF não confere. Confira os 11 números ou deixe em branco.'),
    ).toBeOnTheScreen();
  });

  it('a escola tem uma turma só: ela já vem marcada', async () => {
    mockSetClassGroups([SUB9]);
    await openNew();
    expect(screen.getByRole('radio', { name: /^Sub-9 manhã/ })).toBeChecked();
  });

  it('sem turma ativa: pede para criar uma turma primeiro', async () => {
    mockSetClassGroups([{ name: 'Antiga', active: false }]);
    const app = await openList();
    await fireEvent.press(screen.getByRole('button', { name: 'Novo aluno' }));
    expect(await screen.findByText(/^Crie uma turma primeiro\./)).toBeOnTheScreen();
    expect(screen.queryByLabelText('Nome do aluno')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Criar turma' }));
    await screen.findByRole('header', { name: 'Nova turma' });
    expect(app.getPathname()).toBe('/turmas/nova');
  });

  it('irmão: telefone já cadastrado liga ao mesmo responsável, sem pedir o nome de novo', async () => {
    mockSetStudents([
      {
        id: 'pedro',
        name: 'Pedro Souza',
        guardian: { name: 'Carla Souza', phone: '+5512991234567' },
        classGroupIds: ['sub9'],
      },
    ]);
    await openNew();

    await fill('Nome do aluno', 'Ana Souza');
    await fireEvent.press(screen.getByRole('radio', { name: /^Sub-13 noite/ }));
    await fill('Telefone ou WhatsApp do responsável', '(12) 99123-4567');

    expect(
      await screen.findByText(
        'Esse telefone já é de Carla Souza, responsável por Pedro Souza. O aluno novo fica ligado a esse responsável.',
      ),
    ).toBeOnTheScreen();
    expect(screen.queryByLabelText('Nome do responsável')).toBeNull();
    const link = screen.getByRole('link', { name: 'Não é esse responsável? Confira o telefone' });
    await fireEvent.press(link);

    await fireEvent.press(screen.getByRole('button', { name: 'Cadastrar aluno' }));
    await screen.findByRole('header', { name: 'Alunos' });

    const students = mockGetStudents();
    expect(students.map((s) => s.name)).toEqual(['Pedro Souza', 'Ana Souza']);
    expect(students[1]?.guardian_id).toBe(students[0]?.guardian_id);
    expect(mockGetGuardians()).toHaveLength(1);
  });

  it('trocar o telefone por um que não existe volta a pedir o nome do responsável', async () => {
    mockSetStudents([
      { name: 'Pedro Souza', guardian: { name: 'Carla Souza', phone: '+5512991234567' } },
    ]);
    await openNew();
    await fill('Telefone ou WhatsApp do responsável', '12991234567');
    await screen.findByText(/^Esse telefone já é de Carla Souza/);
    await fill('Telefone ou WhatsApp do responsável', '12991234568');
    expect(await screen.findByLabelText('Nome do responsável')).toBeOnTheScreen();
    expect(screen.queryByText(/^Esse telefone já é de/)).toBeNull();
  });

  it('sem internet ao salvar: fica na tela com a mensagem', async () => {
    mockSetClassGroups([SUB9]);
    await openNew();
    await fill('Nome do aluno', 'Pedro');
    await fill('Telefone ou WhatsApp do responsável', '12991234567');
    await fill('Nome do responsável', 'Carla');
    mockFailStudents();
    await fireEvent.press(screen.getByRole('button', { name: 'Cadastrar aluno' }));
    expect(await screen.findByText(NETWORK_ERROR_MESSAGE)).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Novo aluno' })).toBeOnTheScreen();
  });
});

describe('Tela do aluno', () => {
  async function openStudent(name: string) {
    await openList();
    await fireEvent.press(await screen.findByRole('button', { name: new RegExp(`^${name},`) }));
    await screen.findByRole('header', { name: 'Aluno' });
    await screen.findByLabelText('Nome do aluno');
  }

  it('o voltar vem com o rótulo da tela de origem, na mesma linha', async () => {
    mockSetStudents([{ id: 'pedro', name: 'Pedro Souza', classGroupIds: ['sub9'] }]);
    await openStudent('Pedro Souza');

    const header = screen.getByTestId('frame-header');
    expect(within(header).getByRole('button', { name: 'Voltar' })).toBeOnTheScreen();
    expect(within(header).getByText('Alunos')).toBeOnTheScreen();
  });

  it('mostra a sequência atual e a maior, atravessando as turmas', async () => {
    mockSetStudents([{ id: 'pedro', name: 'Pedro Souza', classGroupIds: ['sub9', 'sub13'] }]);
    supabaseMock.mockSetSessions([
      { id: 't1', class_group_id: 'sub9', date: '2026-10-27' },
      { id: 't2', class_group_id: 'sub13', date: '2026-10-28' },
      { id: 't3', class_group_id: 'sub9', date: '2026-10-29' },
      { id: 't4', class_group_id: 'sub9', date: '2026-11-03' },
      { id: 't5', class_group_id: 'sub13', date: '2026-11-04' },
    ]);
    supabaseMock.mockSetAttendance([
      { session_id: 't1', student_id: 'pedro', status: 'present' },
      { session_id: 't2', student_id: 'pedro', status: 'present' },
      { session_id: 't3', student_id: 'pedro', status: 'present' },
      { session_id: 't4', student_id: 'pedro', status: 'absent' },
      { session_id: 't5', student_id: 'pedro', status: 'present' },
    ]);
    await openStudent('Pedro Souza');

    expect(await screen.findByRole('header', { name: 'Sequência de presença' })).toBeOnTheScreen();
    expect(await screen.findByLabelText('Sequência atual: 1 treino seguido')).toBeOnTheScreen();
    expect(screen.getByLabelText('Maior sequência: 3 treinos seguidos')).toBeOnTheScreen();
  });

  it('sem chamadas, a sequência diz quando começa', async () => {
    mockSetStudents([{ id: 'pedro', name: 'Pedro Souza', classGroupIds: ['sub9'] }]);
    await openStudent('Pedro Souza');
    expect(
      await screen.findByText('A sequência começa no próximo treino com presença.'),
    ).toBeOnTheScreen();
  });

  it('abre com os dados, avisa dos irmãos, salva e volta para a lista', async () => {
    mockSetStudents([
      {
        id: 'pedro',
        name: 'Pedro Souza',
        birth_date: '2017-03-12',
        guardian: { name: 'Carla Souza', phone: '+5512991234567', email: 'carla@example.test' },
        classGroupIds: ['sub9'],
      },
      {
        id: 'ana',
        name: 'Ana Souza',
        guardian: { name: 'Carla Souza', phone: '+5512991234567' },
        classGroupIds: ['sub9'],
      },
    ]);
    await openStudent('Pedro Souza');

    expect(screen.getByLabelText('Nome do aluno').props.value).toBe('Pedro Souza');
    expect(screen.getByLabelText('Telefone ou WhatsApp do responsável').props.value).toBe(
      '(12) 99123-4567',
    );
    expect(screen.getByLabelText('Nome do responsável').props.value).toBe('Carla Souza');
    // Com dado opcional preenchido, "Mais dados" já vem aberto.
    expect(screen.getByLabelText('Data de nascimento (opcional)').props.value).toBe('12/03/2017');
    expect(
      screen.getByText('Os dados do responsável valem também para Ana Souza.'),
    ).toBeOnTheScreen();

    await fill('Nome do responsável', 'Carla Souza Lima');
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar aluno' }));
    await screen.findByRole('header', { name: 'Alunos' });
    expect(mockGetGuardians()).toEqual([expect.objectContaining({ name: 'Carla Souza Lima' })]);
  });

  it('telefone de outro responsável: explica sem mostrar o detalhe do banco', async () => {
    mockSetStudents([
      {
        name: 'Pedro Souza',
        guardian: { name: 'Carla', phone: '+5512991234567' },
        classGroupIds: ['sub9'],
      },
      {
        name: 'Lucas Prado',
        guardian: { name: 'Roberto', phone: '+5512991234568' },
        classGroupIds: ['sub9'],
      },
    ]);
    await openStudent('Pedro Souza');
    await fill('Telefone ou WhatsApp do responsável', '12991234568');
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar aluno' }));
    expect(
      await screen.findByText(
        'Esse telefone já é de outro responsável da escola. Confira o número e tente de novo.',
      ),
    ).toBeOnTheScreen();
  });

  it('adicionar a outra turma mostra só as turmas em que o aluno não está', async () => {
    mockSetStudents([{ id: 'pedro', name: 'Pedro Souza', classGroupIds: ['sub9'] }]);
    await openStudent('Pedro Souza');

    await fireEvent.press(screen.getByRole('button', { name: 'Adicionar a outra turma' }));
    await screen.findByRole('header', { name: 'Adicionar a uma turma' });
    expect(screen.getAllByRole('radio').map((row) => row.props.accessibilityLabel)).toEqual([
      'Sub-13 noite, Seg, Qua e Sex, 18h30 às 20h',
    ]);
    await fireEvent.press(screen.getByRole('button', { name: 'Adicionar à turma' }));
    expect(screen.getByText('Escolha a turma.')).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('radio', { name: /^Sub-13 noite/ }));
    await fireEvent.press(screen.getByRole('button', { name: 'Adicionar à turma' }));
    await screen.findByRole('header', { name: 'Aluno' });
    expect(mockOpenClassGroupIds('pedro')).toEqual(['sub13', 'sub9']);
    expect(
      await screen.findByRole('button', { name: 'Tirar da turma Sub-13 noite' }),
    ).toBeOnTheScreen();
  });

  it('trocar de turma encerra uma e abre a outra', async () => {
    mockSetStudents([{ id: 'pedro', name: 'Pedro Souza', classGroupIds: ['sub9'] }]);
    await openStudent('Pedro Souza');

    await fireEvent.press(
      screen.getByRole('button', { name: 'Trocar Sub-9 manhã por outra turma' }),
    );
    await screen.findByRole('header', { name: 'Trocar de turma' });
    expect(
      screen.getByText('Pedro Souza sai de Sub-9 manhã e entra na turma escolhida.'),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('radio', { name: /^Sub-13 noite/ }));
    await fireEvent.press(screen.getByRole('button', { name: 'Trocar de turma' }));

    await screen.findByRole('header', { name: 'Aluno' });
    expect(mockOpenClassGroupIds('pedro')).toEqual(['sub13']);
    expect(mockGetEnrollments()).toEqual([
      expect.objectContaining({ class_group_id: 'sub9', end_date: '2026-11-04' }),
      expect.objectContaining({ class_group_id: 'sub13', end_date: null }),
    ]);
  });

  it('tirar de uma das turmas é direto; da última, avisa e oferece trocar ou inativar', async () => {
    mockSetStudents([{ id: 'pedro', name: 'Pedro Souza', classGroupIds: ['sub9', 'sub13'] }]);
    await openStudent('Pedro Souza');

    await fireEvent.press(screen.getByRole('button', { name: 'Tirar da turma Sub-13 noite' }));
    await waitFor(() => expect(mockOpenClassGroupIds('pedro')).toEqual(['sub9']));
    expect(screen.queryByTestId('confirm-card')).toBeNull();

    await fireEvent.press(
      await screen.findByRole('button', { name: 'Tirar da turma Sub-9 manhã' }),
    );
    expect(screen.getByRole('header', { name: 'Tirar da última turma?' })).toBeOnTheScreen();
    // Com o cartão aberto, o "Inativar aluno" do rodapé some: só o do cartão fica.
    expect(screen.getAllByRole('button', { name: 'Inativar aluno' })).toHaveLength(1);
    expect(
      within(screen.getByTestId('confirm-card')).getByRole('button', { name: 'Inativar aluno' }),
    ).toBeOnTheScreen();
    expect(screen.getByText(/^Pedro Souza vai ficar sem turma\./)).toBeOnTheScreen();
    expect(mockOpenClassGroupIds('pedro')).toEqual(['sub9']);

    await fireEvent.press(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByTestId('confirm-card')).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'Tirar da turma Sub-9 manhã' }));
    await fireEvent.press(
      within(screen.getByTestId('confirm-card')).getByRole('button', { name: 'Inativar aluno' }),
    );
    expect(
      await screen.findByText('Aluno inativo: não aparece nas turmas nem na chamada.'),
    ).toBeOnTheScreen();
    expect(mockGetStudents()[0]?.active).toBe(false);
    expect(mockOpenClassGroupIds('pedro')).toEqual([]);
  });

  it('inativar pede confirmação; reativar deixa o aluno sem turma', async () => {
    mockSetStudents([{ id: 'pedro', name: 'Pedro Souza', classGroupIds: ['sub9'] }]);
    await openStudent('Pedro Souza');

    await fireEvent.press(screen.getByRole('button', { name: 'Inativar aluno' }));
    expect(screen.getByRole('header', { name: 'Inativar Pedro Souza?' })).toBeOnTheScreen();
    expect(screen.getAllByRole('button', { name: 'Inativar aluno' })).toHaveLength(1);
    expect(mockGetStudents()[0]?.active).toBe(true);
    await fireEvent.press(screen.getByRole('button', { name: 'Inativar aluno' }));

    await fireEvent.press(await screen.findByRole('button', { name: 'Reativar aluno' }));
    expect(await screen.findByText('Sem turma no momento.')).toBeOnTheScreen();
    expect(mockGetStudents()[0]?.active).toBe(true);
    expect(mockOpenClassGroupIds('pedro')).toEqual([]);
    expect(screen.getByRole('button', { name: 'Adicionar a uma turma' })).toBeOnTheScreen();
  });

  describe('inativar com cobranças em aberto', () => {
    const today = supabaseMock.mockToday();
    /** Pendente vencida (aparece como atrasada), atrasada, paga e cancelada. */
    function withInvoices() {
      mockSetStudents([{ id: 'pedro', name: 'Pedro Souza', classGroupIds: ['sub9'] }]);
      supabaseMock.mockSetInvoices([
        {
          id: 'out',
          student_id: 'pedro',
          reference_month: '2026-10-01',
          due_date: '2026-10-10',
          status: 'overdue',
          amount_cents: 15000,
        },
        {
          id: 'nov',
          student_id: 'pedro',
          reference_month: '2026-11-01',
          due_date: '2026-11-10',
          status: 'pending',
          amount_cents: 12750,
        },
        {
          id: 'set',
          student_id: 'pedro',
          reference_month: '2026-09-01',
          due_date: '2026-09-10',
          status: 'paid_manual',
          method: 'manual',
          paid_at: '2026-09-10T15:00:00Z',
          paid_amount_cents: 15000,
        },
        {
          id: 'ago',
          student_id: 'pedro',
          reference_month: '2026-08-01',
          due_date: '2026-08-10',
          status: 'cancelled',
          cancelled_at: '2026-08-11T15:00:00Z',
        },
        // De outro aluno: não entra na lista nem é cancelada.
        { id: 'outro', student_id: 'ana', status: 'pending' },
      ]);
    }
    const statusOf = (id: string) =>
      supabaseMock.mockGetInvoices().find((row) => row.id === id)?.status;
    const deactivateCalls = () =>
      jest
        .mocked(supabaseMock.supabase.rpc)
        .mock.calls.filter(([fn]) => fn === 'deactivate_student');

    it('lista só as em aberto, com mês, vencimento, valor e situação', async () => {
      withInvoices();
      await openStudent('Pedro Souza');
      await fireEvent.press(screen.getByRole('button', { name: 'Inativar aluno' }));

      const card = await screen.findByTestId('confirm-card');
      expect(within(card).getByRole('header', { name: 'Inativar Pedro Souza?' })).toBeOnTheScreen();
      expect(
        within(card).getByText(
          /^O aluno sai de todas as turmas e tem 2 cobranças em aberto \(R\$\s277,50 no total\)\./,
        ),
      ).toBeOnTheScreen();
      const rows = within(card).getByTestId('open-invoices');
      // Da mais antiga para a mais nova; a pendente vencida já aparece como atrasada.
      const novStatus = '2026-11-10' < today ? 'Atrasado' : 'Pendente';
      expect(
        within(rows)
          .getAllByLabelText(/^Mensalidade/)
          .map((row) => String(row.props.accessibilityLabel)),
      ).toEqual([
        expect.stringMatching(
          /^Mensalidade de outubro de 2026, Vence 10\/10, R\$\s150,00, Atrasado$/,
        ),
        expect.stringMatching(
          new RegExp(`^Mensalidade de novembro de 2026, Vence 10/11, R\\$\\s127,50, ${novStatus}$`),
        ),
      ]);
      expect(within(card).getByRole('button', { name: 'Não inativar' })).toBeOnTheScreen();

      await fireEvent.press(within(card).getByRole('button', { name: 'Não inativar' }));
      expect(screen.queryByTestId('confirm-card')).toBeNull();
      expect(mockGetStudents()[0]?.active).toBe(true);
      expect(deactivateCalls()).toHaveLength(0);
    });

    it('"Inativar e cancelar as cobranças": inativa e cancela só as em aberto, numa chamada', async () => {
      withInvoices();
      await openStudent('Pedro Souza');
      await fireEvent.press(screen.getByRole('button', { name: 'Inativar aluno' }));
      await fireEvent.press(
        await screen.findByRole('button', { name: 'Inativar e cancelar as cobranças' }),
      );

      expect(await screen.findByText('Aluno inativado. 2 cobranças canceladas.')).toBeOnTheScreen();
      expect(deactivateCalls()).toEqual([
        ['deactivate_student', { p_student_id: 'pedro', p_cancel_open_invoices: true }],
      ]);
      expect(mockGetStudents()[0]?.active).toBe(false);
      expect(mockOpenClassGroupIds('pedro')).toEqual([]);
      expect(['out', 'nov', 'set', 'ago', 'outro'].map(statusOf)).toEqual([
        'cancelled',
        'cancelled',
        'paid_manual',
        'cancelled',
        'pending',
      ]);
    });

    it('"Inativar e manter": inativa e as cobranças continuam em aberto', async () => {
      withInvoices();
      await openStudent('Pedro Souza');
      await fireEvent.press(screen.getByRole('button', { name: 'Inativar aluno' }));
      await fireEvent.press(await screen.findByRole('button', { name: 'Inativar e manter' }));

      expect(
        await screen.findByText('Aluno inativado. As cobranças em aberto continuam no Financeiro.'),
      ).toBeOnTheScreen();
      expect(deactivateCalls()).toEqual([
        ['deactivate_student', { p_student_id: 'pedro', p_cancel_open_invoices: false }],
      ]);
      expect(mockGetStudents()[0]?.active).toBe(false);
      expect(['out', 'nov'].map(statusOf)).toEqual(['overdue', 'pending']);
    });

    it('pela última turma: com cobrança em aberto, abre a escolha em vez de inativar direto', async () => {
      withInvoices();
      await openStudent('Pedro Souza');
      await fireEvent.press(screen.getByRole('button', { name: 'Tirar da turma Sub-9 manhã' }));
      await fireEvent.press(
        within(screen.getByTestId('confirm-card')).getByRole('button', { name: 'Inativar aluno' }),
      );
      expect(
        await screen.findByRole('button', { name: 'Inativar e cancelar as cobranças' }),
      ).toBeOnTheScreen();
      expect(mockGetStudents()[0]?.active).toBe(true);
      expect(deactivateCalls()).toHaveLength(0);
    });

    it('sem cobrança em aberto: a confirmação de sempre, também pela função do banco', async () => {
      mockSetStudents([{ id: 'pedro', name: 'Pedro Souza', classGroupIds: ['sub9'] }]);
      supabaseMock.mockSetInvoices([{ student_id: 'pedro', status: 'cancelled' }]);
      await openStudent('Pedro Souza');
      await fireEvent.press(screen.getByRole('button', { name: 'Inativar aluno' }));
      const card = await screen.findByTestId('confirm-card');
      expect(within(card).queryByTestId('open-invoices')).toBeNull();
      await fireEvent.press(within(card).getByRole('button', { name: 'Inativar aluno' }));
      expect(await screen.findByText('Aluno inativado.')).toBeOnTheScreen();
      expect(deactivateCalls()).toEqual([
        ['deactivate_student', { p_student_id: 'pedro', p_cancel_open_invoices: false }],
      ]);
    });

    it('erro ao inativar: avisa, o aluno continua ativo e a escolha continua aberta', async () => {
      withInvoices();
      await openStudent('Pedro Souza');
      await fireEvent.press(screen.getByRole('button', { name: 'Inativar aluno' }));
      await screen.findByTestId('open-invoices');
      jest
        .mocked(supabaseMock.supabase.rpc)
        .mockResolvedValueOnce({ data: null, error: { message: 'x' }, status: 0 } as never);
      await fireEvent.press(
        screen.getByRole('button', { name: 'Inativar e cancelar as cobranças' }),
      );
      expect(await screen.findByText(NETWORK_ERROR_MESSAGE)).toBeOnTheScreen();
      expect(mockGetStudents()[0]?.active).toBe(true);
      expect(statusOf('out')).toBe('overdue');
      expect(screen.getByTestId('open-invoices')).toBeOnTheScreen();
    });
  });

  it('aluno que não existe (ou de outra escola): avisa e oferece tentar de novo', async () => {
    await openList();
    await act(() => router.push('/alunos/nao-existe'));
    expect(
      await screen.findByText('Não encontramos esse aluno. Volte para a lista e tente de novo.'),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeOnTheScreen();
  });

  it('owner: data de nascimento e CPF vêm de student_personal_data', async () => {
    mockSetStudents([
      { id: 'pedro', name: 'Pedro Souza', document: '52998224725', classGroupIds: ['sub9'] },
    ]);
    await openStudent('Pedro Souza');
    expect(screen.getByLabelText('CPF do aluno (opcional)').props.value).toBe('529.982.247-25');
    const studentSelects = mockGetSelects().filter(([table]) => table === 'students');
    expect(studentSelects.some(([, columns]) => columns.includes('student_personal_data'))).toBe(
      true,
    );
  });

  it('coach: a tela do aluno nem pede data de nascimento e CPF', async () => {
    mockSetSchool({ id: 'escola-a', name: 'Escolinha Bola de Ouro' }, 'coach');
    mockSetStudents([{ id: 'pedro', name: 'Pedro Souza', classGroupIds: ['sub9'] }]);
    mockHideGuardians();
    await openList();
    await fireEvent.press(await screen.findByRole('button', { name: /^Pedro Souza/ }));
    await screen.findByText(
      'Os dados do responsável aparecem só para o dono e os administradores.',
    );
    const columns = mockGetSelects()
      .filter(([table]) => table === 'students')
      .map(([, selected]) => selected)
      .join(' ');
    expect(columns).not.toMatch(/student_personal_data|birth_date|document/);
  });

  it('quem não vê o responsável (coach): nome e turmas, sem formulário', async () => {
    mockSetStudents([{ id: 'pedro', name: 'Pedro Souza', classGroupIds: ['sub9'] }]);
    mockHideGuardians();
    await openList();
    await fireEvent.press(await screen.findByRole('button', { name: /^Pedro Souza/ }));
    expect(
      await screen.findByText(
        'Os dados do responsável aparecem só para o dono e os administradores.',
      ),
    ).toBeOnTheScreen();
    expect(screen.queryByLabelText('Nome do aluno')).toBeNull();
  });
});
