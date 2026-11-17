import { overdueMessage } from '@futfuture/shared';
import { fireEvent, screen, waitFor, within } from 'expo-router/testing-library';
import { Linking, StyleSheet } from 'react-native';
import type { FinanceSource, FinanceSummary } from '../src/finance/financeSummary';
import { renderApp } from '../test/renderApp';
import { supabaseMock } from '../test/supabaseMock';

jest.mock('../src/students/guardianLinkApi', () => ({
  guardianLinkApi: {
    issueGuardianLink: jest.fn(async () => ({
      data: {
        url: 'http://localhost:8081/responsavel#LinkDeTeste',
        expiresAt: '2026-12-17T13:00:00Z',
      },
      error: null,
    })),
    revokeGuardianLinks: jest.fn(),
    openUrl: jest.fn(),
  },
}));
jest.mock('../src/lib/supabase');

let mockNow = new Date('2026-11-04T14:00:00Z');
jest.mock('../src/lib/clock', () => ({ now: () => mockNow }));

let mockDemo = false;
jest.mock('../src/lib/env', () => ({
  ...jest.requireActual('../src/lib/env'),
  isDemoMode: () => mockDemo,
}));

// A fonte do financeiro como o app escolhe (demonstração ou real); a real dá para trocar aqui
// para simular a tarefa 10.
let mockRealFinance: FinanceSummary | null = null;
jest.mock('../src/finance/financeSummary', () => {
  const actual = jest.requireActual<typeof import('../src/finance/financeSummary')>(
    '../src/finance/financeSummary',
  );
  const demo = jest.requireActual<typeof import('../src/finance/demoFinance')>(
    '../src/finance/demoFinance',
  );
  const real: FinanceSource = async () => mockRealFinance;
  return { ...actual, financeSource: () => (mockDemo ? demo.demoFinanceSource : real) };
});

const {
  mockGetSelects,
  mockHideGuardians,
  mockReset,
  mockSession,
  mockSetAttendance,
  mockSetClassGroups,
  mockSetSchool,
  mockSetSession,
  mockSetSessions,
  mockSetStudents,
  supabase,
} = supabaseMock;

let openURL: jest.SpyInstance;

beforeEach(() => {
  mockDemo = false;
  mockRealFinance = null;
  mockNow = new Date('2026-11-04T14:00:00Z');
  mockReset();
  mockSetSession(mockSession());
  mockSetSchool({ id: 'escola-a', name: 'Escolinha Bola de Ouro' });
  openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
});

afterEach(() => {
  openURL.mockRestore();
});

