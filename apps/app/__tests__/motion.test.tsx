import { fireEvent, screen } from '@testing-library/react-native';
import { Animated, Platform, StyleSheet } from 'react-native';
import {
  AttendanceChip,
  Button,
  Card,
  FieldLines,
  ListRow,
  NO_NOTIFICATIONS,
  NotificationsButton,
} from '../src/components';
import { buttonStyle, PRESSED_SCALE } from '../src/components/Button';
import { CARD_HOVER_LIFT } from '../src/components/Card';
import { createTheme, installInputModality, ThemeProvider } from '../src/theme';
import { motionPrefs } from '../test/motionPrefs';
import { renderWithTheme } from '../test/renderWithTheme';

const theme = createTheme('light');
const { colors } = theme;
const hidden = { includeHiddenElements: true };
const idle = { pressed: false, disabled: false, focused: false } as const;

afterEach(() => {
  motionPrefs.reduced = true;
  jest.restoreAllMocks();
});

function flat(node: { props: { style?: unknown } }) {
  return StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;
}

describe('Button (direção A)', () => {
  it('principal sobre o frame usa brand-bright com shadow-button-brand', () => {
    const style = buttonStyle(theme, { ...idle, variant: 'primaryOnFrame' });
    expect(style.backgroundColor).toBe(colors.brandBright);
    expect(style.boxShadow).toBe(theme.shadow.buttonBrand);
  });

  it('fantasma sobre o frame tem borda frame-line e fundo transparente', () => {
    const style = buttonStyle(theme, { ...idle, variant: 'ghostOnFrame' });
    expect(style.backgroundColor).toBe('transparent');
    expect(style.borderColor).toBe(colors.frameLine);
  });

  it('no hover, o principal ganha o anel de 4px brand-ring; o secundário só muda o fundo', () => {
    const primary = buttonStyle(theme, { ...idle, variant: 'primary', hovered: true });
    expect(primary.boxShadow).toBe(`0 0 0 4px ${colors.brandRing}`);
    const secondary = buttonStyle(theme, { ...idle, variant: 'secondary', hovered: true });
    expect(secondary.boxShadow).toBeUndefined();
    expect(secondary.backgroundColor).toBe(colors.surface);
  });

  it('com foco sobre o frame, o anel usa frame-accent', () => {
    const style = buttonStyle(theme, { ...idle, variant: 'ghostOnFrame', focused: true });
    expect(style.outlineColor).toBe(colors.frameAccent);
  });

  it('o mouse em cima liga e desliga o anel', async () => {
    await renderWithTheme(<Button label="Cobrar" onPress={jest.fn()} />);
    const button = screen.getByRole('button', { name: 'Cobrar' });
    await fireEvent(button, 'hoverIn');
    expect(flat(button).boxShadow).toBe(`0 0 0 4px ${colors.brandRing}`);
    await fireEvent(button, 'hoverOut');
    expect(flat(button).boxShadow).toBeUndefined();
  });

  it('encolhe para 97% no toque', async () => {
    motionPrefs.reduced = false;
    const timing = jest.spyOn(Animated, 'timing');
    await renderWithTheme(<Button label="Cobrar" onPress={jest.fn()} />);
    await fireEvent(screen.getByRole('button', { name: 'Cobrar' }), 'pressIn');
    expect(timing).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ toValue: PRESSED_SCALE, duration: theme.motion.press }),
    );
  });

  it('com "reduzir movimento", não encolhe', async () => {
    const timing = jest.spyOn(Animated, 'timing');
    await renderWithTheme(<Button label="Cobrar" onPress={jest.fn()} />);
    await fireEvent(screen.getByRole('button', { name: 'Cobrar' }), 'pressIn');
    expect(timing).not.toHaveBeenCalled();
  });
});

describe('anel de foco só pelo teclado (web)', () => {
  let target: EventTarget;
  beforeEach(() => {
    jest.replaceProperty(Platform, 'OS', 'web');
    target = new EventTarget();
    installInputModality(target);
  });

  async function focusButton() {
    await renderWithTheme(<Button label="Cobrar" variant="secondary" onPress={jest.fn()} />);
    const button = screen.getByRole('button', { name: 'Cobrar' });
    await fireEvent(button, 'focus');
    return button;
  }

  it('foco depois de um clique não mostra o anel', async () => {
    target.dispatchEvent(new Event('pointerdown'));
    const button = await focusButton();
    expect(flat(button).outlineWidth).toBeUndefined();
  });

  it('foco depois de uma tecla (Tab) mostra o anel', async () => {
    target.dispatchEvent(new Event('pointerdown'));
    target.dispatchEvent(new Event('keydown'));
    const button = await focusButton();
    expect(flat(button).outlineColor).toBe(colors.focus);
    expect(flat(button).outlineWidth).toBe(2);
  });
});

