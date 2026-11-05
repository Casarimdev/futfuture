import { fireEvent, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { Screen, Text } from '../src/components';
import { useLayoutMode } from '../src/frame/useLayoutMode';
import { createTheme } from '../src/theme';
import { renderWithTheme } from '../test/renderWithTheme';

const theme = createTheme();
const flat = (testID: string) => StyleSheet.flatten(screen.getByTestId(testID).props.style);

jest.mock('../src/frame/useLayoutMode', () => ({ useLayoutMode: jest.fn(() => 'narrow') }));

function setWidth(width: number) {
  jest.mocked(useLayoutMode).mockReturnValue(width >= theme.size.wideMin ? 'wide' : 'narrow');
}

afterEach(() => jest.mocked(useLayoutMode).mockReturnValue('narrow'));

describe('Screen', () => {
  it('no celular, o conteúdo ocupa a largura toda com margem space-4', async () => {
    setWidth(390);
    await renderWithTheme(
      <Screen>
        <Text>Conteúdo</Text>
      </Screen>,
    );
    expect(flat('screen-page')).toMatchObject({ width: '100%', paddingHorizontal: theme.space[4] });
    expect(flat('screen-page').maxWidth).toBeUndefined();
    expect(flat('screen-column').maxWidth).toBeUndefined();
  });

  it('na web larga, formulário numa coluna de até size-form-max dentro da página', async () => {
    setWidth(1440);
    await renderWithTheme(
      <Screen>
        <Text>Conteúdo</Text>
      </Screen>,
    );
    expect(flat('screen-page')).toMatchObject({
      maxWidth: theme.size.pageMax + 2 * theme.space[10],
      paddingHorizontal: theme.space[10],
      alignSelf: 'center',
    });
    expect(flat('screen-column').maxWidth).toBe(theme.size.formMax);
  });

  it('na web larga, lista e início usam a página inteira', async () => {
    setWidth(1440);
    await renderWithTheme(
      <Screen width="page">
        <Text>Conteúdo</Text>
      </Screen>,
    );
    expect(flat('screen-column').maxWidth).toBeUndefined();
  });

  it('na web larga, o topo rola junto e os cartões sobem space-16 por cima dele', async () => {
    setWidth(1440);
    await renderWithTheme(
      <Screen width="page" overlap top={<Text>Topo</Text>}>
        <Text>Conteúdo</Text>
      </Screen>,
    );
    const content = screen.getByTestId('screen-content');
    expect(content).toContainElement(screen.getByText('Topo'));
    expect(flat('screen-page').marginTop).toBe(-theme.space[16]);
  });

  it('no celular, o topo fica parado fora da rolagem', async () => {
    setWidth(390);
    await renderWithTheme(
      <Screen top={<Text>Topo</Text>}>
        <Text>Conteúdo</Text>
      </Screen>,
    );
    expect(screen.getByTestId('screen-content')).not.toContainElement(screen.getByText('Topo'));
  });

  it('o rodapé fixo tem shadow-sheet', async () => {
    await renderWithTheme(
      <Screen footer={<Text>Salvar</Text>}>
        <Text>Conteúdo</Text>
      </Screen>,
    );
    expect(flat('screen-footer').boxShadow).toBe(theme.shadow.sheet);
  });

  it('a barra fica presa no topo e a borda só aparece com rolagem', async () => {
    await renderWithTheme(
      <Screen header={<Text>Barra</Text>}>
        <Text>Conteúdo</Text>
      </Screen>,
    );

    const content = screen.getByTestId('screen-content');
    expect(content.props.stickyHeaderIndices).toEqual([0]);

    const borderColor = () => flat('screen-header').borderBottomColor;
    expect(borderColor()).toBe(theme.colors.surface);
    await fireEvent.scroll(content, { nativeEvent: { contentOffset: { x: 0, y: 40 } } });
    expect(borderColor()).toBe(theme.colors.border);
    await fireEvent.scroll(content, { nativeEvent: { contentOffset: { x: 0, y: 0 } } });
    expect(borderColor()).toBe(theme.colors.surface);
  });
});
