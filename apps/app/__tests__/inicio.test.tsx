import { fireEvent, screen, waitFor } from 'expo-router/testing-library';
import { Linking } from 'react-native';
import { renderApp } from '../test/renderApp';
import { supabaseMock } from '../test/supabaseMock';

jest.mock('../src/lib/supabase');

let mockNow = new Date('2026-11-04T14:00:00Z');
jest.mock('../src/lib/clock', () => ({ now: () => mockNow }));

let mockDemo = false;
jest.mock('../src/lib/env', () => ({
  ...jest.requireActual('../src/lib/env'),
  isDemoMode: () => mockDemo,
}));

const { mockReset, mockSession, mockSetSchool, mockSetSession } = supabaseMock;

beforeEach(() => {
  mockDemo = false;
  mockReset();
  mockSetSession(mockSession());
  mockSetSchool({ id: 'escola-a', name: 'Escolinha Bola de Ouro' });
});

describe('Início', () => {
  it('topo: data e saudação no fuso da escola, nome da escola e as ações', async () => {
    // 23h30 de terça em São Paulo = 02h30 de quarta em UTC: o dia e a saudação são os da escola.
    mockNow = new Date('2026-11-04T02:30:00Z');
    await renderApp('/');

    expect(await screen.findByRole('header', { name: 'Boa noite' })).toBeOnTheScreen();
    expect(screen.getByText('terça-feira, 3 de novembro')).toBeOnTheScreen();
    expect(screen.getByText('Escolinha Bola de Ouro')).toBeOnTheScreen();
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

  it('Turmas, Alunos e Chamada abrem as telas; os outros atalhos seguem como ainda não disponíveis', async () => {
    const app = await renderApp('/');
    await screen.findByText('Escolinha Bola de Ouro');

    const labels = ['Financeiro', 'Comunicados'];
    const rows = screen.getAllByLabelText(/, ainda não disponível$/);
    expect(rows.map((row) => row.props.accessibilityLabel)).toEqual(
      labels.map((label) => `${label}, ainda não disponível`),
    );
    for (const row of rows) {
      expect(row).toBeDisabled();
    }
    expect(screen.getAllByText('Em breve')).toHaveLength(labels.length);

    const classGroups = screen.getByRole('button', { name: 'Turmas' });
    expect(classGroups).toBeEnabled();
    await fireEvent.press(classGroups);
    expect(await screen.findByRole('header', { name: 'Turmas' })).toBeOnTheScreen();
    expect(app.getPathname()).toBe('/turmas');

    await fireEvent.press(screen.getByRole('tab', { name: 'Início' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Alunos' }));
    expect(await screen.findByRole('header', { name: 'Alunos' })).toBeOnTheScreen();
    expect(app.getPathname()).toBe('/alunos');

    await fireEvent.press(screen.getByRole('tab', { name: 'Início' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Chamada' }));
    expect(await screen.findByRole('header', { name: 'Chamada' })).toBeOnTheScreen();
    expect(app.getPathname()).toBe('/chamada');
  });
});

describe('Início: modo demonstração', () => {
  it('o catálogo de componentes aparece em desenvolvimento e some no modo demonstração', async () => {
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

describe('Início: sumidos dos treinos', () => {
  const {
    mockGetSelects,
    mockHideGuardians,
    mockSetAttendance,
    mockSetClassGroups,
    mockSetSessions,
    mockSetStudents,
    supabase,
  } = supabaseMock;

  let openURL: jest.SpyInstance;

  beforeEach(() => {
    openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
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

  afterEach(() => {
    openURL.mockRestore();
  });

  /** Nomes da lista, na ordem da tela. */
  function missingNames() {
    return screen
      .getAllByTestId(/^missing-/)
      .map((row) => String(row.props.testID).replace('missing-', ''));
  }

  it('lista quem sumiu de todas as turmas, com mais faltas primeiro', async () => {
    await renderApp('/');
    expect(await screen.findByRole('header', { name: 'Sumidos dos treinos' })).toBeOnTheScreen();
    await waitFor(() => expect(missingNames()).toEqual(['davi', 'ana']));
    expect(screen.getByText('Faltou aos 3 últimos treinos')).toBeOnTheScreen();
    expect(screen.getByText('Faltou aos 2 últimos treinos')).toBeOnTheScreen();
    expect(screen.getByText('Sub-13 noite')).toBeOnTheScreen();
    expect(screen.queryByText('Edu Inativo')).toBeNull();
    expect(screen.queryByText('Bia Souza')).toBeNull();
    expect(screen.queryByText('Caio Rocha')).toBeNull();
  });

  it('owner: "Mandar mensagem" abre o WhatsApp com o telefone e o texto aprovados', async () => {
    await renderApp('/');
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
  });

  it('se o WhatsApp não abre, avisa', async () => {
    openURL.mockRejectedValueOnce(new Error('sem WhatsApp'));
    await renderApp('/');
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
