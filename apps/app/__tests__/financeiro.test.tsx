import {
  EXPORT_SHEET_HEADERS,
  formatBRL,
  NETWORK_ERROR_MESSAGE,
  readXlsx,
} from '@futfuture/shared';
import { router } from 'expo-router';
import { act, fireEvent, screen, waitFor, within } from 'expo-router/testing-library';
import { downloadExport } from '../src/finance/downloadExport';
import { useLayoutMode } from '../src/frame/useLayoutMode';
import { isDemoMode } from '../src/lib/env';
import { renderApp } from '../test/renderApp';
import { supabaseMock } from '../test/supabaseMock';

jest.mock('../src/lib/supabase');
// O arquivo não é baixado de verdade: o teste lê os bytes que iriam para o download.
jest.mock('../src/finance/downloadExport', () => ({ downloadExport: jest.fn() }));
jest.mock('../src/frame/useLayoutMode', () => ({ useLayoutMode: jest.fn(() => 'narrow') }));
jest.mock('../src/lib/env', () => ({
  ...jest.requireActual('../src/lib/env'),
  isDemoMode: jest.fn(() => false),
}));

const {
  mockGetInvoices,
  mockReset,
  mockSession,
  mockSetClassGroups,
  mockSetInvoices,
  mockSetSchool,
  mockSetSession,
  mockSetStudents,
  mockToday,
  supabase,
} = supabaseMock;

const school = { id: 'escola-a', name: 'Escolinha Bola de Ouro', city: 'Taubaté' };

function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

const today = mockToday();
const month = `${today.slice(0, 8)}01`;
const lastMonth = `${addDays(month, -1).slice(0, 8)}01`;
const lastMonthDue = `${lastMonth.slice(0, 8)}10`;
/** Fim do mês: vence hoje ou depois, qualquer que seja o dia em que o teste roda. */
const endOfMonth = addDays(`${addDays(month, 32).slice(0, 8)}01`, -1);
const daysLate = Math.round((Date.parse(today) - Date.parse(lastMonthDue)) / 86_400_000);

/** "R$ 150,00" como o formatBRL escreve (espaço não separável). */
function brl(value: string): string {
  return formatBRL(Number(value.replace(/\./g, '').replace(',', '')));
}

function br(date: string): string {
  return `${date.slice(8, 10)}/${date.slice(5, 7)}/${date.slice(0, 4)}`;
}

function setup(role: 'owner' | 'admin' | 'coach' = 'owner') {
  mockReset();
  mockSetSession(mockSession());
  mockSetSchool(school, role);
  mockSetClassGroups([
    { id: 'sub9', name: 'Sub-9', weekdays: [2, 4], start_time: '08:00:00', end_time: '09:00:00' },
    { id: 'sub11', name: 'Sub-11', weekdays: [3], start_time: '18:00:00', end_time: '19:00:00' },
  ]);
  mockSetStudents([
    {
      id: 'ana',
      name: 'Ana Teste',
      classGroupIds: ['sub9'],
      guardian: { name: 'Maria Teste', phone: '+5512991234567' },
    },
    { id: 'bia', name: 'Bia Teste', classGroupIds: ['sub11'] },
    { id: 'caio', name: 'Caio Teste', classGroupIds: ['sub9'] },
    { id: 'duda', name: 'Duda Teste', classGroupIds: [] },
  ]);
  mockSetInvoices([
    {
      id: 'c-ana',
      student_id: 'ana',
      reference_month: lastMonth,
      due_date: lastMonthDue,
      status: 'overdue',
    },
    {
      id: 'c-bia',
      student_id: 'bia',
      reference_month: month,
      due_date: endOfMonth,
      amount_cents: 13500,
    },
    {
      id: 'c-caio',
      student_id: 'caio',
      reference_month: month,
      due_date: endOfMonth,
      status: 'paid_manual',
      method: 'manual',
      paid_at: `${today}T15:00:00Z`,
      paid_amount_cents: 15000,
    },
    {
      id: 'c-duda',
      student_id: 'duda',
      reference_month: month,
      due_date: endOfMonth,
      status: 'cancelled',
      cancelled_at: `${today}T15:00:00Z`,
      amount_cents: 20000,
    },
  ]);
}

