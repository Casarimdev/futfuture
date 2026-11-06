import { Children, useState, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { useTheme } from '../theme';

/** Parte da largura que cada cartão ocupa: o próximo aparece na borda, chamando para o lado. */
export const CAROUSEL_CARD_SHARE = 0.8;

/**
 * Cartões de resumo no celular: um carrossel horizontal com encaixe (um cartão por vez), na
 * ordem do desenho. Vai de uma borda à outra da tela (sai da margem da página).
 */
export function SummaryCarousel({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const [width, setWidth] = useState(0);
  const gutter = theme.space[4];
  const gap = theme.space[3];
  const cardWidth = Math.round(width * CAROUSEL_CARD_SHARE);
  return (
    <ScrollView
      horizontal
      testID="summary-carousel"
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      showsHorizontalScrollIndicator={false}
      snapToInterval={cardWidth > 0 ? cardWidth + gap : undefined}
      snapToAlignment="start"
      decelerationRate="fast"
      accessibilityLabel="Resumo"
      style={{ marginHorizontal: -gutter }}
      contentContainerStyle={{
        gap,
        paddingHorizontal: gutter,
        // Espaço para a sombra dos cartões não ser cortada pela rolagem.
        paddingVertical: theme.space[2],
        alignItems: 'stretch',
      }}
    >
      {Children.map(children, (card) => (
        <View
          testID="summary-carousel-item"
          style={{ width: cardWidth > 0 ? cardWidth : undefined }}
        >
          {card}
        </View>
      ))}
    </ScrollView>
  );
}
