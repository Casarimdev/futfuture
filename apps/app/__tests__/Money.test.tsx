import { screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { Money } from '../src/components';
import { renderWithTheme } from '../test/renderWithTheme';

describe('Money', () => {
  it('mostra centavos em reais com números tabulares', async () => {
    await renderWithTheme(<Money cents={125000} />);

    const text = screen.getByText('R$ 1.250,00');
    expect(StyleSheet.flatten(text.props.style).fontVariant).toEqual(['tabular-nums']);
  });

  it('no display, limita o crescimento da fonte a 1,3x', async () => {
    await renderWithTheme(<Money cents={15000} variant="displayLg" />);

    const text = screen.getByText('R$ 150,00');
    expect(text.props.maxFontSizeMultiplier).toBe(1.3);
    expect(text.props.allowFontScaling).toBe(true);
  });
});
