import { act, fireEvent, screen } from '@testing-library/react-native';
import { OPENING_LABEL, Opening } from '../src/frame/Opening';
import {
  markOpeningSeen,
  openingFinished,
  openingSeen,
  openingTimeline,
  openingVariant,
  resetOpeningSeen,
} from '../src/frame/openingPlan';
import { ThemeProvider } from '../src/theme';
import { motion } from '../src/theme/tokens';
import { motionPrefs } from '../test/motionPrefs';
import { renderWithTheme } from '../test/renderWithTheme';

beforeEach(() => {
  resetOpeningSeen();
});

afterEach(() => {
  motionPrefs.reduced = true;
  jest.useRealTimers();
});

describe('regras da abertura', () => {
  it('completa na primeira vez, curta depois, parada com "reduzir movimento"', () => {
    expect(openingVariant(false, false)).toBe('full');
    expect(openingVariant(false, true)).toBe('short');
    expect(openingVariant(true, false)).toBe('static');
    expect(openingVariant(true, true)).toBe('static');
  });

  it('só sai quando o tempo acabou (ou pulou) e o app terminou de carregar', () => {
    expect(openingFinished(true, false, false)).toBe(true);
    expect(openingFinished(false, true, false)).toBe(true);
    expect(openingFinished(true, false, true)).toBe(false);
    expect(openingFinished(false, false, false)).toBe(false);
  });

  it('a completa tem os ícones e termina no tempo do token; a curta não tem ícones', () => {
    const full = openingTimeline('full', motion.opening);
    expect(full.icons).toHaveLength(5);
    expect(full.fill.start + full.fill.duration).toBeCloseTo(motion.opening);

    const short = openingTimeline('short', motion.openingShort);
    expect(short.icons).toHaveLength(0);
    expect(short.pitch).toBeNull();
    expect(short.fill.start + short.fill.duration).toBeCloseTo(motion.openingShort);
  });

  it('lembra que já passou nesta sessão', () => {
    expect(openingSeen()).toBe(false);
    markOpeningSeen();
    expect(openingSeen()).toBe(true);
  });
});

describe('abertura na tela', () => {
  it('com "reduzir movimento": a marca parada só enquanto carrega, lida uma vez', async () => {
    const view = await renderWithTheme(<Opening loading />);

    expect(screen.getAllByLabelText(OPENING_LABEL)).toHaveLength(1);
    expect(screen.getByTestId('opening')).toBeOnTheScreen();

    await view.rerender(
      <ThemeProvider>
        <Opening loading={false} />
      </ThemeProvider>,
    );
    expect(screen.queryByTestId('opening')).toBeNull();
  });

  it('espera o carregamento: o tempo acaba, mas a marca fica até o app carregar', async () => {
    jest.useFakeTimers();
    motionPrefs.reduced = false;
    const view = await renderWithTheme(<Opening loading />);

    await act(async () => {
      jest.advanceTimersByTime(motion.opening + motion.chipIn + 500);
    });
    expect(screen.getByTestId('opening')).toBeOnTheScreen();

    await view.rerender(
      <ThemeProvider>
        <Opening loading={false} />
      </ThemeProvider>,
    );
    await act(async () => {
      jest.advanceTimersByTime(motion.chipIn + 100);
    });
    expect(screen.queryByTestId('opening')).toBeNull();
  });

  it('sem quadros (aba em segundo plano), a abertura sai pelo relógio e não prende a página', async () => {
    jest.useFakeTimers();
    motionPrefs.reduced = false;
    // Nenhum quadro: o Animated nunca anda.
    jest.spyOn(globalThis, 'requestAnimationFrame').mockImplementation(() => 0);
    await renderWithTheme(<Opening loading={false} />);

    expect(screen.getByTestId('opening')).toBeOnTheScreen();
    await act(async () => {
      jest.advanceTimersByTime(motion.opening + motion.reveal + 50);
    });
    expect(screen.queryByTestId('opening')).toBeNull();
    jest.restoreAllMocks();
  });

  it('um toque pula a abertura (com o app já carregado)', async () => {
    jest.useFakeTimers();
    motionPrefs.reduced = false;
    await renderWithTheme(<Opening loading={false} />);

    expect(screen.getByTestId('opening')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('opening-mark'));
    expect(screen.queryByTestId('opening')).toBeNull();
  });

  // Em passos, como os quadros da animação.
  async function advance(total: number) {
    for (let ms = 0; ms < total; ms += 250) {
      await act(async () => {
        jest.advanceTimersByTime(250);
      });
    }
  }

  it('a primeira abertura da sessão é a completa (~3 s)', async () => {
    jest.useFakeTimers();
    motionPrefs.reduced = false;
    await renderWithTheme(<Opening loading={false} />);

    expect(openingSeen()).toBe(true);
    await advance(2000);
    expect(screen.getByTestId('opening')).toBeOnTheScreen();
    await advance(motion.opening + motion.chipIn);
    expect(screen.queryByTestId('opening')).toBeNull();
  });

  it('as seguintes da mesma sessão são a curta (~1,2 s)', async () => {
    jest.useFakeTimers();
    motionPrefs.reduced = false;
    markOpeningSeen();
    await renderWithTheme(<Opening loading={false} />);

    await advance(2000);
    expect(screen.queryByTestId('opening')).toBeNull();
  });
});