async function openFinance() {
  const app = await renderApp('/inicio');
  await screen.findByTestId('screen-content');
  await act(async () => router.push('/financeiro'));
  await screen.findByTestId('finance-summary');
  return app;
}

async function openInvoice(id: string) {
  const app = await renderApp('/inicio');
  await screen.findByTestId('screen-content');
  await act(async () => router.push(`/financeiro/${id}` as never));
  await screen.findByTestId('invoice-card');
  return app;
}

function metric(testID: string): string {
  const node = screen.getByTestId(testID);
  return within(node)
    .getAllByText(/./)
    .map((text) => String(text.props.children))
    .join(' | ');
}

beforeEach(() => setup());
afterEach(() => jest.mocked(useLayoutMode).mockReturnValue('narrow'));

describe('painel do mês', () => {
  it('os números batem com a soma das cobranças do mês', async () => {
    await openFinance();
    // Do mês: Bia pendente 135, Caio pago por fora 150, Duda cancelada (fora). Ana é do mês passado.
    expect(metric('metric-expected')).toBe(`Esperado | ${brl('285,00')} | 2 cobranças`);
    expect(metric('metric-received')).toBe(`Recebido | ${brl('150,00')} | 1 cobrança`);
    expect(metric('metric-pending')).toBe(`Pendente | ${brl('135,00')} | 1 cobrança`);
    expect(metric('metric-overdue')).toBe(`Atrasado | ${brl('0,00')} | 0 cobranças`);
    expect(
      within(screen.getByTestId('other-months-overdue')).getByText(
        'Além disso, 1 cobrança atrasada de meses anteriores.',
      ),
    ).toBeOnTheScreen();
    expect(supabase.rpc).toHaveBeenCalledWith('finance_invoices', {
      p_school_id: 'escola-a',
      p_month: month,
    });
  });

  it('lista do mês: palavra e ícone da situação, ordem por vencimento e nome', async () => {
    await openFinance();
    const list = screen.getByTestId('invoice-list');
    const rows = within(list).getAllByRole('button');
    expect(rows.map((row) => row.props.accessibilityLabel)).toEqual([
      `Bia Teste, ${brl('135,00')}, Pendente, Vence ${br(endOfMonth).slice(0, 5)}`,
      `Caio Teste, ${brl('150,00')}, Pago por fora, Vence ${br(endOfMonth).slice(0, 5)}`,
      `Duda Teste, ${brl('200,00')}, Cancelada, Vence ${br(endOfMonth).slice(0, 5)}`,
    ]);
    expect(within(list).getAllByLabelText(/^Status: /)).toHaveLength(3);
  });

  it('"Atrasadas": de qualquer mês, com dias de atraso e telefone do responsável', async () => {
    await openFinance();
    await fireEvent.press(screen.getByRole('radio', { name: 'Atrasadas' }));
    const rows = within(screen.getByTestId('invoice-list')).getAllByRole('button');
    expect(rows).toHaveLength(1);
    const late = daysLate === 1 ? '1 dia de atraso' : `${daysLate} dias de atraso`;
    expect(rows[0]!.props.accessibilityLabel).toContain(late);
    expect(rows[0]!.props.accessibilityLabel).toContain('(12) 99123-4567');
    expect(rows[0]!.props.accessibilityLabel).toMatch(/Mensalidade de /);
  });

  it('"Ver atrasadas" no resumo liga o mesmo filtro', async () => {
    await openFinance();
    await fireEvent.press(screen.getByRole('button', { name: 'Ver atrasadas' }));
    expect(screen.getByRole('radio', { name: 'Atrasadas' })).toBeChecked();
  });

  it('filtro de turma e "Sem turma"', async () => {
    await openFinance();
    await fireEvent.press(screen.getByRole('radio', { name: 'Sub-11' }));
    expect(
      within(screen.getByTestId('invoice-list'))
        .getAllByRole('button')
        .map((row) => row.props.accessibilityLabel.split(',')[0]),
    ).toEqual(['Bia Teste']);
    await fireEvent.press(screen.getByRole('radio', { name: 'Sem turma' }));
    expect(
      within(screen.getByTestId('invoice-list'))
        .getAllByRole('button')
        .map((row) => row.props.accessibilityLabel.split(',')[0]),
    ).toEqual(['Duda Teste']);
  });

  it('meses: o próximo fica desabilitado no mês atual; o anterior lê o mês de antes', async () => {
    await openFinance();
    expect(screen.getByRole('button', { name: /^Próximo mês/ })).toBeDisabled();
    await fireEvent.press(screen.getByRole('button', { name: /^Mês anterior/ }));
    await waitFor(() =>
      expect(supabase.rpc).toHaveBeenCalledWith('finance_invoices', {
        p_school_id: 'escola-a',
        p_month: lastMonth,
      }),
    );
    await screen.findByTestId('finance-summary');
    expect(metric('metric-overdue')).toBe(`Atrasado | ${brl('150,00')} | 1 cobrança`);
    expect(screen.getByRole('button', { name: /^Próximo mês/ })).toBeEnabled();
  });

  it('sem cobrança no mês: a frase do que fazer', async () => {
    mockSetInvoices([]);
    await openFinance();
    expect(screen.getByText(/^Nenhuma cobrança em /)).toBeOnTheScreen();
  });

  it('erro na leitura: a mensagem e o tentar de novo', async () => {
    supabase.rpc.mockImplementation(async (fn: string) =>
      fn === 'finance_invoices'
        ? { data: null, error: { message: 'x', details: '', hint: '', code: '' }, status: 0 }
        : { data: null, error: null, status: 200 },
    );
    const app = await renderApp('/inicio');
    await screen.findByTestId('screen-content');
    await act(async () => router.push('/financeiro'));
    expect(await screen.findByText(/Confira sua internet/)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeOnTheScreen();
    expect(app.getPathname()).toBe('/financeiro');
  });

  it('tocar numa cobrança abre o detalhe', async () => {
    const app = await openFinance();
    await fireEvent.press(within(screen.getByTestId('invoice-list')).getAllByRole('button')[0]!);
    expect(app.getPathname()).toBe('/financeiro/c-bia');
    expect(await screen.findByTestId('invoice-card')).toBeOnTheScreen();
  });

  it('web larga: colunas e os quatro números lado a lado', async () => {
    jest.mocked(useLayoutMode).mockReturnValue('wide');
    await openFinance();
    for (const header of ['Aluno', 'Turma', 'Vencimento', 'Valor', 'Situação']) {
      // O cabeçalho é visual (escondido do leitor de tela: as linhas já dizem tudo).
      expect(
        within(screen.getByTestId('invoice-list')).getByText(header, {
          includeHiddenElements: true,
        }),
      ).toBeOnTheScreen();
    }
  });
});

describe('detalhe: baixa manual', () => {
  it('pendente: "Marcar como pago por fora" no rodapé, data de hoje, confirma e mostra pago', async () => {
    await openInvoice('c-bia');
    expect(screen.getByLabelText('Status: Pendente')).toBeOnTheScreen();
    const [footer] = screen.getAllByTestId(/^screen-footer/);
    await fireEvent.press(
      within(footer!).getByRole('button', { name: 'Marcar como pago por fora' }),
    );
    expect(screen.getByTestId('paid-on').props.value).toBe(br(today));
    await fireEvent.press(screen.getByRole('button', { name: 'Confirmar pagamento' }));
    expect(supabase.rpc).toHaveBeenCalledWith('mark_invoice_paid_manual', {
      p_invoice_id: 'c-bia',
      p_paid_on: today,
    });
    expect(await screen.findByText('Pagamento por fora registrado.')).toBeOnTheScreen();
    expect(await screen.findByLabelText('Status: Pago por fora')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Marcar como pago por fora' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cancelar cobrança' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Desfazer pagamento por fora' })).toBeOnTheScreen();
  });

  it('data no futuro ou incompleta: o erro no campo, sem chamar o banco', async () => {
    await openInvoice('c-bia');
    await fireEvent.press(screen.getByRole('button', { name: 'Marcar como pago por fora' }));
    await fireEvent.changeText(screen.getByTestId('paid-on'), br(addDays(today, 1)));
    await fireEvent.press(screen.getByRole('button', { name: 'Confirmar pagamento' }));
    expect(
      await screen.findByText('A data do pagamento não pode ser depois de hoje.'),
    ).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByTestId('paid-on'), '0211');
    await fireEvent.press(screen.getByRole('button', { name: 'Confirmar pagamento' }));
    expect(await screen.findByText('Digite a data do pagamento.')).toBeOnTheScreen();
    expect(
      supabase.rpc.mock.calls.filter(([fn]) => fn === 'mark_invoice_paid_manual'),
    ).toHaveLength(0);
  });

  it('o banco recusa (já encerrada): a frase sem jargão, a tela continua', async () => {
    await openInvoice('c-bia');
    supabase.rpc.mockResolvedValueOnce({
      data: null,
      error: { message: 'segredo', details: '', hint: 'invoice_closed', code: 'P0001' },
      status: 400,
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Marcar como pago por fora' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Confirmar pagamento' }));
    expect(await screen.findByText(/já foi paga ou cancelada/)).toBeOnTheScreen();
    expect(screen.queryByText(/segredo/)).toBeNull();
  });
});

