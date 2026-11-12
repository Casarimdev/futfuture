import { fireEvent, render, screen } from '@testing-library/react-native';
import { Platform } from 'react-native';
import { TimeField } from '../src/components';
import { ThemeProvider } from '../src/theme';
import { colors } from '../src/theme/tokens';

async function renderField(props: Partial<Parameters<typeof TimeField>[0]> = {}) {
  const onChange = jest.fn();
  await render(
    <ThemeProvider>
      <TimeField label="Começa" value="18:10" onChange={onChange} testID="hora" {...props} />
    </ThemeProvider>,
  );
  return onChange;
}

/** O <input type="time"> da web (elemento do DOM, sem testID de React Native). */
function webInput() {
  const [input] = screen.container.queryAll((node) => node.type === 'input');
  if (!input) throw new Error('sem <input> na tela');
  return input;
}

describe('TimeField na web', () => {
  beforeEach(() => jest.replaceProperty(Platform, 'OS', 'web'));
  afterEach(() => jest.restoreAllMocks());

  it('é o campo nativo de hora, sem step (aceita 18:10), com <label> ligado', async () => {
    await renderField({ name: 'startTime' });
    const input = webInput();
    expect(input.props.type).toBe('time');
    expect(input.props.step).toBeUndefined();
    expect(input.props.value).toBe('18:10');
    expect(input.props.name).toBe('startTime');
    expect(input.props.autoComplete).toBe('off');
    const [label] = screen.container.queryAll((node) => node.type === 'label');
    expect(label?.props.htmlFor).toBe(input.props.id);
  });

  it('digitar ou usar as setas devolve "HH:MM"', async () => {
    const onChange = await renderField();
    const input = webInput();
    await fireEvent(input, 'change', { target: { value: '18:15' } });
    expect(onChange).toHaveBeenCalledWith('18:15');
  });

  it('erro: borda e texto em danger, ligados ao campo', async () => {
    await renderField({ error: 'O fim precisa ser depois do início, ex.: 18:00 às 19:00.' });
    const input = webInput();
    expect(input.props.style.borderColor).toBe(colors.light.danger);
    expect(input.props['aria-invalid']).toBe(true);
    const message = screen.getByText('O fim precisa ser depois do início, ex.: 18:00 às 19:00.');
    expect(message.props.nativeID).toBe(input.props['aria-describedby']);
  });
});

describe('TimeField no celular', () => {
  it('campo de texto com máscara e teclado numérico', async () => {
    const onChange = await renderField({ value: '' });
    const field = screen.getByLabelText('Começa');
    expect(field.props.keyboardType).toBe('number-pad');
    await fireEvent.changeText(field, '1830');
    expect(onChange).toHaveBeenCalledWith('18:30');
  });
});
