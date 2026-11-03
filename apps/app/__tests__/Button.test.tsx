import { fireEvent, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { Button } from '../src/components';
import { buttonStyle } from '../src/components/Button';
import { createSchoolTheme, createTheme, SCHOOL_PRESSED_OPACITY } from '../src/theme';
import { sampleSchoolColors } from '../src/theme/devSamples';
import { renderWithTheme } from '../test/renderWithTheme';

const light = createTheme('light').colors;

describe('Button', () => {
  it('é um botão acessível com o rótulo e chama onPress', async () => {
    const onPress = jest.fn();
    await renderWithTheme(<Button label="Cobrar" onPress={onPress} />);

    const button = screen.getByRole('button', { name: 'Cobrar' });
    expect(button).toBeOnTheScreen();
    expect(button).toBeEnabled();
    await fireEvent.press(button);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('principal usa brand e secundário usa surface-raised com borda', async () => {
    await renderWithTheme(
      <>
        <Button label="Salvar chamada" onPress={jest.fn()} />
        <Button label="Voltar" variant="secondary" onPress={jest.fn()} />
      </>,
    );

    const primary = StyleSheet.flatten(
      screen.getByRole('button', { name: 'Salvar chamada' }).props.style,
    );
    expect(primary.backgroundColor).toBe(light.brand);

    const secondary = StyleSheet.flatten(
      screen.getByRole('button', { name: 'Voltar' }).props.style,
    );
    expect(secondary.backgroundColor).toBe(light.surfaceRaised);
    expect(secondary.borderColor).toBe(light.borderStrong);
  });

  it('pressionado usa brand-strong; na cor da escola, fica com opacidade 0,85', () => {
    const base = createTheme('light');
    const state = { variant: 'primary', pressed: true, disabled: false, focused: false } as const;

    const futfuture = buttonStyle(base, state);
    expect(futfuture.backgroundColor).toBe(light.brandStrong);
    expect(futfuture.opacity).toBe(1);

    const school = buttonStyle(createSchoolTheme(base, sampleSchoolColors.light), state);
    expect(school.backgroundColor).toBe(sampleSchoolColors.light);
    expect(school.opacity).toBe(SCHOOL_PRESSED_OPACITY);
  });

  it('com foco, mostra o anel de 2px na cor focus', () => {
    const style = buttonStyle(createTheme('light'), {
      variant: 'secondary',
      pressed: false,
      disabled: false,
      focused: true,
    });
    expect(style.outlineColor).toBe(light.focus);
    expect(style.outlineWidth).toBe(2);
  });

  it('desabilitado não chama onPress', async () => {
    const onPress = jest.fn();
    await renderWithTheme(<Button label="Cobrar" onPress={onPress} disabled />);

    const button = screen.getByRole('button', { name: 'Cobrar' });
    expect(button).toBeDisabled();
    await fireEvent.press(button);
    expect(onPress).not.toHaveBeenCalled();
  });

  it('carregando mostra o indicador, avisa que está ocupado e não chama onPress', async () => {
    const onPress = jest.fn();
    await renderWithTheme(<Button label="Cobrar" onPress={onPress} loading />);

    const button = screen.getByRole('button', { name: 'Cobrar' });
    expect(screen.getByTestId('button-loading')).toBeOnTheScreen();
    expect(screen.queryByText('Cobrar')).not.toBeOnTheScreen();
    expect(button).toBeBusy();
    expect(button).toBeDisabled();
    await fireEvent.press(button);
    expect(onPress).not.toHaveBeenCalled();
  });
});