describe('Início', () => {
  it('topo: data e saudação no fuso da escola, resumo do dia e as ações', async () => {
    // 23h30 de terça em São Paulo = 02h30 de quarta em UTC: o dia e a saudação são os da escola.
    mockNow = new Date('2026-11-04T02:30:00Z');
    await renderApp('/');

    expect(await screen.findByRole('header', { name: 'Boa noite' })).toBeOnTheScreen();
    // Mesma data na web e no celular: "TERÇA, 3 DE NOVEMBRO" (caixa alta pelo estilo); o leitor
    // de tela ouve a data completa.
    const date = screen.getByText('terça, 3 de novembro');
    expect(date).toHaveAccessibleName('terça-feira, 3 de novembro');
    expect(StyleSheet.flatten(date.props.style)).toMatchObject({ textTransform: 'uppercase' });
    await waitFor(() =>
      expect(
        within(screen.getByTestId('frame-header')).getByText('Nenhum treino hoje.'),
      ).toBeOnTheScreen(),
    );
    // O nome da escola sai do topo (já está no cartão do menu).
    expect(screen.queryByText('Escolinha Bola de Ouro')).toBeNull();
    expect(screen.getByRole('button', { name: 'Novo aluno' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Fazer chamada' })).toBeOnTheScreen();
    expect(screen.getByLabelText('Buscar aluno ou turma')).toBeOnTheScreen();
  });

  it('Fazer chamada abre a chamada e Novo aluno abre o cadastro', async () => {
    const app = await renderApp('/');
    await fireEvent.press(await screen.findByRole('button', { name: 'Fazer chamada' }));
    expect(await screen.findByRole('header', { name: 'Chamada' })).toBeOnTheScreen();
    expect(app.getPathname()).toBe('/chamada');

    await fireEvent.press(screen.getByRole('tab', { name: 'Início' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Novo aluno' }));
    expect(await screen.findByRole('header', { name: 'Novo aluno' })).toBeOnTheScreen();
    expect(app.getPathname()).toBe('/alunos/novo');
  });

  it('sem o cartão de atalhos: a barra inferior (e o menu lateral, na web larga) faz isso', async () => {
    await renderApp('/');
    await screen.findByRole('header', { name: 'Treinos de hoje' });
    expect(screen.queryByRole('header', { name: 'Atalhos' })).toBeNull();
    expect(screen.getByRole('tab', { name: 'Turmas' })).toBeOnTheScreen();
  });
});

describe('Início: modo demonstração', () => {
  it('o catálogo de componentes aparece em desenvolvimento', async () => {
    await renderApp('/');
    expect(
      await screen.findByRole('button', { name: 'Catálogo de componentes' }),
    ).toBeOnTheScreen();
  });

  it('no modo demonstração, sem o catálogo', async () => {
    mockDemo = true;
    await renderApp('/');
    await screen.findByRole('header', { name: /^Bo(m dia|a tarde|a noite)$/ });
    expect(screen.queryByRole('button', { name: 'Catálogo de componentes' })).toBeNull();
  });
});

/**
 * Escola de quarta, 4/11, 8h30 em São Paulo: o Sub-9 manhã (8h às 9h) está acontecendo, com a
 * chamada já salva; o Sub-13 noite é mais tarde. Na segunda (2/11), uma chamada do Sub-13.
 */
function seedSchool() {
  mockNow = new Date('2026-11-04T11:30:00Z');
  mockSetClassGroups([
    {
      id: 'sub9',
      name: 'Sub-9 manhã',
      weekdays: [3, 5],
      start_time: '08:00:00',
      end_time: '09:00:00',
    },
    {
      id: 'sub13',
      name: 'Sub-13 noite',
      weekdays: [1, 3],
      start_time: '18:30:00',
      end_time: '19:30:00',
    },
    { id: 'sub11', name: 'Sub-11', weekdays: [2], start_time: '17:00:00', end_time: '18:00:00' },
  ]);
  mockSetStudents([
    { id: 'ana', name: 'Ana Lima', classGroupIds: ['sub9'], created_at: '2026-11-02T12:00:00Z' },
    { id: 'bia', name: 'Bia Souza', classGroupIds: ['sub9'], created_at: '2026-11-03T12:00:00Z' },
    { id: 'caio', name: 'Caio Rocha', classGroupIds: ['sub9', 'sub13'] },
    { id: 'davi', name: 'Davi Rocha', classGroupIds: ['sub13'] },
    // Cadastrado em 31/10 às 23h30 em São Paulo (01/11 em UTC): é de outubro para a escola.
    { id: 'edu', name: 'Edu Alves', classGroupIds: ['sub13'], created_at: '2026-11-01T02:30:00Z' },
    { id: 'fabio', name: 'Fábio Inativo', active: false },
  ]);
  mockSetSessions([
    { id: 's-seg', class_group_id: 'sub13', date: '2026-11-02' },
    { id: 's-hoje', class_group_id: 'sub9', date: '2026-11-04' },
  ]);
  mockSetAttendance([
    { session_id: 's-seg', student_id: 'caio', status: 'present' },
    { session_id: 's-seg', student_id: 'davi', status: 'present' },
    { session_id: 's-seg', student_id: 'edu', status: 'absent' },
    { session_id: 's-hoje', student_id: 'ana', status: 'present' },
    { session_id: 's-hoje', student_id: 'bia', status: 'present' },
    { session_id: 's-hoje', student_id: 'caio', status: 'present' },
  ]);
}

describe('Início: cartões de resumo', () => {
  beforeEach(seedSchool);

  it('alunos ativos com os novos do mês (no fuso da escola) e a presença da semana', async () => {
    await renderApp('/');
    const students = await screen.findByLabelText('5 alunos ativos, 2 novos este mês');
    expect(students).toBeOnTheScreen();
    // 5 presentes de 6 na semana = 83%.
    expect(screen.getByLabelText(/^Presença da semana: 83%\./)).toHaveAccessibleName(
      'Presença da semana: 83%. segunda-feira: 2 de 3 presentes. quarta-feira: 3 de 3 presentes',
    );
  });

  it('sem financeiro: "Chamadas de hoje" e "Sumidos dos treinos" no lugar dos de dinheiro', async () => {
    await renderApp('/');
    expect(await screen.findByLabelText('Chamadas de hoje: 1 de 2 feitas')).toBeOnTheScreen();
    expect(await screen.findByTestId('card-missing-count')).toBeOnTheScreen();
    expect(screen.queryByTestId('card-received')).toBeNull();
    expect(screen.queryByTestId('card-overdue')).toBeNull();
  });

  it('modo demonstração: recebido do mês e atrasados, com o selo "Demonstração"', async () => {
    mockDemo = true;
    await renderApp('/');
    const received = await screen.findByTestId('card-received');
    expect(within(received).getByText('Recebido em novembro')).toBeOnTheScreen();
    // 5 ativos × R$ 150,00 = R$ 750,00; 80% pagos = 4.
    expect(within(received).getByText('R$ 600,00')).toBeOnTheScreen();
    expect(within(received).getByText('de R$ 750,00 esperados')).toBeOnTheScreen();
    expect(within(received).getByText('4 pagos')).toBeOnTheScreen();
    expect(within(received).getByTestId('demo-tag')).toBeOnTheScreen();
    const overdue = screen.getByTestId('card-overdue');
    expect(within(overdue).getByText('1')).toBeOnTheScreen();
    expect(within(overdue).getByTestId('demo-tag')).toBeOnTheScreen();
    expect(screen.queryByTestId('card-today-attendance')).toBeNull();
  });

  it('fonte real (tarefa 10): os cartões de dinheiro sem o selo de demonstração', async () => {
    mockRealFinance = {
      month: '2026-11-04',
      receivedCents: 630000,
      expectedCents: 810000,
      paidCount: 42,
      pendingCount: 8,
      overdue: [],
      demo: false,
    };
    await renderApp('/');
    const received = await screen.findByTestId('card-received');
    expect(within(received).getByText('R$ 6.300,00')).toBeOnTheScreen();
    expect(within(received).getByText('8 pendentes')).toBeOnTheScreen();
    expect(screen.queryByTestId('demo-tag')).toBeNull();
    expect(screen.getByText('Nenhuma mensalidade atrasada.')).toBeOnTheScreen();
  });

  it('coach: nada de dinheiro, mesmo no modo demonstração', async () => {
    mockDemo = true;
    mockSetSchool({ id: 'escola-a', name: 'Escolinha Bola de Ouro' }, 'coach');
    mockHideGuardians();
    await renderApp('/');
    expect(await screen.findByTestId('card-today-attendance')).toBeOnTheScreen();
    expect(screen.queryByTestId('card-received')).toBeNull();
    expect(screen.queryByTestId('card-overdue')).toBeNull();
  });

  it('"Cobrar pelo WhatsApp" abre a lista; cada linha abre a mensagem aprovada e fica marcada', async () => {
    mockDemo = true;
    await renderApp('/');
    await fireEvent.press(await screen.findByRole('button', { name: 'Cobrar pelo WhatsApp' }));
    const panel = await screen.findByTestId('whatsapp-panel');
    const button = await within(panel).findByRole('button', { name: /^Cobrar o responsável de / });
    const name = String(button.props.accessibilityLabel).replace('Cobrar o responsável de ', '');
    await fireEvent.press(button);
    const text = overdueMessage(
      {
        guardianName: `Responsável de ${name}`,
        schoolName: 'Escolinha Bola de Ouro',
        studentName: name,
        // Hoje 4/11, antes do dia 10: venceu em 10/10.
        dueDate: '2026-10-10',
        amountCents: 15000,
      },
      // Tarefa 17: a cobrança leva o link da página do responsável.
      'http://localhost:8081/responsavel#LinkDeTeste',
    );
    expect(text).toContain('A mensalidade de outubro de');
    expect(text).toContain('http://localhost:8081/responsavel#LinkDeTeste');
    expect(openURL).toHaveBeenCalledWith(expect.stringContaining(encodeURIComponent(text)));
    expect(await within(panel).findByText('Aberto no WhatsApp')).toBeOnTheScreen();
  });
});

describe('Início: treinos de hoje e sequências', () => {
  beforeEach(seedSchool);

  it('subtítulo do topo com o resumo do dia', async () => {
    await renderApp('/');
    expect(
      await screen.findByText('2 treinos hoje. O treino do Sub-9 manhã já começou.'),
    ).toBeOnTheScreen();
  });

  it('o treino acontecendo tem "Agora", o placar e "Continuar"; o de mais tarde, "Mais tarde"', async () => {
    const app = await renderApp('/');
    const now = await screen.findByTestId('today-sub9');
    expect(within(now).getByText('8:00')).toBeOnTheScreen();
    expect(within(now).getByText('Agora')).toBeOnTheScreen();
    expect(within(now).getByText('3 alunos · 8h às 9h')).toBeOnTheScreen();
    expect(within(now).getByText('Chamada: 3 de 3 presentes')).toBeOnTheScreen();
    const later = screen.getByTestId('today-sub13');
    expect(within(later).getByText('Mais tarde')).toBeOnTheScreen();
    expect(screen.queryByTestId('today-sub11')).toBeNull();

    await fireEvent.press(
      within(now).getByRole('button', { name: 'Continuar a chamada do Sub-9 manhã' }),
    );
    await waitFor(() => expect(app.getPathname()).toBe('/chamada/sub9/2026-11-04'));
  });

  it('maiores sequências: mais treinos seguidos primeiro, empate em ordem alfabética', async () => {
    await renderApp('/');
    const card = await screen.findByTestId('top-streaks');
    await waitFor(() =>
      expect(
        within(card)
          .getAllByTestId(/^streak-/)
          .map((row) => row.props.testID),
      ).toEqual(['streak-caio', 'streak-ana', 'streak-bia']),
    );
    expect(within(card).getByLabelText('1º, Caio Rocha, 2 treinos seguidos')).toBeOnTheScreen();
  });
});

describe('Início: sumidos dos treinos', () => {
  beforeEach(() => {
    mockSetClassGroups([
      { id: 'sub9', name: 'Sub-9 manhã', start_time: '08:00:00' },
      { id: 'sub13', name: 'Sub-13 noite', start_time: '18:30:00' },
    ]);
    mockSetStudents([
      {
        id: 'ana',
        name: 'Ana Lima',
        classGroupIds: ['sub9'],
        guardian: { name: 'Mariana Lima Souza', phone: '+5512991234567' },
      },
      { id: 'bia', name: 'Bia Souza', classGroupIds: ['sub9'] },
      { id: 'caio', name: 'Caio Rocha', classGroupIds: ['sub9', 'sub13'] },
      { id: 'davi', name: 'Davi Rocha', classGroupIds: ['sub13'] },
      { id: 'edu', name: 'Edu Inativo', active: false },
    ]);
    mockSetSessions([
      { id: 'm1', class_group_id: 'sub9', date: '2026-10-28' },
      { id: 'm2', class_group_id: 'sub9', date: '2026-10-30' },
      { id: 'n1', class_group_id: 'sub13', date: '2026-10-26' },
      { id: 'n2', class_group_id: 'sub13', date: '2026-10-28' },
      { id: 'n3', class_group_id: 'sub13', date: '2026-11-02' },
    ]);
    mockSetAttendance([
      // Ana: faltou às 2 últimas da Sub-9.
      { session_id: 'm1', student_id: 'ana', status: 'absent' },
      { session_id: 'm2', student_id: 'ana', status: 'absent' },
      // Bia: a justificada tira da lista.
      { session_id: 'm1', student_id: 'bia', status: 'absent' },
      { session_id: 'm2', student_id: 'bia', status: 'excused' },
      // Caio: faltou na Sub-9, mas veio na Sub-13.
      { session_id: 'm1', student_id: 'caio', status: 'absent' },
      { session_id: 'm2', student_id: 'caio', status: 'absent' },
      { session_id: 'n3', student_id: 'caio', status: 'present' },
      // Davi: 3 faltas seguidas na Sub-13.
      { session_id: 'n1', student_id: 'davi', status: 'absent' },
      { session_id: 'n2', student_id: 'davi', status: 'absent' },
      { session_id: 'n3', student_id: 'davi', status: 'absent' },
      // Edu: inativo, nunca aparece.
      { session_id: 'm1', student_id: 'edu', status: 'absent' },
      { session_id: 'm2', student_id: 'edu', status: 'absent' },
    ]);
  });

  /** Nomes da lista, na ordem da tela. */
  function missingNames() {
    return screen
      .getAllByTestId(/^missing-/)
      .filter((row) => row.props.testID !== 'missing-students')
      .map((row) => String(row.props.testID).replace('missing-', ''));
  }

  it('lista quem sumiu de todas as turmas, com mais faltas primeiro', async () => {
    await renderApp('/');
    expect(await screen.findByRole('header', { name: 'Sumidos dos treinos' })).toBeOnTheScreen();
    await waitFor(() => expect(missingNames()).toEqual(['davi', 'ana']));
    expect(
      screen.getByText(
        '2 alunos faltaram a 2 ou mais treinos seguidos. Uma mensagem agora costuma trazer de volta.',
      ),
    ).toBeOnTheScreen();
    expect(screen.getByTestId('missing-davi')).toHaveAccessibleName(
      'Davi Rocha, Sub-13 noite, Faltou aos 3 últimos treinos',
    );
    expect(screen.getByTestId('missing-ana')).toHaveAccessibleName(
      'Ana Lima, Sub-9 manhã, Faltou aos 2 últimos treinos',
    );
    expect(screen.queryByText('Edu Inativo')).toBeNull();
    expect(screen.queryByTestId('missing-bia')).toBeNull();
    expect(screen.queryByTestId('missing-caio')).toBeNull();
  });

  it('owner: "Mandar mensagem aos pais" abre a lista; a mensagem sai com o telefone e o texto aprovados', async () => {
    await renderApp('/');
    await fireEvent.press(await screen.findByRole('button', { name: 'Mandar mensagem aos pais' }));
    const button = await screen.findByRole('button', {
      name: 'Mandar mensagem para o responsável de Ana Lima',
    });
    await fireEvent.press(button);
    const text =
      'Oi, Mariana! Aqui é da Escolinha Bola de Ouro. Sentimos falta de Ana nos últimos ' +
      'treinos. Está tudo bem? Se precisar de alguma coisa, é só falar.';
    expect(openURL).toHaveBeenCalledWith(
      `https://wa.me/5512991234567?text=${encodeURIComponent(text)}`,
    );
    // A linha fica marcada só enquanto o painel está aberto.
    const row = screen.getByTestId('whatsapp-ana');
    expect(within(row).getByText('Aberto no WhatsApp')).toBeOnTheScreen();
    // O botão sai; o aviso fica embaixo do nome, sem espremê-lo.
    expect(within(row).queryByRole('button', { name: /^Mandar mensagem/ })).toBeNull();
    expect(within(row).getByText('Ana Lima')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Fechar' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Mandar mensagem aos pais' }));
    expect(
      await screen.findByRole('button', { name: 'Mandar mensagem para o responsável de Ana Lima' }),
    ).toBeOnTheScreen();
  });

  it('a lista: nome e botão lado a lado na janela larga; botão embaixo do nome quando não cabem', async () => {
    await renderApp('/');
    await fireEvent.press(await screen.findByRole('button', { name: 'Mandar mensagem aos pais' }));
    await screen.findByRole('button', { name: 'Mandar mensagem para o responsável de Ana Lima' });
    const list = screen.getByTestId('whatsapp-list');
    const direction = () =>
      StyleSheet.flatten(screen.getByTestId('whatsapp-ana').props.style).flexDirection;
    // Janela de 560 px: 528 de lista.
    await fireEvent(list, 'layout', { nativeEvent: { layout: { width: 528, height: 400 } } });
    expect(direction()).toBe('row');
    // Celular ou janela estreita (o caso do print da tarefa 31): 358 de lista.
    await fireEvent(list, 'layout', { nativeEvent: { layout: { width: 358, height: 400 } } });
    expect(direction()).toBe('column');
    const row = screen.getByTestId('whatsapp-ana');
    expect(within(row).getByText('Ana Lima')).toBeOnTheScreen();
    expect(
      within(row).getByRole('button', { name: 'Mandar mensagem para o responsável de Ana Lima' }),
    ).toBeOnTheScreen();
  });

  it('se o WhatsApp não abre, avisa', async () => {
    openURL.mockRejectedValueOnce(new Error('sem WhatsApp'));
    await renderApp('/');
    await fireEvent.press(await screen.findByRole('button', { name: 'Mandar mensagem aos pais' }));
    await fireEvent.press(
      await screen.findByRole('button', { name: 'Mandar mensagem para o responsável de Ana Lima' }),
    );
    expect(await screen.findByText(/Não deu para abrir o WhatsApp/)).toBeOnTheScreen();
  });

  it('coach vê a lista sem o botão e sem pedir os responsáveis', async () => {
    mockSetSchool({ id: 'escola-a', name: 'Escolinha Bola de Ouro' }, 'coach');
    mockHideGuardians();
    await renderApp('/');
    await waitFor(() => expect(missingNames()).toEqual(['davi', 'ana']));
    expect(screen.queryByRole('button', { name: /^Mandar mensagem/ })).toBeNull();
    const studentSelects = mockGetSelects().filter(([table]) => table === 'students');
    expect(studentSelects.length).toBeGreaterThan(0);
    for (const [, columns] of studentSelects) expect(columns).not.toMatch(/guardian/);
  });

  it('owner: o telefone só é lido quando a lista de mensagens abre', async () => {
    await renderApp('/');
    await waitFor(() => expect(missingNames()).toEqual(['davi', 'ana']));
    const withGuardian = () =>
      mockGetSelects().filter(
        ([table, columns]) => table === 'students' && /guardian/.test(columns),
      );
    expect(withGuardian()).toHaveLength(0);
    await fireEvent.press(screen.getByRole('button', { name: 'Mandar mensagem aos pais' }));
    await screen.findByRole('button', { name: 'Mandar mensagem para o responsável de Ana Lima' });
    expect(withGuardian()).toHaveLength(1);
  });

  it('ninguém sumido: diz isso', async () => {
    mockSetAttendance([]);
    await renderApp('/');
    expect(await screen.findByText('Ninguém sumido dos treinos.')).toBeOnTheScreen();
    expect(supabase.rpc).toHaveBeenCalledWith('attendance_history', {
      p_school_id: 'escola-a',
      p_student_ids: null,
      p_before_class_group_id: null,
      p_before_date: null,
    });
  });

  it('sem internet: avisa e deixa tentar de novo', async () => {
    supabaseMock.mockFailHistory();
    await renderApp('/');
    const retry = await screen.findByRole('button', {
      name: 'Tentar carregar os sumidos de novo',
    });
    supabaseMock.mockFailHistory(false);
    await fireEvent.press(retry);
    await waitFor(() => expect(missingNames()).toEqual(['davi', 'ana']));
  });
});

describe('Início: primeiros passos', () => {
  beforeEach(() => {
    mockSetClassGroups([]);
    mockSetStudents([]);
    mockSetSessions([]);
    mockSetAttendance([]);
  });

  it('escola nova: os três passos com a barra em 0 de 3', async () => {
    await renderApp('/');
    const card = await screen.findByTestId('first-steps');
    expect(within(card).getByLabelText('0 de 3 passos feitos')).toBeOnTheScreen();
    expect(within(card).getByRole('button', { name: 'Criar turma' })).toBeOnTheScreen();
    expect(within(card).getByRole('button', { name: 'Importar planilha' })).toBeOnTheScreen();
    expect(within(card).getByRole('button', { name: 'Adicionar um por um' })).toBeOnTheScreen();
    expect(
      within(card).getByRole('button', { name: 'Fazer a primeira chamada' }),
    ).toBeOnTheScreen();
  });

  it('com turma e aluno: 2 de 3, os feitos dizem "Feito" e perdem o botão', async () => {
    mockSetClassGroups([{ id: 'sub9', name: 'Sub-9 manhã' }]);
    mockSetStudents([{ id: 'ana', name: 'Ana Lima', classGroupIds: ['sub9'] }]);
    await renderApp('/');
    const card = await screen.findByTestId('first-steps');
    expect(within(card).getByLabelText('2 de 3 passos feitos')).toBeOnTheScreen();
    expect(within(screen.getByTestId('first-step-turma')).getByText('Feito')).toBeOnTheScreen();
    expect(within(screen.getByTestId('first-step-alunos')).getByText('Feito')).toBeOnTheScreen();
    expect(within(card).queryByRole('button', { name: 'Criar turma' })).toBeNull();
    expect(
      within(card).getByRole('button', { name: 'Fazer a primeira chamada' }),
    ).toBeOnTheScreen();
  });

  it('com os três feitos, o cartão some', async () => {
    seedSchool();
    await renderApp('/');
    await screen.findByTestId('top-streaks');
    await waitFor(() => expect(screen.getByTestId('streak-caio')).toBeOnTheScreen());
    expect(screen.queryByTestId('first-steps')).toBeNull();
  });

  it('coach não vê os primeiros passos', async () => {
    mockSetSchool({ id: 'escola-a', name: 'Escolinha Bola de Ouro' }, 'coach');
    mockHideGuardians();
    await renderApp('/');
    await screen.findByRole('header', { name: 'Treinos de hoje' });
    await screen.findByText('Ninguém sumido dos treinos.');
    expect(screen.queryByTestId('first-steps')).toBeNull();
  });

  it('"Importar planilha" abre a importação', async () => {
    const app = await renderApp('/');
    const card = await screen.findByTestId('first-steps');
    await fireEvent.press(within(card).getByRole('button', { name: 'Importar planilha' }));
    await waitFor(() => expect(app.getPathname()).toBe('/alunos/importar'));
  });
});

describe('Início no celular: cartões de resumo', () => {
  beforeEach(seedSchool);

  it('carrossel horizontal com encaixe, ~80% da largura por cartão, na ordem do desenho', async () => {
    mockDemo = true;
    await renderApp('/');
    const carousel = await screen.findByTestId('summary-carousel');
    expect(carousel.props.horizontal).toBe(true);
    await fireEvent(carousel, 'layout', { nativeEvent: { layout: { width: 390, height: 200 } } });
    const items = screen.getAllByTestId('summary-carousel-item');
    expect(items).toHaveLength(4);
    expect(StyleSheet.flatten(items[0]!.props.style).width).toBe(312);
    expect(screen.getByTestId('summary-carousel').props.snapToInterval).toBe(312 + 12);
    expect(screen.getByTestId('summary-carousel').props.decelerationRate).toBe('fast');
    const order = ['card-active-students', 'card-week', 'card-received', 'card-overdue'];
    order.forEach((id, index) => expect(within(items[index]!).getByTestId(id)).toBeOnTheScreen());
  });

  it('o valor em dinheiro nunca quebra: uma linha, fonte menor no celular e encolhe se precisar', async () => {
    mockDemo = true;
    await renderApp('/');
    const received = await screen.findByTestId('card-received');
    const money = within(received).getByText('R$ 600,00');
    expect(money.props.numberOfLines).toBe(1);
    expect(money.props.adjustsFontSizeToFit).toBe(true);
  });

  it('presença da semana com uma letra por dia, sem quebrar', async () => {
    await renderApp('/');
    const week = await screen.findByTestId('card-week');
    const letters = within(week)
      .getAllByText(/^[A-Z]$/, { includeHiddenElements: true })
      .map((node) => node.props.children);
    expect(letters).toEqual(['S', 'T', 'Q', 'Q', 'S', 'S', 'D']);
    // O leitor de tela continua ouvindo os dias por extenso.
    expect(within(week).getByLabelText(/segunda-feira: 2 de 3 presentes/)).toBeOnTheScreen();
  });

  it('o título do cartão de dinheiro nunca some: o selo desce de linha e não vaza', async () => {
    mockDemo = true;
    await renderApp('/');
    const received = await screen.findByTestId('card-received');
    const row = within(received).getByTestId('summary-title-row');
    expect(StyleSheet.flatten(row.props.style).flexWrap).toBe('wrap');
    const title = within(received).getByText('Recebido em novembro');
    expect(StyleSheet.flatten(title.props.style).flex).toBeUndefined();
    expect(StyleSheet.flatten(within(received).getByTestId('demo-tag').props.style).maxWidth).toBe(
      '100%',
    );
  });
});

describe('Início: treinos da semana', () => {
  beforeEach(seedSchool);

  async function layoutWeek(width = 326) {
    const body = await screen.findByTestId('week-body');
    await fireEvent(body, 'layout', { nativeEvent: { layout: { width, height: 400 } } });
  }

  it('a grade mostra as turmas de hoje; turma criada aparece ao voltar, sem recarregar', async () => {
    await renderApp('/');
    await layoutWeek();
    // Quarta, 4/11: Sub-9 manhã e Sub-13 noite; o Sub-11 é só de terça.
    expect(screen.getByTestId('week-block-2026-11-04-sub9')).toBeOnTheScreen();
    expect(screen.getByTestId('week-block-2026-11-04-sub13')).toBeOnTheScreen();
    expect(screen.queryByTestId('week-block-2026-11-04-sub11')).toBeNull();

    // Outra pessoa (ou outra tela) cria uma turma de quarta; o início lê de novo ao voltar.
    mockSetClassGroups([
      {
        id: 'sub9',
        name: 'Sub-9 manhã',
        weekdays: [3, 5],
        start_time: '08:00:00',
        end_time: '09:00:00',
      },
      {
        id: 'sub13',
        name: 'Sub-13 noite',
        weekdays: [1, 3],
        start_time: '18:30:00',
        end_time: '19:30:00',
      },
      { id: 'sub11', name: 'Sub-11', weekdays: [2], start_time: '17:00:00', end_time: '18:00:00' },
      {
        id: 'fut7',
        name: 'Fut7 Sub-13',
        weekdays: [3],
        start_time: '18:30:00',
        end_time: '19:30:00',
      },
    ]);
    await fireEvent.press(screen.getByRole('tab', { name: 'Turmas' }));
    await fireEvent.press(await screen.findByRole('tab', { name: 'Início' }));
    // Sem recarregar a página: a mesma tela lê de novo ao ganhar o foco.
    await waitFor(() => expect(screen.getByText('4 turmas · 2 a 8 de novembro')).toBeOnTheScreen());
    await layoutWeek();
    expect(screen.getByTestId('week-block-2026-11-04-fut7')).toBeOnTheScreen();
    // Mesmo horário do Sub-13 noite: lado a lado.
    expect(
      StyleSheet.flatten(screen.getByTestId('week-block-2026-11-04-fut7').props.style),
    ).toMatchObject({ left: '0%', width: '50%' });
  });

  it('o bloco abre a turma', async () => {
    const app = await renderApp('/');
    await layoutWeek();
    await fireEvent.press(screen.getByTestId('week-block-2026-11-04-sub13'));
    await waitFor(() => expect(app.getPathname()).toBe('/turmas/sub13'));
  });

  it('"Ver semana" fica no início (rola até a grade) em vez de ir para a chamada', async () => {
    const app = await renderApp('/');
    await screen.findByTestId('week-schedule');
    await fireEvent.press(screen.getByRole('button', { name: 'Ver os treinos da semana' }));
    expect(app.getPathname()).toBe('/inicio');
  });

  it('coach vê a grade; sem turmas, não vê "Nova turma"', async () => {
    mockSetSchool({ id: 'escola-a', name: 'Escolinha Bola de Ouro' }, 'coach');
    mockSetClassGroups([]);
    await renderApp('/');
    expect(await screen.findByText('Nenhuma turma ainda.')).toBeOnTheScreen();
    expect(
      within(screen.getByTestId('week-schedule')).queryByRole('button', { name: 'Nova turma' }),
    ).toBeNull();
  });
});

describe('Início em tela larga estreita (768)', () => {
  beforeEach(() => {
    seedSchool();
    jest
      .spyOn(
        jest.requireActual<typeof import('react-native')>('react-native'),
        'useWindowDimensions',
      )
      .mockReturnValue({ width: 768, height: 1024, scale: 1, fontScale: 1 });
  });
  afterEach(() => jest.restoreAllMocks());

  const columns = () => StyleSheet.flatten(screen.getByTestId('home-columns').props.style);

  it('com uns 420 px de conteúdo: uma coluna só e o carrossel nos cartões de resumo', async () => {
    await renderApp('/');
    const section = await screen.findByTestId('home-columns');
    await fireEvent(section, 'layout', { nativeEvent: { layout: { width: 420, height: 900 } } });
    expect(columns().flexDirection).toBeUndefined();
    expect(screen.getByTestId('summary-carousel')).toBeOnTheScreen();
  });

  it('com 1140 px: sumidos ao lado, os 4 cartões numa linha', async () => {
    await renderApp('/');
    const section = await screen.findByTestId('home-columns');
    await fireEvent(section, 'layout', { nativeEvent: { layout: { width: 1140, height: 900 } } });
    expect(columns().flexDirection).toBe('row');
    expect(screen.queryByTestId('summary-carousel')).toBeNull();
  });
});
