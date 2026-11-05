import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, screen, waitFor, within } from 'expo-router/testing-library';
import { readCache, readQueue, writeCache, writeQueue } from '../src/attendance/storage';
import { renderApp } from '../test/renderApp';
import { supabaseMock } from '../test/supabaseMock';

jest.mock('../src/lib/supabase');

// Telas inteiras com o roteador: alguns testes abrem o app duas vezes.
jest.setTimeout(30_000);

const {
  mockFailAttendance,
  mockFailClassGroups,
  mockFailHistory,
  mockGetAttendance,
  mockGetEnrollments,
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

// Quarta, 4 nov 2026, 12h em São Paulo. O relógio da chamada é trocado pelo do teste.
const NOW = new Date('2026-11-04T15:00:00Z');
const TODAY = '2026-11-04';
const USER_ID = '00000000-0000-4000-8000-000000000001';
const QUEUED = 'Chamada guardada no celular. Ela vai ser enviada quando a internet voltar.';

let mockNow = NOW;
jest.mock('../src/lib/clock', () => ({ now: () => mockNow }));

function useFakeDate(now: Date) {
  mockNow = now;
}

const originalTz = process.env.TZ;

beforeEach(async () => {
  useFakeDate(NOW);
  await AsyncStorage.clear();
  mockReset();
  mockSetSession(mockSession());
  mockSetSchool({ id: 'escola-a', name: 'Escolinha Bola de Ouro' });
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
      end_time: '20:00:00',
    },
    {
      id: 'sub11',
      name: 'Sub-11 tarde',
      weekdays: [3],
      start_time: '08:00:00',
      end_time: '09:00:00',
    },
    {
      id: 'fut7',
      name: 'Fut7 quinta',
      weekdays: [4],
      start_time: '09:00:00',
      end_time: '10:30:00',
    },
    { id: 'velha', name: 'Arquivada', weekdays: [3], active: false },
  ]);
  mockSetStudents([
    { id: 'bia', name: 'Bia Souza', classGroupIds: ['sub9'] },
    { id: 'ana', name: 'Ana Lima', classGroupIds: ['sub9'] },
    { id: 'caio', name: 'Caio Rocha', classGroupIds: ['sub9'] },
    { id: 'davi', name: 'Davi Rocha', classGroupIds: ['sub13'] },
  ]);
});

afterEach(() => {
  process.env.TZ = originalTz;
});

/** Fila e lista guardadas no aparelho, como ficam quando o app fecha sem internet. */
async function seedQueue() {
  await writeCache(USER_ID, {
    classGroups: [],
    rosters: {
      sub9: {
        classGroupName: 'Sub-9 manhã',
        students: [
          { id: 'ana', name: 'Ana Lima' },
          { id: 'bia', name: 'Bia Souza' },
          { id: 'caio', name: 'Caio Rocha' },
        ],
      },
    },
  });
  await writeQueue(USER_ID, [
    {
      id: 'fila-1',
      classGroupId: 'sub9',
      date: TODAY,
      entries: [
        { studentId: 'ana', status: 'present' },
        { studentId: 'bia', status: 'absent' },
        { studentId: 'caio', status: 'present' },
      ],
    },
  ]);
}

async function openHome() {
  const app = await renderApp('/');
  await fireEvent.press(await screen.findByRole('button', { name: 'Chamada' }));
  await screen.findByRole('header', { name: 'Chamada' });
  await screen.findByText(/Treinos de hoje/);
  return app;
}

/** Linhas de "Treinos de hoje": "Sub-9 manhã, 8h às 9h · A fazer". */
function todayRows() {
  return screen
    .getAllByRole('button')
    .map((button) => String(button.props.accessibilityLabel))
    .filter((label) => / às .* · /.test(label));
}

async function openSession(name: string) {
  await fireEvent.press(screen.getByRole('button', { name: new RegExp(`^${name}, `) }));
  await screen.findByRole('header', { name });
}

function row(name: string) {
  return screen.getByRole('button', { name: new RegExp(`^${name}, `) });
}

function saveCalls() {
  return supabase.rpc.mock.calls.filter(([fn]) => fn === 'save_attendance');
}

