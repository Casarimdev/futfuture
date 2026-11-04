import { fireEvent, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { StyleSheet } from 'react-native';
import { DayPicker } from '../src/components';
import { createTheme } from '../src/theme';
import { renderWithTheme } from '../test/renderWithTheme';

const theme = createTheme('light');

function chipStyle(name: string) {
  return StyleSheet.flatten(screen.getByRole('checkbox', { name }).props.style);
}

describe('DayPicker', () => {
  it('mostra os dias na ordem da tela, da segunda ao domingo, com o nome completo', async () => {
    await renderWithTheme(<DayPicker label="Dias de treino" value={[]} onChange={jest.fn()} />);

    expect(screen.getAllByRole('checkbox').map((chip) => chip.props.accessibilityLabel)).toEqual([
      'segunda-feira',
      'terça-feira',
      'quarta-feira',
      'quinta-feira',
      'sexta-feira',
      'sábado',
      'domingo',
    ]);
    expect(screen.getByText('Seg')).toBeOnTheScreen();
    expect(screen.getByText('Dom')).toBeOnTheScreen();
  });

  it('marca e desmarca devolvendo os valores do banco (0 = domingo), em ordem', async () => {
    function Controlled({ onChange }: { onChange: (days: number[]) => void }) {
      const [days, setDays] = useState<number[]>([3]);
      return (
        <DayPicker
          label="Dias de treino"
          value={days}
          onChange={(next) => {
            setDays(next);
            onChange(next);
          }}
        />
      );
    }
    const onChange = jest.fn();
    await renderWithTheme(<Controlled onChange={onChange} />);

    await fireEvent.press(screen.getByRole('checkbox', { name: 'domingo' }));
    expect(onChange).toHaveBeenLastCalledWith([0, 3]);
    await fireEvent.press(screen.getByRole('checkbox', { name: 'segunda-feira' }));
    expect(onChange).toHaveBeenLastCalledWith([0, 1, 3]);
    await fireEvent.press(screen.getByRole('checkbox', { name: 'quarta-feira' }));
    expect(onChange).toHaveBeenLastCalledWith([0, 1]);

    expect(screen.getByRole('checkbox', { name: 'domingo' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'quarta-feira' })).not.toBeChecked();
  });

  it('marcado não é só cor: tem check, negrito e borda 2px brand', async () => {
    await renderWithTheme(<DayPicker label="Dias de treino" value={[1]} onChange={jest.fn()} />);

    expect(screen.getByTestId('day-1-check')).toBeOnTheScreen();
    expect(screen.queryByTestId('day-2-check')).toBeNull();

    const checked = chipStyle('segunda-feira');
    expect(checked).toMatchObject({
      backgroundColor: theme.colors.brandTint,
      borderColor: theme.colors.brand,
      borderWidth: 2,
    });
    const unchecked = chipStyle('terça-feira');
    expect(unchecked).toMatchObject({
      backgroundColor: theme.colors.surfaceRaised,
      borderColor: theme.colors.borderStrong,
      borderWidth: 1,
    });
    // A borda maior é compensada no padding: o chip não muda de tamanho.
    expect(checked.paddingHorizontal + checked.borderWidth).toBe(
      unchecked.paddingHorizontal + unchecked.borderWidth,
    );

    const boldWeight = StyleSheet.flatten(screen.getByText('Seg').props.style).fontFamily;
    const normalWeight = StyleSheet.flatten(screen.getByText('Ter').props.style).fontFamily;
    expect(boldWeight).not.toBe(normalWeight);
    expect(StyleSheet.flatten(screen.getByText('Seg').props.style).color).toBe(theme.colors.brand);
  });

  it('cada chip tem pelo menos 44×44 de área de toque', async () => {
    await renderWithTheme(<DayPicker label="Dias de treino" value={[]} onChange={jest.fn()} />);

    for (const chip of screen.getAllByRole('checkbox')) {
      const style = StyleSheet.flatten(chip.props.style);
      expect(style.minHeight).toBeGreaterThanOrEqual(44);
      expect(style.minWidth).toBeGreaterThanOrEqual(44);
    }
  });

  it('mostra o erro abaixo dos dias', async () => {
    await renderWithTheme(
      <DayPicker
        label="Dias de treino"
        value={[]}
        onChange={jest.fn()}
        error="Escolha pelo menos um dia de treino."
      />,
    );
    expect(screen.getByText('Escolha pelo menos um dia de treino.')).toBeOnTheScreen();
  });

  it('grade de larguras iguais: os chips da segunda linha têm a largura dos da primeira', async () => {
    await renderWithTheme(<DayPicker label="Dias de treino" value={[1]} onChange={jest.fn()} />);

    // 4 colunas e 3 vãos de space-2 (8): (344 - 24) / 4 = 80.
    await fireEvent(screen.getByTestId('day-grid'), 'layout', {
      nativeEvent: { layout: { width: 344, height: 100, x: 0, y: 0 } },
    });
    const widths = screen
      .getAllByRole('checkbox')
      .map((chip) => StyleSheet.flatten(chip.props.style).width);
    expect(widths).toEqual([80, 80, 80, 80, 80, 80, 80]);
  });

  it('conteúdo do chip centralizado na vertical, marcado ou não', async () => {
    await renderWithTheme(<DayPicker label="Dias de treino" value={[1]} onChange={jest.fn()} />);

    for (const name of ['segunda-feira', 'terça-feira']) {
      expect(chipStyle(name)).toMatchObject({
        alignItems: 'center',
        alignContent: 'center',
        justifyContent: 'center',
      });
    }
  });
});