describe('detalhe: desfazer e cancelar', () => {
  it('paga por fora: desfazer pede confirmação e volta para pendente', async () => {
    await openInvoice('c-caio');
    expect(screen.getByLabelText('Status: Pago por fora')).toBeOnTheScreen();
    expect(screen.queryByTestId(/^screen-footer/)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Desfazer pagamento por fora' }));
    expect(screen.getByText('Desfazer o pagamento por fora?')).toBeOnTheScreen();
    expect(screen.getByText(/volta a ficar pendente/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Desfazer pagamento' }));
    expect(supabase.rpc).toHaveBeenCalledWith('undo_manual_payment', { p_invoice_id: 'c-caio' });
    expect(await screen.findByText('Pagamento por fora desfeito.')).toBeOnTheScreen();
    expect(await screen.findByLabelText('Status: Pendente')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Marcar como pago por fora' })).toBeOnTheScreen();
  });

  it('desfazer e voltar: nada muda', async () => {
    await openInvoice('c-caio');
    await fireEvent.press(screen.getByRole('button', { name: 'Desfazer pagamento por fora' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Manter pago por fora' }));
    expect(supabase.rpc.mock.calls.some(([fn]) => fn === 'undo_manual_payment')).toBe(false);
    expect(mockGetInvoices().find((row) => row.id === 'c-caio')?.status).toBe('paid_manual');
  });

  it('cancelar pede confirmação; depois, cancelada não muda mais', async () => {
    await openInvoice('c-bia');
    await fireEvent.press(screen.getByRole('button', { name: 'Cancelar cobrança' }));
    expect(screen.getByText('Cancelar esta cobrança?')).toBeOnTheScreen();
    expect(screen.getByText(/135,00\) fica cancelada e não pode ser reaberta/)).toBeOnTheScreen();
    const confirm = screen.getAllByRole('button', { name: 'Cancelar cobrança' });
    await fireEvent.press(confirm[confirm.length - 1]!);
    expect(supabase.rpc).toHaveBeenCalledWith('cancel_invoice', { p_invoice_id: 'c-bia' });
    expect(await screen.findByText('Cobrança cancelada.')).toBeOnTheScreen();
    expect(await screen.findByLabelText('Status: Cancelada')).toBeOnTheScreen();
    // A frase de sucesso já diz que foi cancelada: a nota de baixo não repete.
    expect(screen.queryByText('Cobrança cancelada. Ela não muda mais.')).toBeNull();
    for (const name of [/Marcar/, /Cancelar cobrança/, /Desfazer/]) {
      expect(screen.queryByRole('button', { name })).toBeNull();
    }
  });

  it('paga pelo app: sem ação nenhuma', async () => {
    mockSetInvoices([
      {
        id: 'c-app',
        student_id: 'bia',
        reference_month: month,
        due_date: endOfMonth,
        status: 'paid',
        method: 'pix',
        paid_at: `${today}T15:00:00Z`,
        paid_amount_cents: 15000,
      },
    ]);
    await openInvoice('c-app');
    expect(screen.getByText('Paga pelo app. Esta cobrança não muda mais.')).toBeOnTheScreen();
    for (const name of [/Marcar/, /Cancelar cobrança/, /Desfazer/]) {
      expect(screen.queryByRole('button', { name })).toBeNull();
    }
  });

  it('atrasada mostra os dias de atraso e o telefone', async () => {
    await openInvoice('c-ana');
    expect(screen.getByLabelText('Status: Atrasado')).toBeOnTheScreen();
    expect(screen.getByText('(12) 99123-4567')).toBeOnTheScreen();
    expect(
      screen.getByText(daysLate === 1 ? '1 dia de atraso' : `${daysLate} dias de atraso`),
    ).toBeOnTheScreen();
  });

  it('cobrança que não existe: a frase e o voltar', async () => {
    const app = await renderApp('/inicio');
    await screen.findByTestId('screen-content');
    await act(async () => router.push('/financeiro/nao-existe' as never));
    expect(await screen.findByText(/Não encontramos essa cobrança/)).toBeOnTheScreen();
    expect(app.getPathname()).toBe('/financeiro/nao-existe');
  });
});

describe('cartões do início', () => {
  it('sem modo demonstração: os números reais, sem o selo', async () => {
    jest.mocked(isDemoMode).mockReturnValue(false);
    await renderApp('/inicio');
    const card = await screen.findByTestId('card-received');
    expect(within(card).getByText(`${brl('150,00')}`)).toBeOnTheScreen();
    expect(within(card).queryByTestId('demo-tag')).toBeNull();
    expect(await screen.findByTestId('card-overdue')).toBeOnTheScreen();
  });
});

describe('exportar dados', () => {
  const download = jest.mocked(downloadExport);
  beforeEach(() => download.mockReset().mockResolvedValue(null));

  it('gera a planilha sem CPF e entrega com o nome da escola e a data', async () => {
    // CPF guardado no aluno e no responsável: nada disso pode ir para o arquivo.
    mockSetStudents([
      {
        id: 'ana',
        name: 'Ana Teste',
        document: '52998224725',
        classGroupIds: ['sub9'],
        guardian: { name: 'Maria Teste', phone: '+5512991234567', document: '11144477735' },
      },
    ]);
    mockSetInvoices([
      { id: 'c-ana', student_id: 'ana', reference_month: month, amount_cents: 15000 },
    ]);
    await openFinance();
    await fireEvent.press(
      screen.getByRole('button', { name: 'Exportar dados da escola em planilha' }),
    );

    const fileName = `futfuture-escolinha-bola-de-ouro-${today}.xlsx`;
    expect(await screen.findByText(`Planilha pronta: ${fileName}.`)).toBeOnTheScreen();
    expect(download).toHaveBeenCalledTimes(1);
    const [bytes, name] = download.mock.calls[0]!;
    expect(name).toBe(fileName);

    // A primeira aba (Alunos) volta pela leitura da tarefa 8.
    const students = readXlsx(bytes).rows.map((row) => row.cells);
    expect(students[0]).toEqual([...EXPORT_SHEET_HEADERS.students]);
    expect(students[1]?.slice(0, 5)).toEqual([
      'Ana Teste',
      'Ativo',
      'Sub-9',
      'Maria Teste',
      '(12) 99123-4567',
    ]);
    // Nem o CPF do aluno nem o do responsável vão para a planilha (as 4 abas, o formato e o
    // dinheiro a partir dos centavos estão nos testes do shared, packages/shared/test/export).
    const cells = students.flat().map(String);
    expect(cells).not.toContain('52998224725');
    expect(cells).not.toContain('11144477735');
    expect(cells.some((cell) => cell.includes('CPF'))).toBe(false);
  });

  it('erro na leitura: a frase, e nenhum arquivo', async () => {
    await openFinance();
    jest
      .mocked(supabase.rpc)
      .mockResolvedValueOnce({ data: null, error: { message: 'x' }, status: 0 } as never);
    await fireEvent.press(
      screen.getByRole('button', { name: 'Exportar dados da escola em planilha' }),
    );
    expect(await screen.findByText(NETWORK_ERROR_MESSAGE)).toBeOnTheScreen();
    expect(download).not.toHaveBeenCalled();
  });

  it('o aparelho não entrega o arquivo: a frase que o download devolve', async () => {
    download.mockResolvedValueOnce('Não deu para gerar o arquivo. Tente de novo.');
    await openFinance();
    await fireEvent.press(
      screen.getByRole('button', { name: 'Exportar dados da escola em planilha' }),
    );
    expect(
      await screen.findByText('Não deu para gerar o arquivo. Tente de novo.'),
    ).toBeOnTheScreen();
  });
});
