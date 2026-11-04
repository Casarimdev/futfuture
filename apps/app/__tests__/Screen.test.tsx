import { fireEvent, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { Screen, Text } from '../src/components';
import { createTheme } from '../src/theme';
import { renderWithTheme } from '../test/renderWithTheme';

describe('Screen', () => {
  it.each([true, false])(
    'limita o conteúdo a size-content-max e centraliza (scroll: %s)',
    async (scroll) => {
      await renderWithTheme(
        <Screen scroll={scroll}>
          <Text>Conteúdo</Text>
        </Screen>,
      );

      const content = screen.getByTestId('screen-content');
      const style = StyleSheet.flatten(
        scroll ? content.props.contentContainerStyle : content.props.style,
      );
      // Abaixo do máximo (celular), width 100% ocupa a tela toda, como antes.
      expect(style).toMatchObject({
        width: '100%',
        maxWidth: createTheme().size.contentMax,
        alignSelf: 'center',
      });
      expect(createTheme().size.contentMax).toBe(480);
    },
  );

  it('a barra fica na coluna do conteúdo, presa no topo, e a borda só aparece com rolagem', async () => {
    const theme = createTheme();
    await renderWithTheme(
      <Screen header={<Text>Barra</Text>}>
        <Text>Conteúdo</Text>
      </Screen>,
    );

    const content = screen.getByTestId('screen-content');
    expect(content.props.stickyHeaderIndices).toEqual([0]);
    // A barra é filha da mesma coluna (mesma largura máxima e mesmo recuo).
    expect(StyleSheet.flatten(content.props.contentContainerStyle)).toMatchObject({
      maxWidth: theme.size.contentMax,
      paddingHorizontal: theme.space[4],
    });

    const borderColor = () =>
      StyleSheet.flatten(screen.getByTestId('screen-header').props.style).borderBottomColor;
    expect(borderColor()).toBe(theme.colors.surface);

    await fireEvent.scroll(content, { nativeEvent: { contentOffset: { x: 0, y: 40 } } });
    expect(borderColor()).toBe(theme.colors.border);

    await fireEvent.scroll(content, { nativeEvent: { contentOffset: { x: 0, y: 0 } } });
    expect(borderColor()).toBe(theme.colors.surface);
  });
});
