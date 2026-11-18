import { GUARDIAN_PAGE_MESSAGES, type GuardianInvoices } from '@futfuture/shared';
import { fireEvent, screen, within } from '@testing-library/react-native';
import { GuardianInvoicesSection } from '../src/guardianPage/GuardianInvoices';
import { qrMatrix, qrPath } from '../src/guardianPage/PixQrCode';
import { useLayoutMode } from '../src/frame/useLayoutMode';
import { renderWithTheme } from '../test/renderWithTheme';

jest.mock('../src/frame/useLayoutMode', () => ({ useLayoutMode: jest.fn(() => 'narrow') }));

const ID = (n: number) => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`;
const PIX = `FUTFUTURE-PIX-FICTICIO-${ID(2)}`;

const INVOICES: GuardianInvoices = {
  today: '2026-11-17',
  open: [
    {
      id: ID(1),
      studentFirstName: 'Ana',
      referenceMonth: '2026-10-01',
      dueDate: '2026-10-10',
      amountCents: 15000,
      // Ainda pendente no banco, mas vencida: a página mostra Atrasado.
      status: 'pending',
      pixCopyPaste: `FUTFUTURE-PIX-FICTICIO-${ID(1)}`,
      pixExpiresAt: '2026-01-01T00:00:00Z',
    },
    {
      id: ID(2),
      studentFirstName: 'Ana',
      referenceMonth: '2026-11-01',
      dueDate: '2026-11-30',
      amountCents: 15000,
      status: 'pending',
      pixCopyPaste: PIX,
      pixExpiresAt: '2099-01-01T00:00:00Z',
    },
    {
      id: ID(3),
      studentFirstName: 'Bruno',
      referenceMonth: '2026-11-01',
      dueDate: '2026-11-30',
      amountCents: 13500,
      status: 'pending',
      pixCopyPaste: null,
      pixExpiresAt: null,
    },
  ],
  paid: [
    {
      id: ID(10),
      studentFirstName: 'Ana',
      referenceMonth: '2026-09-01',
      amountCents: 15000,
      // 23h no dia 9 em São Paulo.
      paidAt: '2026-09-10T02:00:00Z',
    },
  ],
};

async function render(overrides: Partial<Parameters<typeof GuardianInvoicesSection>[0]> = {}) {
  const props = {
    invoices: INVOICES,
    timeZone: 'America/Sao_Paulo',
    onRefresh: jest.fn(),
    copyPix: jest.fn(async () => true),
    ...overrides,
  };
  await renderWithTheme(<GuardianInvoicesSection {...props} />);
  return props;
}

afterEach(() => jest.mocked(useLayoutMode).mockReturnValue('narrow'));

describe('mensalidades em aberto', () => {
  it('cada cobrança com aluno, mês, valor, vencimento e o selo com palavra', async () => {
    await render();
    const old = screen.getByTestId(`open-invoice-${ID(1)}`);
    expect(within(old).getByText('Ana · Mensalidade de outubro')).toBeOnTheScreen();
    expect(within(old).getByText('Atrasado')).toBeOnTheScreen();
    expect(within(old).getByText('Venceu em 10 de outubro')).toBeOnTheScreen();
    expect(within(old).getByText('R$ 150,00')).toBeOnTheScreen();

    const current = screen.getByTestId(`open-invoice-${ID(2)}`);
    expect(within(current).getByText('Pendente')).toBeOnTheScreen();
    expect(within(current).getByText('Vence em 30 de novembro')).toBeOnTheScreen();
  });

  it('Pix vencido ou ainda sem Pix: a frase, sem botão de copiar', async () => {
    await render();
    for (const id of [ID(1), ID(3)]) {
      const card = screen.getByTestId(`open-invoice-${id}`);
      expect(within(card).getByText(GUARDIAN_PAGE_MESSAGES.pixNotReady)).toBeOnTheScreen();
      expect(within(card).queryByRole('button', { name: /Copiar código Pix/ })).toBeNull();
    }
  });

  it('copiar manda o código Pix e avisa como colar', async () => {
    const props = await render();
    const card = screen.getByTestId(`open-invoice-${ID(2)}`);
    await fireEvent.press(
      within(card).getByRole('button', {
        name: 'Copiar código Pix de R$ 150,00, Ana · Mensalidade de novembro',
      }),
    );
    expect(props.copyPix).toHaveBeenCalledWith(PIX);
    expect(await within(card).findByText(GUARDIAN_PAGE_MESSAGES.pixCopied)).toBeOnTheScreen();
    expect(within(card).queryByTestId('pix-code')).toBeNull();
  });

  it('sem área de transferência: mostra o código para copiar à mão', async () => {
    await render({ copyPix: jest.fn(async () => false) });
    const card = screen.getByTestId(`open-invoice-${ID(2)}`);
    await fireEvent.press(within(card).getByRole('button', { name: /Copiar código Pix/ }));
    expect(await within(card).findByText(GUARDIAN_PAGE_MESSAGES.pixCopyFailed)).toBeOnTheScreen();
    expect(within(card).getByTestId('pix-code')).toHaveTextContent(PIX);
  });

  it('celular: o QR Code fica atrás de "Mostrar QR Code"', async () => {
    await render();
    const card = screen.getByTestId(`open-invoice-${ID(2)}`);
    expect(within(card).queryByTestId('pix-qr-code')).toBeNull();
    await fireEvent.press(within(card).getByRole('button', { name: /Mostrar QR Code do Pix/ }));
    expect(within(card).getByTestId('pix-qr-code')).toBeOnTheScreen();
    expect(
      within(card).getByLabelText('QR Code do Pix de R$ 150,00, Ana · Mensalidade de novembro'),
    ).toBeOnTheScreen();
  });

  it('web larga: o QR Code já aparece', async () => {
    jest.mocked(useLayoutMode).mockReturnValue('wide');
    await render();
    const card = screen.getByTestId(`open-invoice-${ID(2)}`);
    expect(within(card).getByTestId('pix-qr-code')).toBeOnTheScreen();
  });

  it('nada em aberto e "Já pagou? Atualizar"', async () => {
    const props = await render({ invoices: { ...INVOICES, open: [] } });
    expect(screen.getByText(GUARDIAN_PAGE_MESSAGES.noOpenInvoices)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Já pagou? Atualizar' }));
    expect(props.onRefresh).toHaveBeenCalledTimes(1);
  });
});

describe('pagamentos', () => {
  it('aluno, mês, valor e a data no fuso da escola, com o selo Pago', async () => {
    await render();
    expect(screen.getByText('Ana · setembro')).toBeOnTheScreen();
    expect(screen.getByText('Pago em 09/09')).toBeOnTheScreen();
    expect(screen.getAllByText('Pago').length).toBeGreaterThan(0);
  });

  it('sem pagamentos: a frase', async () => {
    await render({ invoices: { ...INVOICES, paid: [] } });
    expect(screen.getByText(GUARDIAN_PAGE_MESSAGES.noPayments)).toBeOnTheScreen();
  });
});

describe('QR Code', () => {
  it('a matriz é quadrada, com os três quadrados de posição, e o mesmo texto dá a mesma matriz', () => {
    const matrix = qrMatrix(PIX);
    const size = matrix.length;
    expect(size).toBeGreaterThanOrEqual(21);
    expect((size - 17) % 4).toBe(0);
    for (const row of matrix) expect(row).toHaveLength(size);
    // Cantos de cima à esquerda, cima à direita e embaixo à esquerda: módulo escuro.
    expect(matrix[0]![0]).toBe(true);
    expect(matrix[0]![size - 1]).toBe(true);
    expect(matrix[size - 1]![0]).toBe(true);
    expect(qrMatrix(PIX)).toEqual(matrix);
    expect(qrMatrix(`${PIX}x`)).not.toEqual(matrix);
  });

  it('o caminho junta os módulos escuros de cada linha, com a margem', () => {
    expect(
      qrPath(
        [
          [true, true, false, true],
          [false, false, false, false],
        ],
        4,
      ),
    ).toBe('M4 4h2v1h-2zM7 4h1v1h-1z');
  });
});