describe('Chamada: treinos de hoje', () => {
  it('mostra só as turmas ativas com treino hoje, pelo horário e depois pelo nome', async () => {
    await openHome();
    expect(screen.getByText('Treinos de hoje · Qua, 4 nov')).toBeOnTheScreen();
    expect(todayRows()).toEqual([
      'Sub-11 tarde, 8h às 9h · A fazer',
      'Sub-9 manhã, 8h às 9h · A fazer',
      'Sub-13 noite, 18h30 às 20h · A fazer',
    ]);
  });

  it('diz o que já aconteceu: feita com o placar, cancelado, a fazer', async () => {
    mockSetSessions([
      { id: 's1', class_group_id: 'sub9', date: TODAY },
      { id: 's2', class_group_id: 'sub13', date: TODAY, cancelled: true, cancel_reason: 'Chuva' },
    ]);
    mockSetAttendance([
      { session_id: 's1', student_id: 'ana', status: 'present' },
      { session_id: 's1', student_id: 'bia', status: 'absent' },
      { session_id: 's1', student_id: 'caio', status: 'present' },
    ]);
    await openHome();
    expect(todayRows()).toEqual([
      'Sub-11 tarde, 8h às 9h · A fazer',
      'Sub-9 manhã, 8h às 9h · Feita · 2/3 presentes',
      'Sub-13 noite, 18h30 às 20h · Cancelado: Chuva',
    ]);
  });

  it('"hoje" é o da escola: aparelho em Tóquio às 23h30 de São Paulo continua na quarta', async () => {
    process.env.TZ = 'Asia/Tokyo';
    // 02:30 UTC do dia 5: em Tóquio já é quinta 11h30; em São Paulo ainda é quarta 23h30.
    useFakeDate(new Date('2026-11-05T02:30:00Z'));
    await openHome();
    expect(screen.getByText('Treinos de hoje · Qua, 4 nov')).toBeOnTheScreen();
    expect(todayRows().map((label) => label.split(',')[0])).toEqual([
      'Sub-11 tarde',
      'Sub-9 manhã',
      'Sub-13 noite',
    ]);
  });

  it('à meia-noite de São Paulo vira o dia', async () => {
    useFakeDate(new Date('2026-11-05T03:00:00Z'));
    await openHome();
    expect(screen.getByText('Treinos de hoje · Qui, 5 nov')).toBeOnTheScreen();
    expect(todayRows()).toEqual(['Fut7 quinta, 9h às 10h30 · A fazer']);
  });

  it('outro dia: a turma e os treinos dos últimos 7 dias, do mais recente para o mais antigo', async () => {
    await openHome();
    await fireEvent.press(screen.getByRole('radio', { name: 'Sub-9 manhã' }));
    const labels = screen
      .getAllByRole('button')
      .map((button) => String(button.props.accessibilityLabel))
      .filter((label) => /-feira, \d+ de /.test(label));
    // Sub-9: quarta e sexta. Passados (sem hoje): sex 30 out e qua 28 out. Depois, os próximos.
    expect(labels.slice(0, 2)).toEqual([
      'sexta-feira, 30 de outubro, A fazer',
      'quarta-feira, 28 de outubro, A fazer',
    ]);
    expect(labels[2]).toBe('sexta-feira, 6 de novembro, Próximo treino');
  });
});

