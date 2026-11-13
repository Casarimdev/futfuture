import { fireEvent, screen, waitFor } from 'expo-router/testing-library';
import { postApi, putApi } from '../src/lib/api';
import { pickImportFile } from '../src/students/import/pickFile';
import { renderApp } from '../test/renderApp';
import { supabaseMock } from '../test/supabaseMock';

jest.mock('../src/lib/supabase');
jest.mock('../src/lib/api', () => ({ postApi: jest.fn(), putApi: jest.fn() }));
jest.mock('../src/students/import/pickFile', () => ({ pickImportFile: jest.fn() }));
// 20/11/2026, meio-dia em São Paulo: o dia 10 já passou.
const mockNow = new Date('2026-11-20T15:00:00Z');
jest.mock('../src/lib/clock', () => ({ now: () => mockNow }));

const {
  mockGetSelects,
  mockReset,
  mockSession,
  mockSetClassGroups,
  mockSetInvoices,
  mockSetSchool,
  mockSetSession,
  mockSetStudents,
  mockSetTuitionPlans,
} = supabaseMock;

const put = putApi as jest.Mock;
const post = postApi as jest.Mock;
const pick = pickImportFile as jest.Mock;

const NOV = '2026-11-01';
const DEC = '2026-12-01';

function setup(role: 'owner' | 'admin' | 'coach' = 'owner') {
  mockSetSession(mockSession());
  mockSetSchool({ id: 'escola-a', name: 'Escolinha Bola de Ouro' }, role);
  mockSetClassGroups([{ id: 'sub9', name: 'Sub-9' }]);
  mockSetStudents([
    {
      id: 'aluno-1',
      name: 'Ana Souza',
      guardian: { name: 'Rita Souza', phone: '+5512991234001' },
      classGroupIds: ['sub9'],
    },
    {
      id: 'aluno-2',
      name: 'Bia Lima',
      guardian: { name: 'Paula Lima', phone: '+5512991234002' },
      classGroupIds: ['sub9'],
    },
  ]);
}

beforeEach(() => {
  mockReset();
  put.mockReset();
  post.mockReset();
  pick.mockReset();
});

async function openStudent(id = 'aluno-1') {
  await renderApp(`/alunos/${id}`);
  await screen.findByRole('header', { name: 'Aluno' });
}

async function openTuitionForm() {
  await openStudent();
  await fireEvent.press(await screen.findByRole('button', { name: /mensalidade$/i }));
  await screen.findByRole('header', { name: 'Mensalidade' });
  await screen.findByLabelText('Valor da mensalidade (R$)');
}

