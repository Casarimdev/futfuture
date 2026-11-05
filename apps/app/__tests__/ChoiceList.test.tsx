import { fireEvent, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { StyleSheet } from 'react-native';
import { ChoiceList } from '../src/components';
import { createTheme } from '../src/theme';
import { renderWithTheme } from '../test/renderWithTheme';

const theme = createTheme('light');

const options = [
  { value: 'a', title: 'Sub-9 manhã', detail: 'Ter e Qui, 8h às 9h' },
  { value: 'b', title: 'Sub-13 noite', detail: 'Seg, Qua e Sex, 18h30 às 20h' },
];

function rowStyle(name: string) {
  return StyleSheet.flatten(screen.getByRole('radio', { name }).props.style);
}

function Controlled({ onChange }: { onChange?: (value: string) => void }) {
  const [value, setValue] = useState<string | null>(null);
  return (
    <ChoiceList
      label="Turma"
      options={options}
      value={value}
      onChange={(next) => {
        setValue(next);
        onChange?.(next);
      }}
    />
  );
}

describe('ChoiceList', () => {
  it('cada opção é um radio com nome e detalhe, na ordem dada', async () => {
    await renderWithTheme(<Controlled />);
    expect(screen.getAllByRole('radio').map((row) => row.props.accessibilityLabel)).toEqual([
      'Sub-9 manhã, Ter e Qui, 8h às 9h',
      'Sub-13 noite, Seg, Qua e Sex, 18h30 às 20h',
    ]);
    expect(screen.getByLabelText('Turma').props.accessibilityRole).toBe('radiogroup');
  });

  it('tocar na linha marca só ela, com check, negrito e borda 2px, além da cor', async () => {
    const onChange = jest.fn();
    await renderWithTheme(<Controlled onChange={onChange} />);

    await fireEvent.press(screen.getByRole('radio', { name: /Sub-13 noite/ }));
    expect(onChange).toHaveBeenLastCalledWith('b');
    expect(screen.getByRole('radio', { name: /Sub-13 noite/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /Sub-9 manhã/ })).not.toBeChecked();

    expect(screen.getByTestId('choice-b-check')).toBeOnTheScreen();
    expect(screen.queryByTestId('choice-a-check')).toBeNull();
    expect(rowStyle('Sub-13 noite, Seg, Qua e Sex, 18h30 às 20h')).toMatchObject({
      borderWidth: theme.line.focus,
      borderColor: theme.colors.brand,
      backgroundColor: theme.colors.brandTint,
    });
    expect(rowStyle('Sub-9 manhã, Ter e Qui, 8h às 9h')).toMatchObject({
      borderWidth: theme.line.border,
      borderColor: theme.colors.borderStrong,
    });
    const checkedTitle = StyleSheet.flatten(screen.getByText('Sub-13 noite').props.style);
    const uncheckedTitle = StyleSheet.flatten(screen.getByText('Sub-9 manhã').props.style);
    expect(checkedTitle.fontFamily).not.toBe(uncheckedTitle.fontFamily);

    await fireEvent.press(screen.getByRole('radio', { name: /Sub-9 manhã/ }));
    expect(screen.getByRole('radio', { name: /Sub-9 manhã/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /Sub-13 noite/ })).not.toBeChecked();
  });

  it('linha com pelo menos 44 px de altura, que não muda de tamanho ao marcar', async () => {
    await renderWithTheme(<Controlled />);
    const before = rowStyle('Sub-9 manhã, Ter e Qui, 8h às 9h');
    expect(before.minHeight).toBeGreaterThanOrEqual(44);
    await fireEvent.press(screen.getByRole('radio', { name: /Sub-9 manhã/ }));
    const after = rowStyle('Sub-9 manhã, Ter e Qui, 8h às 9h');
    expect(Number(after.padding) + Number(after.borderWidth)).toBe(
      Number(before.padding) + Number(before.borderWidth),
    );
  });

  it('mostra o erro', async () => {
    await renderWithTheme(
      <ChoiceList
        label="Turma"
        options={options}
        value={null}
        onChange={jest.fn()}
        error="Escolha a turma do aluno."
      />,
    );
    expect(screen.getByText('Escolha a turma do aluno.')).toBeOnTheScreen();
  });
});