describe('Chamada de uma turma', () => {
  it('todos começam presentes; toque alterna, segurar e o leitor de tela marcam justificada', async () => {
    await openHome();
    await openSession('Sub-9 manhã');

    // Ordem alfabética.
    expect(
      screen
        .getAllByRole('button')
        .map((button) => String(button.props.accessibilityLabel))
        .filter((label) => label.endsWith(', presente')),
    ).toEqual(['Ana Lima, presente', 'Bia Souza, presente', 'Caio Rocha, presente']);
    expect(screen.getByLabelText('3 de 3 presentes')).toBeOnTheScreen();
    expect(screen.getByText('Segure o nome para falta justificada.')).toBeOnTheScreen();
    expect(
      within(row('Ana Lima')).getByText('Presente', { includeHiddenElements: true }),
    ).toBeOnTheScreen();

    await fireEvent.press(row('Bia Souza'));
    expect(row('Bia Souza')).toHaveProp('accessibilityLabel', 'Bia Souza, faltou');
    expect(
      within(row('Bia Souza')).getByText('Faltou', { includeHiddenElements: true }),
    ).toBeOnTheScreen();
    expect(
      within(row('Bia Souza')).getByTestId('attendance-icon-absent', {
        includeHiddenElements: true,
      }),
    ).toBeOnTheScreen();
    expect(screen.getByLabelText('2 de 3 presentes')).toBeOnTheScreen();

    await fireEvent(row('Caio Rocha'), 'longPress');
    expect(row('Caio Rocha')).toHaveProp('accessibilityLabel', 'Caio Rocha, falta justificada');
    expect(
      within(row('Caio Rocha')).getByText('Justificada', { includeHiddenElements: true }),
    ).toBeOnTheScreen();
    expect(screen.getByLabelText('1 de 3 presentes')).toBeOnTheScreen();

    // Ações nomeadas do leitor de tela.
    expect(
      row('Ana Lima').props.accessibilityActions.map((a: { label: string }) => a.label),
    ).toEqual(['Presente', 'Faltou', 'Falta justificada']);
    await fireEvent(row('Ana Lima'), 'accessibilityAction', {
      nativeEvent: { actionName: 'excused' },
    });
    expect(row('Ana Lima')).toHaveProp('accessibilityLabel', 'Ana Lima, falta justificada');
    // Um toque na justificada volta para presente.
    await fireEvent.press(row('Ana Lima'));
    expect(row('Ana Lima')).toHaveProp('accessibilityLabel', 'Ana Lima, presente');
  });

  it('salvar grava cada aluno; abrir de novo mostra o que foi salvo', async () => {
    await openHome();
    await openSession('Sub-9 manhã');
    await fireEvent.press(row('Bia Souza'));
    await fireEvent(row('Caio Rocha'), 'longPress');
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar chamada' }));

    expect(await screen.findByText('Chamada salva.')).toBeOnTheScreen();
    expect(saveCalls()).toHaveLength(1);
    expect(saveCalls()[0]![1]).toEqual({
      p_class_group_id: 'sub9',
      p_date: TODAY,
      p_entries: [
        { student_id: 'ana', status: 'present' },
        { student_id: 'bia', status: 'absent' },
        { student_id: 'caio', status: 'excused' },
      ],
    });
    expect(mockGetAttendance().map((a) => [a.student_id, a.status])).toEqual([
      ['ana', 'present'],
      ['bia', 'absent'],
      ['caio', 'excused'],
    ]);
    // Com chamada, o treino não cancela.
    expect(screen.queryByRole('button', { name: 'Cancelar treino' })).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'Voltar' }));
    await screen.findByText(/Treinos de hoje/);
    await waitFor(() =>
      expect(todayRows()).toContain('Sub-9 manhã, 8h às 9h · Feita · 1/3 presentes'),
    );
    await openSession('Sub-9 manhã');
    expect(row('Bia Souza')).toHaveProp('accessibilityLabel', 'Bia Souza, faltou');
    expect(row('Caio Rocha')).toHaveProp('accessibilityLabel', 'Caio Rocha, falta justificada');
  });

  it('o "Salvar chamada" é o único botão principal, no rodapé', async () => {
    await openHome();
    await openSession('Sub-9 manhã');
    expect(
      within(screen.getByTestId('screen-footer')).getByRole('button', { name: 'Salvar chamada' }),
    ).toBeOnTheScreen();
  });

  it('aluno que saiu da turma enquanto a tela estava aberta: avisa o nome e salva os outros', async () => {
    await openHome();
    await openSession('Sub-9 manhã');
    // Bia trocou de turma no meio tempo.
    mockGetEnrollments().find((e) => e.student_id === 'bia')!.end_date = TODAY;
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar chamada' }));
    expect(
      await screen.findByText(
        'Na chamada de Sub-9 manhã de Qua, 4 nov: a presença de Bia Souza não foi salva. ' +
          'Motivo: o aluno não estava na turma nesse dia.',
      ),
    ).toBeOnTheScreen();
    expect(mockGetAttendance().map((a) => a.student_id)).toEqual(['ana', 'caio']);
  });
});

