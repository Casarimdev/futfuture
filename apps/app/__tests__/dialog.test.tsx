import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { useState } from 'react';
import { BackHandler, Platform, StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Button, Dialog, Text } from '../src/components';
import { OverlayHost } from '../src/components/Overlay';
import { LayoutModeOverride, type LayoutMode } from '../src/frame/useLayoutMode';
import { ThemeProvider } from '../src/theme';
import { colors, size } from '../src/theme/tokens';

const hidden = { includeHiddenElements: true };
const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, bottom: 34, left: 0, right: 0 },
};

async function renderDialog(mode: LayoutMode, onClose = jest.fn()) {
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <ThemeProvider>
        <LayoutModeOverride.Provider value={mode}>
          <OverlayHost>
            <Dialog visible onClose={onClose} title="Sumidos dos treinos" testID="janela">
              {Array.from({ length: 30 }, (_, i) => (
                <Text key={i}>Linha {i + 1}</Text>
              ))}
            </Dialog>
          </OverlayHost>
        </LayoutModeOverride.Provider>
      </ThemeProvider>
    </SafeAreaProvider>,
  );
  return onClose;
}

describe('Dialog', () => {
  it('web larga: centralizada, na largura de leitura, sobre o scrim, e fecha tocando fora', async () => {
    const onClose = await renderDialog('wide');
    const dialog = screen.getByTestId('janela');
    expect(dialog).toHaveAccessibleName('Sumidos dos treinos');
    const style = StyleSheet.flatten(dialog.props.style);
    expect(style.width).toBeLessThanOrEqual(size.dialog);
    expect(style.maxHeight).toBeGreaterThan(0);
    const backdrop = screen.getByTestId('janela-backdrop', hidden);
    expect(StyleSheet.flatten(backdrop.props.style).backgroundColor).toBe(colors.light.scrim);
    await fireEvent.press(backdrop);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('título e Fechar no cabeçalho fixo; o corpo é o que rola', async () => {
    const onClose = await renderDialog('wide');
    const header = screen.getByTestId('janela-header');
    expect(within(header).getByRole('header', { name: 'Sumidos dos treinos' })).toBeOnTheScreen();
    expect(within(header).queryByText('Linha 1')).toBeNull();
    expect(screen.getByText('Linha 30')).toBeOnTheScreen();
    await fireEvent.press(within(header).getByRole('button', { name: 'Fechar' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('celular: tela cheia dentro da área segura, sem fundo escurecido', async () => {
    await renderDialog('narrow');
    const style = StyleSheet.flatten(screen.getByTestId('janela').props.style);
    expect(style).toMatchObject({ paddingTop: 47, paddingBottom: 34 });
    expect(screen.queryByTestId('janela-backdrop', hidden)).toBeNull();
  });

  it('o voltar do Android fecha', async () => {
    const listen = jest.spyOn(BackHandler, 'addEventListener');
    const onClose = await renderDialog('narrow');
    const handler = listen.mock.calls.at(-1)?.[1] as (() => boolean) | undefined;
    await act(async () => {
      expect(handler?.()).toBe(true);
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('Dialog: o foco não sai da janela', () => {
  afterEach(() => jest.restoreAllMocks());

  /** O app de fundo (o conteúdo da camada) e um botão para abrir e fechar a janela. */
  function App() {
    const [open, setOpen] = useState(true);
    return (
      <ThemeProvider>
        <LayoutModeOverride.Provider value="wide">
          <OverlayHost>
            <Button label="Abrir" onPress={() => setOpen(true)} />
            <Dialog visible={open} onClose={() => setOpen(false)} title="Janela" testID="janela">
              <Text>Corpo</Text>
            </Dialog>
          </OverlayHost>
        </LayoutModeOverride.Provider>
      </ThemeProvider>
    );
  }

  it('web: com a janela aberta, o resto do app fica inert; ao fechar, deixa de ficar', async () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    await render(<App />);
    const content = screen.getByTestId('overlay-content', hidden);
    expect(content.props.inert).toBe(true);
    // A janela fica fora do conteúdo inert (na camada de cima).
    expect(within(content).queryByTestId('janela', hidden)).toBeNull();

    await fireEvent.press(
      within(screen.getByTestId('janela-header')).getByRole('button', { name: 'Fechar' }),
    );
    expect(screen.queryByTestId('janela')).toBeNull();
    expect(screen.getByTestId('overlay-content').props.inert).toBeUndefined();
  });

  it('celular: o leitor de tela não lê o app atrás da janela', async () => {
    await render(<App />);
    const content = screen.getByTestId('overlay-content', hidden);
    expect(content.props.inert).toBeUndefined();
    expect(content.props.importantForAccessibility).toBe('no-hide-descendants');
    expect(content.props.accessibilityElementsHidden).toBe(true);
    expect(screen.queryByRole('button', { name: 'Abrir' })).toBeNull();

    await fireEvent.press(
      within(screen.getByTestId('janela-header')).getByRole('button', { name: 'Fechar' }),
    );
    expect(screen.getByRole('button', { name: 'Abrir' })).toBeOnTheScreen();
  });
});
