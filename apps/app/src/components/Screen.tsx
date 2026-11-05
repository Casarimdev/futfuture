import { useState, type ReactNode } from 'react';
import {
  ScrollView,
  StyleSheet,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme';

interface ScreenProps {
  children: ReactNode;
  /** Rola o conteúdo quando passa da altura da tela. Padrão: sim. */
  scroll?: boolean;
  /** Barra presa no topo, na coluna do conteúdo (ex.: TopBar). */
  header?: ReactNode;
  /**
   * Topo de largura total fora da rolagem (ex.: FrameHeader), que cuida da área segura de cima.
   */
  top?: ReactNode;
  /** Ação principal fixa no rodapé (ex.: "Salvar chamada"), fora da rolagem. */
  footer?: ReactNode;
}

/**
 * Fundo `surface`, área segura e margem lateral `space-4`; entre seções, `space-6`.
 * Em tela mais larga que `size-content-max` (web no computador), o conteúdo fica centralizado
 * nessa largura; no celular ocupa a largura toda.
 *
 * O `header` (ex.: TopBar) fica na mesma coluna do conteúdo (mesma largura e mesmo recuo) e
 * preso no topo enquanto o conteúdo rola por baixo; só então ganha a borda inferior.
 */
export function Screen({ children, scroll = true, header, top, footer }: ScreenProps) {
  const theme = useTheme();
  const [scrolled, setScrolled] = useState(false);
  const content = {
    paddingHorizontal: theme.space[4],
    paddingBottom: theme.space[4],
    // Com a barra, o respiro de cima fica dentro dela (para valer também quando ela gruda no topo).
    paddingTop: header ? 0 : theme.space[4],
    gap: theme.space[6],
    width: '100%' as const,
    maxWidth: theme.size.contentMax,
    alignSelf: 'center' as const,
  };
  const headerBar = header ? (
    <View
      testID="screen-header"
      style={{
        backgroundColor: theme.colors.surface,
        paddingVertical: theme.space[2],
        borderBottomWidth: theme.line.border,
        // A borda existe sempre (nada pula); só aparece com o conteúdo rolado por baixo.
        borderBottomColor: scrolled ? theme.colors.border : theme.colors.surface,
      }}
    >
      {header}
    </View>
  ) : null;

  function handleScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    const next = event.nativeEvent.contentOffset.y > 0;
    if (next !== scrolled) setScrolled(next);
  }

  // Com topo ou rodapé próprios, a área segura daquele lado fica com eles (na cor deles).
  const edges = (['top', 'right', 'bottom', 'left'] as const).filter(
    (edge) => !(edge === 'top' && top) && !(edge === 'bottom' && footer),
  );

  return (
    <SafeAreaView edges={edges} style={[styles.fill, { backgroundColor: theme.colors.surface }]}>
      {top}
      {scroll ? (
        <ScrollView
          contentContainerStyle={content}
          testID="screen-content"
          stickyHeaderIndices={header ? [0] : undefined}
          onScroll={header ? handleScroll : undefined}
          scrollEventThrottle={16}
        >
          {headerBar}
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.fill, content]} testID="screen-content">
          {headerBar}
          {children}
        </View>
      )}
      {footer ? (
        <SafeAreaView
          edges={['bottom']}
          testID="screen-footer"
          style={{
            backgroundColor: theme.colors.surfaceRaised,
            borderTopWidth: theme.line.border,
            borderTopColor: theme.colors.border,
          }}
        >
          <View
            style={{
              padding: theme.space[4],
              width: '100%',
              maxWidth: theme.size.contentMax,
              alignSelf: 'center',
            }}
          >
            {footer}
          </View>
        </SafeAreaView>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