describe('Sequência de presença na chamada', () => {
  /** Chamadas anteriores da Sub-9 (quarta e sexta, 8h). */
  function seedHistory() {
    mockSetSessions([
      { id: 'h1', class_group_id: 'sub9', date: '2026-10-23' },
      { id: 'h2', class_group_id: 'sub9', date: '2026-10-28' },
      { id: 'h3', class_group_id: 'sub9', date: '2026-10-30' },
    ]);
    mockSetAttendance([
      { session_id: 'h1', student_id: 'ana', status: 'present' },
      { session_id: 'h2', student_id: 'ana', status: 'excused' },
      { session_id: 'h3', student_id: 'ana', status: 'present' },
      { session_id: 'h1', student_id: 'bia', status: 'present' },
      { session_id: 'h2', student_id: 'bia', status: 'absent' },
      { session_id: 'h3', student_id: 'bia', status: 'present' },
    ]);
  }

  it('"N treinos seguidos" ao lado do aluno, só com 1 ou mais, e não muda ao marcar', async () => {
    seedHistory();
    await openHome();
    await openSession('Sub-9 manhã');

    // Ana: presença, justificada (não quebra nem soma), presença. Bia: a falta zerou. Caio: nada.
    expect(row('Ana Lima')).toHaveProp(
      'accessibilityLabel',
      'Ana Lima, 2 treinos seguidos, presente',
    );
    expect(row('Bia Souza')).toHaveProp(
      'accessibilityLabel',
      'Bia Souza, 1 treino seguido, presente',
    );
    expect(row('Caio Rocha')).toHaveProp('accessibilityLabel', 'Caio Rocha, presente');
    expect(
      within(row('Ana Lima')).getByText('2 treinos seguidos', { includeHiddenElements: true }),
    ).toBeOnTheScreen();
    expect(
      within(row('Caio Rocha')).queryByTestId('streak-badge', { includeHiddenElements: true }),
    ).toBeNull();

    await fireEvent.press(row('Ana Lima'));
    expect(row('Ana Lima')).toHaveProp(
      'accessibilityLabel',
      'Ana Lima, 2 treinos seguidos, faltou',
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar chamada' }));
    expect(await screen.findByText('Chamada salva.')).toBeOnTheScreen();
    expect(row('Ana Lima')).toHaveProp(
      'accessibilityLabel',
      'Ana Lima, 2 treinos seguidos, faltou',
    );
  });

  it('reabrir a chamada de hoje já salva mostra o número de antes dela', async () => {
    mockSetSessions([
      { id: 'h1', class_group_id: 'sub9', date: '2026-10-23' },
      { id: 'h3', class_group_id: 'sub9', date: '2026-10-30' },
      { id: 'hoje', class_group_id: 'sub9', date: TODAY },
    ]);
    mockSetAttendance([
      { session_id: 'h1', student_id: 'ana', status: 'present' },
      { session_id: 'h3', student_id: 'ana', status: 'present' },
      { session_id: 'hoje', student_id: 'ana', status: 'absent' },
    ]);
    await openHome();
    await openSession('Sub-9 manhã');
    expect(row('Ana Lima')).toHaveProp(
      'accessibilityLabel',
      'Ana Lima, 2 treinos seguidos, faltou',
    );
    expect(supabase.rpc).toHaveBeenCalledWith('attendance_history', {
      p_school_id: 'escola-a',
      p_student_ids: expect.arrayContaining(['ana', 'bia', 'caio']),
      p_before_class_group_id: 'sub9',
      p_before_date: TODAY,
    });
  });

  it('se a sequência não carrega, a chamada segue sem o número', async () => {
    seedHistory();
    mockFailHistory();
    await openHome();
    await openSession('Sub-9 manhã');
    expect(row('Ana Lima')).toHaveProp('accessibilityLabel', 'Ana Lima, presente');
    expect(screen.getByRole('button', { name: 'Salvar chamada' })).toBeEnabled();
  });
});

describe('Chamada de um dia sem ninguém matriculado', () => {
  async function openPastFriday() {
    await openHome();
    await fireEvent.press(screen.getByRole('radio', { name: 'Sub-9 manhã' }));
    await fireEvent.press(
      screen.getByRole('button', { name: 'sexta-feira, 30 de outubro, A fazer' }),
    );
    await screen.findByRole('header', { name: 'Sub-9 manhã' });
  }

  it('alunos importados depois: diz desde quando os atuais estão na turma', async () => {
    // Importou ontem e hoje; abre a chamada da sexta passada.
    for (const enrollment of mockGetEnrollments()) {
      if (enrollment.class_group_id === 'sub9') enrollment.start_date = TODAY;
    }
    mockGetEnrollments().find((e) => e.student_id === 'bia')!.start_date = '2026-11-03';
    await openPastFriday();

    expect(
      await screen.findByText(
        'Ninguém estava matriculado nesta turma em 30 de outubro. ' +
          'Os alunos atuais entraram a partir de 3 de novembro.',
      ),
    ).toBeOnTheScreen();
    expect(screen.queryByText('Nenhum aluno nesta turma neste dia.')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Salvar chamada' })).toBeNull();
  });

  it('turma sem aluno nenhum: mantém a frase de sempre', async () => {
    await openHome();
    await openSession('Sub-11 tarde');
    expect(await screen.findByText('Nenhum aluno nesta turma neste dia.')).toBeOnTheScreen();
    expect(screen.queryByText(/Ninguém estava matriculado/)).toBeNull();
  });

  it('com alunos matriculados no dia, a lista aparece normalmente', async () => {
    await openPastFriday();
    expect(await screen.findByLabelText('3 de 3 presentes')).toBeOnTheScreen();
    expect(screen.queryByText(/Ninguém estava matriculado/)).toBeNull();
  });
});

describe('Cancelar treino', () => {
  it('cancela com motivo obrigatório e descancela', async () => {
    await openHome();
    await openSession('Sub-9 manhã');
    await fireEvent.press(screen.getByRole('button', { name: 'Cancelar treino' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Cancelar o treino' }));
    expect(
      screen.getByText('Escreva o motivo do cancelamento, com até 200 letras.'),
    ).toBeOnTheScreen();

    await fireEvent.changeText(screen.getByLabelText('Motivo'), '  Chuva forte ');
    await fireEvent.press(screen.getByRole('button', { name: 'Cancelar o treino' }));
    expect(await screen.findByRole('header', { name: 'Treino cancelado' })).toBeOnTheScreen();
    expect(screen.getByText('Motivo: Chuva forte')).toBeOnTheScreen();
    // Cancelado não pede chamada.
    expect(screen.queryByRole('button', { name: 'Salvar chamada' })).toBeNull();
    expect(screen.queryByLabelText(/presentes$/)).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'Descancelar treino' }));
    expect(await screen.findByText('Treino descancelado.')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Salvar chamada' })).toBeOnTheScreen();
  });

  it('dia futuro: só cancelar, sem lista nem placar', async () => {
    await openHome();
    await fireEvent.press(screen.getByRole('radio', { name: 'Sub-9 manhã' }));
    await fireEvent.press(
      screen.getByRole('button', { name: 'sexta-feira, 6 de novembro, Próximo treino' }),
    );
    await screen.findByRole('header', { name: 'Sub-9 manhã' });
    expect(screen.getByText(/Este treino ainda não aconteceu/)).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Salvar chamada' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Ana Lima, / })).toBeNull();
    // Abrir um dia futuro não cria o treino nem chama open_session.
    expect(supabase.rpc.mock.calls.some(([fn]) => fn === 'open_session')).toBe(false);

    await fireEvent.press(screen.getByRole('button', { name: 'Cancelar treino' }));
    await fireEvent.changeText(screen.getByLabelText('Motivo'), 'Feriado');
    await fireEvent.press(screen.getByRole('button', { name: 'Cancelar o treino' }));
    expect(await screen.findByText('Motivo: Feriado')).toBeOnTheScreen();
  });
});

describe('Conexão ruim', () => {
  it('sem internet: guarda no celular só ids e status, sem gravar nada no banco', async () => {
    await openHome();
    await openSession('Sub-9 manhã');
    await fireEvent.press(row('Bia Souza'));

    mockFailAttendance('network');
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar chamada' }));
    expect(await screen.findByText(QUEUED)).toBeOnTheScreen();
    expect(mockGetAttendance()).toEqual([]);

    const queue = await readQueue(USER_ID);
    expect(queue).toHaveLength(1);
    expect(Object.keys(queue[0]!).sort()).toEqual(['classGroupId', 'date', 'entries', 'id']);
    expect(queue[0]).toMatchObject({
      classGroupId: 'sub9',
      date: TODAY,
      entries: [
        { studentId: 'ana', status: 'present' },
        { studentId: 'bia', status: 'absent' },
        { studentId: 'caio', status: 'present' },
      ],
    });
  });

  it.each([
    ['servidor fora (5xx)', 'server'],
    ['sessão expirada (401)', 'expired'],
  ] as const)('%s: fica na fila e a tela de chamada avisa', async (_label, mode) => {
    await openHome();
    await openSession('Sub-9 manhã');
    mockFailAttendance(mode);
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar chamada' }));
    expect(await screen.findByText(QUEUED)).toBeOnTheScreen();

    mockFailAttendance('network');
    await fireEvent.press(screen.getByRole('button', { name: 'Voltar' }));
    expect(
      await screen.findByText(
        'Uma chamada está guardada no celular. Ela vai ser enviada quando a internet voltar.',
      ),
    ).toBeOnTheScreen();
    expect(todayRows()).toContain('Sub-9 manhã, 8h às 9h · Guardada no celular');
  });

  it('recusa de regra (treino cancelado enquanto estava na fila): sai da fila e vira aviso', async () => {
    await seedQueue();
    // Outra pessoa cancelou o treino.
    mockSetSessions([
      { class_group_id: 'sub9', date: TODAY, cancelled: true, cancel_reason: 'Chuva' },
    ]);
    await openHome();
    const notice =
      'A chamada de Sub-9 manhã de Qua, 4 nov não foi enviada. Esse treino foi cancelado. ' +
      'Para fazer a chamada, descancele o treino.';
    expect(await screen.findByText(notice)).toBeOnTheScreen();
    expect(mockGetAttendance()).toEqual([]);
    expect(await readQueue(USER_ID)).toEqual([]);
    expect(screen.queryByText(/guardada no celular/)).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'Fechar aviso' }));
    await waitFor(() => expect(screen.queryByText(notice)).toBeNull());
  });

  it('recusa de alguns alunos na fila: o aviso diz os nomes; os outros entram', async () => {
    await seedQueue();
    mockGetEnrollments().find((e) => e.student_id === 'caio')!.end_date = TODAY;
    await openHome();
    expect(
      await screen.findByText(
        'Na chamada de Sub-9 manhã de Qua, 4 nov: a presença de Caio Rocha não foi salva. ' +
          'Motivo: o aluno não estava na turma nesse dia.',
      ),
    ).toBeOnTheScreen();
    expect(mockGetAttendance().map((a) => a.student_id)).toEqual(['ana', 'bia']);
    expect(await readQueue(USER_ID)).toEqual([]);
  });

  it('3 faltas salvas com internet; sem internet abre com as 3; muda uma; o servidor fica com 2', async () => {
    // 1. Com internet: 3 faltas, salvar.
    await openHome();
    await openSession('Sub-9 manhã');
    for (const name of ['Ana Lima', 'Bia Souza', 'Caio Rocha']) await fireEvent.press(row(name));
    expect(screen.getByLabelText('0 de 3 presentes')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar chamada' }));
    expect(await screen.findByText('Chamada salva.')).toBeOnTheScreen();
    expect(mockGetAttendance().filter((a) => a.status === 'absent')).toHaveLength(3);

    // 2. Sem internet: abrir a mesma chamada mostra as 3 faltas, não "todos presentes".
    mockFailAttendance('network');
    mockFailClassGroups(true);
    await fireEvent.press(screen.getByRole('button', { name: 'Voltar' }));
    await screen.findByText(/Treinos de hoje/);
    await openSession('Sub-9 manhã');
    expect(await screen.findByText(/Sem internet\. Lista guardada no celular/)).toBeOnTheScreen();
    expect(screen.getByLabelText('0 de 3 presentes')).toBeOnTheScreen();
    for (const name of ['Ana Lima', 'Bia Souza', 'Caio Rocha']) {
      expect(row(name)).toHaveProp('accessibilityLabel', `${name}, faltou`);
    }
    expect(screen.queryByText(/Não deu para conferir/)).toBeNull();

    // 3. Muda uma (Bia veio) e salva: vai para a fila.
    await fireEvent.press(row('Bia Souza'));
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar chamada' }));
    expect(await screen.findByText(QUEUED)).toBeOnTheScreen();
    expect(mockGetAttendance().filter((a) => a.status === 'absent')).toHaveLength(3);

    // 4. A internet volta: a fila envia e o servidor fica com 2 faltas.
    mockFailAttendance(null);
    mockFailClassGroups(false);
    await fireEvent.press(screen.getByRole('button', { name: 'Voltar' }));
    await waitFor(() =>
      expect(mockGetAttendance().filter((a) => a.status === 'absent')).toHaveLength(2),
    );
    expect(Object.fromEntries(mockGetAttendance().map((a) => [a.student_id, a.status]))).toEqual({
      ana: 'absent',
      bia: 'present',
      caio: 'absent',
    });
    // A lista guardada passa a ter o que chegou ao servidor (a próxima abertura offline sai certa).
    await waitFor(async () =>
      expect((await readCache(USER_ID)).rosters.sub9?.statuses).toEqual({
        ana: 'absent',
        bia: 'present',
        caio: 'absent',
      }),
    );
    // Nenhum envio mandou "todos presentes".
    for (const [, args] of saveCalls()) {
      const entries = args.p_entries as { status: string }[];
      expect(entries.some((entry) => entry.status === 'absent')).toBe(true);
    }
  });

  it('sem internet e sem saber o que o servidor tem: avisa que salvar substitui a anterior', async () => {
    // Lista guardada sem os status do servidor (ex.: guardada antes desta versão do app).
    await writeCache(USER_ID, {
      classGroups: [
        {
          id: 'sub9',
          name: 'Sub-9 manhã',
          weekdays: [3, 5],
          start_time: '08:00:00',
          end_time: '09:00:00',
        },
      ],
      rosters: {
        sub9: {
          classGroupName: 'Sub-9 manhã',
          students: [
            { id: 'ana', name: 'Ana Lima' },
            { id: 'bia', name: 'Bia Souza' },
          ],
        },
      },
    });
    mockFailAttendance('network');
    mockFailClassGroups(true);
    await openHome();
    await openSession('Sub-9 manhã');
    expect(
      await screen.findByText(
        'Não deu para conferir se esta chamada já foi feita. Se já foi, salvar agora substitui a anterior.',
      ),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Salvar chamada' })).toBeOnTheScreen();
  });

  it('a lista aberta uma vez abre sem internet (só nomes), e a chamada vai para a fila', async () => {
    await openHome();
    await openSession('Sub-9 manhã');
    await fireEvent.press(screen.getByRole('button', { name: 'Voltar' }));
    await screen.findByText(/Treinos de hoje/);

    mockFailAttendance('network');
    await openSession('Sub-9 manhã');
    expect(await screen.findByText(/Sem internet\. Lista guardada no celular/)).toBeOnTheScreen();
    expect(row('Ana Lima')).toHaveProp('accessibilityLabel', 'Ana Lima, presente');

    // O guardado no aparelho não tem telefone, CPF nem nascimento.
    const keys = await AsyncStorage.getAllKeys();
    const values = await AsyncStorage.multiGet(keys);
    for (const [, value] of values) {
      expect(value ?? '').not.toMatch(/\+55|birth|document|phone/);
    }

    await fireEvent.press(screen.getByRole('button', { name: 'Salvar chamada' }));
    expect(await screen.findByText(QUEUED)).toBeOnTheScreen();
  });

  it('sair da conta limpa a fila e as listas guardadas', async () => {
    await openHome();
    await openSession('Sub-9 manhã');
    mockFailAttendance('network');
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar chamada' }));
    await screen.findByText(QUEUED);
    expect(
      (await AsyncStorage.getAllKeys()).some((key) => key.startsWith('futfuture.attendance.')),
    ).toBe(true);

    await fireEvent.press(screen.getByRole('button', { name: 'Voltar' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Voltar' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Sair' }));
    await waitFor(async () =>
      expect(
        (await AsyncStorage.getAllKeys()).some((key) => key.startsWith('futfuture.attendance.')),
      ).toBe(false),
    );
  });

  it('o app fechou com a chamada na fila; ao abrir com internet, ela entra no banco uma vez só', async () => {
    await seedQueue();
    await renderApp('/');
    await waitFor(() => expect(mockGetAttendance()).toHaveLength(3));
    expect(saveCalls()).toHaveLength(1);
    expect(mockGetAttendance().find((a) => a.student_id === 'bia')?.status).toBe('absent');
    // A fila ficou vazia: as próximas tentativas não têm o que reenviar.
    await waitFor(async () => expect(await readQueue(USER_ID)).toEqual([]));
  });
});
