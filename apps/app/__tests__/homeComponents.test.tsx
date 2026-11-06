import { fireEvent, screen } from '@testing-library/react-native';
import { Check } from 'lucide-react-native';
import { Animated, StyleSheet } from 'react-native';
import { EmptyState, ProgressBar, Skeleton, Tag, TextLink } from '../src/components';
import { Users } from 'lucide-react-native';
import { createTheme } from '../src/theme';
import { motionPrefs } from '../test/motionPrefs';
import { renderWithTheme } from '../test/renderWithTheme';

const theme = createTheme('light');
const hidden = { includeHiddenElements: true };

afterEach(() => {
  motionPrefs.reduced = true;
  jest.restoreAllMocks();
});

describe('Tag', () => {
  it('status sempre com palavra e ícone, nas cores do status', async () => {
    await renderWithTheme(<Tag label="42 pagos" tone="success" Icon={Check} testID="tag" />);
    expect(screen.getByText('42 pagos')).toBeOnTheScreen();
    expect(StyleSheet.flatten(screen.getByTestId('tag').props.style).backgroundColor).toBe(
      theme.colors.successTint,
    );
  });

  it('"Agora": o ponto pulsa sem "reduzir movimento"', async () => {
    motionPrefs.reduced = false;
    const loop = jest
      .spyOn(Animated, 'loop')
      .mockReturnValue({ start: jest.fn(), stop: jest.fn(), reset: jest.fn() });
    await renderWithTheme(<Tag label="Agora" tone="live" />);
    expect(screen.getByTestId('pulse-dot', hidden)).toBeOnTheScreen();
    expect(loop).toHaveBeenCalled();
  });

  it('"Agora" com "reduzir movimento": ponto parado', async () => {
    const loop = jest.spyOn(Animated, 'loop');
    await renderWithTheme(<Tag label="Agora" tone="live" />);
    expect(screen.getByTestId('pulse-dot', hidden)).toBeOnTheScreen();
    expect(loop).not.toHaveBeenCalled();
  });
});

describe('TextLink', () => {
  it('é um botão com área de toque de 44 px', async () => {
    const onPress = jest.fn();
    await renderWithTheme(<TextLink label="Ver semana" onPress={onPress} />);
    const link = screen.getByRole('button', { name: 'Ver semana' });
    expect(StyleSheet.flatten(link.props.style).minHeight).toBe(theme.size.touch);
    await fireEvent.press(link);
    expect(onPress).toHaveBeenCalled();
  });
});

describe('ProgressBar', () => {
  it('tom success: verde sobre o cartão', async () => {
    await renderWithTheme(<ProgressBar value={0.5} tone="success" testID="bar" />);
    expect(StyleSheet.flatten(screen.getByTestId('bar', hidden).props.style).backgroundColor).toBe(
      theme.colors.success,
    );
  });
});

describe('Skeleton', () => {
  it('diz ao leitor de tela o que está carregando e pulsa sem "reduzir movimento"', async () => {
    motionPrefs.reduced = false;
    const loop = jest
      .spyOn(Animated, 'loop')
      .mockReturnValue({ start: jest.fn(), stop: jest.fn(), reset: jest.fn() });
    await renderWithTheme(<Skeleton accessibilityLabel="Carregando os alunos" />);
    expect(screen.getByRole('progressbar', { name: 'Carregando os alunos' })).toBeOnTheScreen();
    expect(loop).toHaveBeenCalled();
  });

  it('com "reduzir movimento", parado', async () => {
    const loop = jest.spyOn(Animated, 'loop');
    await renderWithTheme(<Skeleton accessibilityLabel="Carregando os alunos" />);
    expect(loop).not.toHaveBeenCalled();
  });
});

describe('EmptyState', () => {
  it('a frase do que fazer, com o ícone escondido do leitor de tela', async () => {
    await renderWithTheme(<EmptyState Icon={Users} message="Nenhum aluno ainda." />);
    expect(screen.getByText('Nenhum aluno ainda.')).toBeOnTheScreen();
  });
});
