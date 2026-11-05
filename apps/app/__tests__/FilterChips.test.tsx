import { fireEvent, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { StyleSheet } from 'react-native';
import { FilterChips } from '../src/components';
import { createTheme } from '../src/theme';
import { renderWithTheme } from '../test/renderWithTheme';

const theme = createTheme('light');

const options = [
  { value: 'all', label: 'Todas' },
  { value: 'a', label: 'Sub-9 manhã' },
  { value: 'none', label: 'Sem turma' },
];

function Controlled({ onChange }: { onChange: (value: string) => void }) {
  const [value, setValue] = useState('all');
  return (
    <FilterChips
      label="Filtrar por turma"
      options={options}
      value={value}
      onChange={(next) => {
        setValue(next);
        onChange(next);
      }}
    />
  );
}

describe('FilterChips', () => {
  it('uma linha com rolagem horizontal, chips radio na ordem dada', async () => {
    await renderWithTheme(<Controlled onChange={jest.fn()} />);
    expect(screen.getByTestId('filter-chips').props.horizontal).toBe(true);
    expect(screen.getByLabelText('Filtrar por turma').props.accessibilityRole).toBe('radiogroup');
    expect(screen.getAllByRole('radio').map((chip) => chip.props.accessibilityLabel)).toEqual([
      'Todas',
      'Sub-9 manhã',
      'Sem turma',
    ]);
    expect(screen.getByRole('radio', { name: 'Todas' })).toBeChecked();
  });

  it('escolhe um só, com check e borda 2px no marcado', async () => {
    const onChange = jest.fn();
    await renderWithTheme(<Controlled onChange={onChange} />);

    await fireEvent.press(screen.getByRole('radio', { name: 'Sub-9 manhã' }));
    expect(onChange).toHaveBeenLastCalledWith('a');
    expect(screen.getByRole('radio', { name: 'Sub-9 manhã' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Todas' })).not.toBeChecked();
    expect(screen.getByTestId('filter-a-check')).toBeOnTheScreen();
    expect(screen.queryByTestId('filter-all-check')).toBeNull();

    const style = StyleSheet.flatten(
      screen.getByRole('radio', { name: 'Sub-9 manhã' }).props.style,
    );
    expect(style).toMatchObject({ borderWidth: theme.line.focus, borderColor: theme.colors.brand });
    expect(style.minHeight).toBeGreaterThanOrEqual(44);
    expect(style.minWidth).toBeGreaterThanOrEqual(44);
  });
});
