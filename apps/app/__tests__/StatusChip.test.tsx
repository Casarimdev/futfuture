import { screen } from '@testing-library/react-native';
import { StatusChip, type InvoiceStatus } from '../src/components';
import { renderWithTheme } from '../test/renderWithTheme';

const cases: [InvoiceStatus, string][] = [
  ['paid', 'Pago'],
  ['paid_manual', 'Pago por fora'],
  ['pending', 'Pendente'],
  ['overdue', 'Atrasado'],
  ['cancelled', 'Cancelada'],
];

describe('StatusChip', () => {
  it.each(cases)(
    '%s mostra a palavra "%s", o ícone e o rótulo de acessibilidade',
    async (status, word) => {
      await renderWithTheme(<StatusChip status={status} />);

      expect(screen.getByText(word)).toBeOnTheScreen();
      expect(
        screen.getByTestId(`status-icon-${status}`, { includeHiddenElements: true }),
      ).toBeOnTheScreen();
      expect(screen.getByLabelText(`Status: ${word}`)).toBeOnTheScreen();
    },
  );
});