describe('mensalidade na ficha do aluno', () => {
  it('sem mensalidade: diz que não recebe cobrança e oferece definir', async () => {
    setup();
    await openStudent();
    expect(
      await screen.findByText('Sem mensalidade: este aluno não recebe cobrança.'),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Definir mensalidade' })).toBeTruthy();
  });

  it('mostra o valor com desconto, o dia e a mudança do mês que vem', async () => {
    setup();
    mockSetTuitionPlans([
      {
        student_id: 'aluno-1',
        start_month: '2026-10-01',
        amount_cents: 15000,
        due_day: 31,
        discount_percent: 10,
        discount_reason: 'sibling',
      },
      {
        student_id: 'aluno-1',
        start_month: DEC,
        amount_cents: 16000,
        due_day: 31,
        discount_percent: 10,
        discount_reason: 'sibling',
      },
    ]);
    await openStudent();
    expect(await screen.findByText('R$ 135,00')).toBeTruthy();
    expect(
      screen.getAllByText('Vence todo dia 31 (ou no último dia, nos meses mais curtos)'),
    ).toHaveLength(2);
    expect(screen.getByText('10% de desconto (Irmãos) sobre R$ 150,00')).toBeTruthy();
    expect(screen.getByText('A partir de dezembro')).toBeTruthy();
    expect(screen.getByText('R$ 144,00')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Mudar mensalidade' })).toBeTruthy();
  });

  it('bolsa integral aparece com palavra, sem valor', async () => {
    setup();
    mockSetTuitionPlans([
      {
        student_id: 'aluno-1',
        start_month: NOV,
        discount_percent: 100,
        discount_reason: 'scholarship',
      },
    ]);
    await openStudent();
    expect(await screen.findByText('Bolsa integral: não gera cobrança.')).toBeTruthy();
  });

  it('o treinador não vê o cartão nem lê mensalidades e cobranças', async () => {
    setup('coach');
    mockSetTuitionPlans([{ student_id: 'aluno-1', start_month: NOV }]);
    await openStudent();
    await screen.findByText('Ana Souza');
    expect(screen.queryByRole('header', { name: 'Mensalidade' })).toBeNull();
    const tables = mockGetSelects().map(([table]) => table);
    expect(tables).not.toContain('tuition_plans');
    expect(tables).not.toContain('invoices');
  });

  it('o treinador por link direto vê o aviso, sem o formulário', async () => {
    setup('coach');
    await renderApp('/alunos/aluno-1/mensalidade');
    expect(await screen.findByTestId('not-allowed')).toBeTruthy();
    expect(screen.queryByLabelText('Valor da mensalidade (R$)')).toBeNull();
    expect(mockGetSelects().map(([table]) => table)).not.toContain('tuition_plans');
  });
});

describe('definir a mensalidade do aluno', () => {
  it('primeira mensalidade: mês atual marcado, desconto pede motivo, valor final na hora', async () => {
    setup();
    put.mockResolvedValueOnce({ data: { id: 'plano-novo' }, error: null });
    await openTuitionForm();

    // O mês atual vem marcado; o próximo não.
    expect(screen.getByRole('radio', { name: /^Novembro \(este mês\)/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /^Dezembro/ })).not.toBeChecked();

    await fireEvent.changeText(screen.getByLabelText('Valor da mensalidade (R$)'), '150');
    await fireEvent.changeText(screen.getByLabelText('Dia do vencimento'), '10');
    // O dia 10 já passou em 20/11: vence no dia em que nasce.
    expect(
      screen.getByRole('radio', {
        name: 'Novembro (este mês), O dia 10 já passou: valor cheio, vencendo no dia em que a cobrança for criada.',
      }),
    ).toBeTruthy();
    expect(
      screen.getByRole('radio', { name: 'Dezembro, Primeira cobrança vence em 10 de dezembro.' }),
    ).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText('Desconto (%)'), '10%');
    expect(screen.getByLabelText('Valor da cobrança: R$ 135,00')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Salvar mensalidade' }));
    expect(await screen.findByText('Escolha o motivo do desconto.')).toBeTruthy();
    expect(put).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole('radio', { name: 'Irmãos' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar mensalidade' }));
    await waitFor(() => expect(put).toHaveBeenCalledTimes(1));
    expect(put).toHaveBeenCalledWith('/students/aluno-1/tuition-plan', {
      amountCents: 15000,
      dueDay: 10,
      discountPercent: 10,
      discountReason: 'sibling',
      startMonth: NOV,
    });
    // Volta para a ficha.
    await screen.findByRole('header', { name: 'Aluno' });
  });

  it('100% de desconto: avisa que não gera cobrança', async () => {
    setup();
    await openTuitionForm();
    await fireEvent.changeText(screen.getByLabelText('Valor da mensalidade (R$)'), '150,00');
    await fireEvent.changeText(screen.getByLabelText('Desconto (%)'), '100');
    expect(screen.getByLabelText('Bolsa integral: não gera cobrança.')).toBeTruthy();
  });

  it('valor e dia inválidos: diz o que fazer, sem chamar a API', async () => {
    setup();
    await openTuitionForm();
    await fireEvent.changeText(
      screen.getByLabelText('Valor da mensalidade (R$)'),
      'cento e cinquenta',
    );
    await fireEvent.changeText(screen.getByLabelText('Dia do vencimento'), '32');
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar mensalidade' }));
    expect(
      await screen.findByText('Valor não reconhecido. Use só números, ex.: 150,00.'),
    ).toBeTruthy();
    expect(screen.getByText('O dia do vencimento vai de 1 a 31.')).toBeTruthy();
    expect(put).not.toHaveBeenCalled();
  });

  it('já cobrado neste mês: sem escolha, a mudança vale a partir do próximo', async () => {
    setup();
    mockSetTuitionPlans([
      { student_id: 'aluno-1', start_month: NOV, amount_cents: 15000, due_day: 10 },
    ]);
    mockSetInvoices([{ student_id: 'aluno-1', reference_month: NOV }]);
    put.mockResolvedValueOnce({ data: { id: 'plano-dez' }, error: null });
    await openTuitionForm();

    // Começa preenchido com a mensalidade de agora.
    expect(screen.getByLabelText('Valor da mensalidade (R$)').props.value).toBe('150,00');
    expect(screen.queryByRole('radio', { name: /este mês/ })).toBeNull();
    expect(
      screen.getByText(
        'Novembro já está valendo com o valor de agora. A mudança vale a partir de dezembro.',
      ),
    ).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText('Valor da mensalidade (R$)'), '160,00');
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar mensalidade' }));
    await waitFor(() => expect(put).toHaveBeenCalledTimes(1));
    expect(put.mock.calls[0][1]).toEqual({
      amountCents: 16000,
      dueDay: 10,
      discountPercent: 0,
      discountReason: null,
      startMonth: null,
    });
  });

  it('erro do banco vira frase, e o formulário continua preenchido', async () => {
    setup();
    put.mockResolvedValueOnce({ data: null, error: { status: 400, code: 'student_inactive' } });
    await openTuitionForm();
    await fireEvent.changeText(screen.getByLabelText('Valor da mensalidade (R$)'), '150');
    await fireEvent.changeText(screen.getByLabelText('Dia do vencimento'), '10');
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar mensalidade' }));
    expect(
      await screen.findByText(
        'Este aluno está inativo. Reative o aluno para definir a mensalidade.',
      ),
    ).toBeTruthy();
    expect(screen.getByLabelText('Valor da mensalidade (R$)').props.value).toBe('150');
  });
});

describe('mensalidade da turma', () => {
  it('o dono aplica o mesmo valor a todos, depois de confirmar', async () => {
    setup();
    put.mockResolvedValueOnce({
      data: { students: 2, fromCurrentMonth: 1, fromNextMonth: 1 },
      error: null,
    });
    await renderApp('/turmas/sub9');
    await fireEvent.press(await screen.findByRole('button', { name: 'Mensalidade da turma' }));
    await screen.findByText('O valor vale para 2 alunos ativos de Sub-9.');
    // Sem desconto aqui: cada aluno mantém o dele.
    expect(screen.queryByLabelText('Desconto (%)')).toBeNull();
    expect(
      screen.getByText(
        'Quem já recebeu a cobrança de novembro muda só a partir de dezembro. O desconto de cada aluno continua.',
      ),
    ).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText('Valor da mensalidade (R$)'), '150');
    await fireEvent.changeText(screen.getByLabelText('Dia do vencimento'), '5');
    await fireEvent.press(screen.getByRole('button', { name: 'Aplicar à turma' }));
    expect(
      await screen.findByRole('header', { name: 'Aplicar R$ 150,00 a 2 alunos?' }),
    ).toBeTruthy();
    expect(put).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole('button', { name: 'Aplicar à turma' }));
    await waitFor(() => expect(put).toHaveBeenCalledTimes(1));
    expect(put).toHaveBeenCalledWith('/class-groups/sub9/tuition-plan', {
      amountCents: 15000,
      dueDay: 5,
      startMonth: NOV,
    });
    expect(await screen.findByRole('header', { name: 'Mensalidade aplicada' })).toBeTruthy();
    expect(screen.getByText('1 aluno a partir de novembro.')).toBeTruthy();
    expect(screen.getByText('1 aluno a partir de dezembro.')).toBeTruthy();
  });

  it('o treinador não vê o botão na turma', async () => {
    setup('coach');
    await renderApp('/turmas/sub9');
    await screen.findByRole('header', { name: 'Sub-9' });
    expect(screen.queryByRole('button', { name: 'Mensalidade da turma' })).toBeNull();
  });
});

describe('importar mensalidades', () => {
  const HEADER = 'Nome do aluno;Telefone do responsável (WhatsApp);Valor da mensalidade';

  function csvFile(lines: string[]) {
    pick.mockResolvedValueOnce({
      status: 'picked',
      name: 'mensalidades.csv',
      bytes: new TextEncoder().encode(lines.join('\r\n')),
    });
  }

  it('do passo da importação de alunos até o resultado, pedindo o dia para quem não tem mensalidade', async () => {
    setup();
    // Bia já tem R$ 150,00: a linha dela é "mesmo valor". Ana não tem mensalidade.
    mockSetTuitionPlans([
      { student_id: 'aluno-2', start_month: '2026-10-01', amount_cents: 15000 },
    ]);
    csvFile([
      HEADER,
      'ana souza;(12) 99123-4001;"170,00"',
      'Bia Lima;12991234002;150',
      'Fulano Inexistente;12991234003;150',
    ]);
    post.mockResolvedValueOnce({
      data: {
        importId: 'imp-1',
        results: [
          { line: 2, status: 'updated' },
          { line: 3, status: 'unchanged' },
        ],
      },
      error: null,
    });

    await renderApp('/alunos/importar');
    await fireEvent.press(await screen.findByRole('button', { name: 'Importar mensalidades' }));
    await screen.findByRole('header', { name: 'Importar mensalidades' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Escolher a planilha' }));

    await screen.findByRole('header', { name: 'Confira antes de salvar' });
    expect(screen.getByLabelText('1 valor novo para salvar')).toBeTruthy();
    expect(screen.getByLabelText('1 aluno já com este valor')).toBeTruthy();
    expect(screen.getByLabelText('1 linha com problema')).toBeTruthy();
    expect(screen.getByText(/Não achamos este aluno/)).toBeTruthy();
    expect(screen.getByRole('header', { name: '1 aluno ainda sem mensalidade' })).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Salvar 1 mensalidade' }));
    expect(await screen.findByText('O dia do vencimento vai de 1 a 31.')).toBeTruthy();
    expect(post).not.toHaveBeenCalled();

    await fireEvent.changeText(screen.getByLabelText('Dia do vencimento'), '10');
    await fireEvent.press(screen.getByRole('radio', { name: 'Dezembro' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar 1 mensalidade' }));
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    expect(post).toHaveBeenCalledWith('/imports/tuition', {
      schoolId: 'escola-a',
      source: 'csv',
      dueDay: 10,
      startMonth: DEC,
      rows: [
        { line: 2, name: 'ana souza', guardianPhone: '+5512991234001', amountCents: 17000 },
        { line: 3, name: 'Bia Lima', guardianPhone: '+5512991234002', amountCents: 15000 },
      ],
      rejected: [{ line: 4, code: 'student_not_found' }],
    });

    expect(await screen.findByRole('header', { name: 'Mensalidades salvas' })).toBeTruthy();
    expect(screen.getByLabelText('1 mensalidade salva')).toBeTruthy();
    expect(screen.getByLabelText('1 linha não entrou')).toBeTruthy();
  });

  it('o treinador não vê o atalho nem abre a tela', async () => {
    setup('coach');
    await renderApp('/alunos/importar-mensalidades');
    expect(await screen.findByTestId('not-allowed')).toBeTruthy();
    expect(
      mockGetSelects()
        .map(([table, columns]) => `${table}:${columns}`)
        .join(' '),
    ).not.toMatch(/tuition_plans/);
  });
});
