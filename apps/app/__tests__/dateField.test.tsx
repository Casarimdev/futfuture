import { fireEvent, render, screen } from '@testing-library/react-native';
import { Platform } from 'react-native';
import { DateField } from '../src/components';
import { ThemeProvider } from '../src/theme';

async function renderField(props: Partial<Parameters<typeof DateField>[0]> = {}) {
  const onChange = jest.fn();
  await render(
    <ThemeProvider>
      <DateField
        label="Data do pagamento"
        value="2026-11-13"
        onChange={onChange}
        min="2026-09-14"
        max="2026-11-13"
        testID="data"
        {...props}
      />
    </ThemeProvider>,
  );
  return onChange;
}

describe('DateField na web', () => {
  beforeEach(() => jest.replaceProperty(Platform, 'OS', 'web'));
  afterEach(() => jest.restoreAllMocks());

  it('é o campo nativo de data, com os limites e <label> ligado', async () => {
    await renderField();
    const [input] = screen.container.queryAll((node) => node.type === 'input');
    expect(input?.props.type).toBe('date');
    expect(input?.props.value).toBe('2026-11-13');
    expect(input?.props.min).toBe('2026-09-14');
    expect(input?.props.max).toBe('2026-11-13');
    const [label] = screen.container.queryAll((node) => node.type === 'label');
    expect(label?.props.htmlFor).toBe(input?.props.id);
  });

  it('escolher uma data devolve "YYYY-MM-DD"', async () => {
    const onChange = await renderField();
    const [input] = screen.container.queryAll((node) => node.type === 'input');
    await fireEvent(input!, 'change', { target: { value: '2026-11-02' } });
    expect(onChange).toHaveBeenCalledWith('2026-11-02');
  });
});

describe('DateField no celular', () => {
  it('mostra a data como dd/mm/aaaa e aplica a máscara', async () => {
    const onChange = await renderField();
    const field = screen.getByTestId('data');
    expect(field.props.value).toBe('13/11/2026');
    expect(field.props.keyboardType).toBe('number-pad');
    await fireEvent.changeText(field, '02112026');
    expect(screen.getByTestId('data').props.value).toBe('02/11/2026');
    expect(onChange).toHaveBeenLastCalledWith('2026-11-02');
  });

  it('data incompleta ou que não existe devolve ""', async () => {
    const onChange = await renderField();
    await fireEvent.changeText(screen.getByTestId('data'), '0211');
    expect(onChange).toHaveBeenLastCalledWith('');
    await fireEvent.changeText(screen.getByTestId('data'), '31022026');
    expect(onChange).toHaveBeenLastCalledWith('');
  });
});
