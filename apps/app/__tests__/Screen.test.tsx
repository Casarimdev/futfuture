import { screen } from '@testing-library/react-native';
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
});