describe('Card', () => {
  it('em repouso tem shadow-card; no hover sobe 3px com shadow-card-hover', async () => {
    motionPrefs.reduced = false;
    await renderWithTheme(<Card testID="card">{null}</Card>);
    const card = screen.getByTestId('card');
    expect(flat(card).boxShadow).toBe(theme.shadow.card);
    await fireEvent(card, 'pointerEnter');
    expect(flat(card).boxShadow).toBe(theme.shadow.cardHover);
    expect(flat(card).transform).toEqual([{ translateY: -CARD_HOVER_LIFT }]);
    await fireEvent(card, 'pointerLeave');
    expect(flat(card).boxShadow).toBe(theme.shadow.card);
  });

  it('com "reduzir movimento", só a sombra muda', async () => {
    await renderWithTheme(<Card testID="card">{null}</Card>);
    const card = screen.getByTestId('card');
    await fireEvent(card, 'pointerEnter');
    expect(flat(card).boxShadow).toBe(theme.shadow.cardHover);
    expect(flat(card).transform).toEqual([{ translateY: 0 }]);
  });
});

describe('ListRow', () => {
  it('no hover, o fundo vira surface', async () => {
    await renderWithTheme(<ListRow title="Sub-9 manhã" onPress={jest.fn()} />);
    const row = screen.getByRole('button', { name: 'Sub-9 manhã' });
    expect(flat(row).backgroundColor).toBeUndefined();
    await fireEvent(row, 'hoverIn');
    expect(flat(row).backgroundColor).toBe(colors.surface);
  });
});

describe('selo da chamada', () => {
  it('entra crescendo quando o status muda (não ao abrir a tela)', async () => {
    motionPrefs.reduced = false;
    const timing = jest.spyOn(Animated, 'timing');
    const view = await renderWithTheme(<AttendanceChip status="present" />);
    expect(timing).not.toHaveBeenCalled();
    await view.rerender(
      <ThemeProvider>
        <AttendanceChip status="absent" />
      </ThemeProvider>,
    );
    expect(timing).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ toValue: 1, duration: theme.motion.chipIn }),
    );
  });

  it('com "reduzir movimento", troca sem animar', async () => {
    const timing = jest.spyOn(Animated, 'timing');
    const view = await renderWithTheme(<AttendanceChip status="present" />);
    await view.rerender(
      <ThemeProvider>
        <AttendanceChip status="absent" />
      </ThemeProvider>,
    );
    expect(timing).not.toHaveBeenCalled();
    expect(screen.getByTestId('attendance-chip-absent', hidden)).toBeOnTheScreen();
  });
});

describe('FieldLines', () => {
  it('andam só quando pedido e sem "reduzir movimento"', async () => {
    motionPrefs.reduced = false;
    jest
      .spyOn(Animated, 'loop')
      .mockReturnValue({ start: jest.fn(), stop: jest.fn(), reset: jest.fn() });
    const view = await renderWithTheme(<FieldLines animate />);
    expect(screen.getByTestId('field-lines-moving', hidden)).toBeOnTheScreen();
    await view.rerender(
      <ThemeProvider>
        <FieldLines />
      </ThemeProvider>,
    );
    expect(screen.getByTestId('field-lines-still', hidden)).toBeOnTheScreen();
  });

  it('com "reduzir movimento", ficam paradas', async () => {
    const loop = jest.spyOn(Animated, 'loop');
    await renderWithTheme(<FieldLines animate />);
    expect(screen.getByTestId('field-lines-still', hidden)).toBeOnTheScreen();
    expect(loop).not.toHaveBeenCalled();
  });
});

describe('NotificationsButton', () => {
  it('abre o balão de avisos e fecha ao tocar fora', async () => {
    await renderWithTheme(<NotificationsButton />);
    expect(screen.queryByText(NO_NOTIFICATIONS)).not.toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Avisos' }));
    expect(screen.getByText(NO_NOTIFICATIONS)).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('notifications-popover-backdrop', hidden));
    expect(screen.queryByText(NO_NOTIFICATIONS)).not.toBeOnTheScreen();
  });
});
