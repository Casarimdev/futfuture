import { useState, type ReactNode } from 'react';
import {
  ScrollView,
  StyleSheet,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFrame } from '../frame/FrameContext';
import { useLayoutMode } from '../frame/useLayoutMode';
import { useTheme } from '../theme';

interface ScreenProps {
  children: ReactNode;
  /** Rola o conteúdo quando passa da altura da tela. Padrão: sim. */
  scroll?: boolean;
  /** Barra presa no topo, na coluna do conteúdo (ex.: TopBar). */
  header?: ReactNode;
  /** Topo de largura total (ex.: FrameHeader), que cuida da área segura de cima. */
  top?: ReactNode;
  /** Ação principal fixa no rodapé (ex.: "Salvar chamada"), fora da rolagem. */
  footer?: ReactNode;
  /**
   * Largura do conteúdo na web larga: `form` (até `size-form-max`, alinhado à esquerda) para
   * formulários e telas de um item; `page` (até `size-page-max`) para listas e o início.
   * No celular, o conteúdo ocupa a largura toda.
   */
  width?: 'form' | 'page';
  /** Web larga: os primeiros cartões sobem por cima do topo (use com `FrameHeader overlap`). */
  overlap?: boolean;
}

/**
 * Fundo `surface`, área segura e margem lateral (`space-4` no celular, `space-10` na web larga);
 * entre seções, `space-6`.
 *
 * Celular: o `top` fica parado e o conteúdo rola embaixo dele. Web larga: o `top` rola junto
 * (como no desenho), para os cartões poderem subir por cima dele.
 */
export function Screen({
  children,
  scroll = true,
  header,
  top,
  footer,
  width = 'form',
  overlap = false,
}: ScreenProps) {
  const theme = useTheme();
  const wide = useLayoutMode() === 'wide';
  const { bottomNav } = useFrame();
  const [scrolled, setScrolled] = useState(false);
  const gutter = wide ? theme.space[10] : theme.space[4];

  // Fora: a página (centralizada até page-max). Dentro: a coluna do formulário, à esquerda.
  const page: ViewStyle = {
    width: '100%',
    maxWidth: wide ? theme.size.pageMax + 2 * gutter : undefined,
    alignSelf: 'center',
    paddingHorizontal: gutter,
    paddingBottom: wide ? theme.space[10] : theme.space[4],
    paddingTop: header ? 0 : wide ? theme.space[8] : theme.space[4],
    ...(wide && overlap && top ? { marginTop: -theme.space[16], paddingTop: 0 } : null),
  };
  const column: ViewStyle = {
    gap: theme.space[6],
    width: '100%',
    maxWidth: wide && width === 'form' ? theme.size.formMax : undefined,
  };

  const headerBar = header ? (
    <View
      testID="screen-header"
      style={{
        width: '100%',
        maxWidth: wide ? theme.size.formMax + 2 * gutter : undefined,
        paddingHorizontal: gutter,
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

  // Com topo, rodapé ou barra inferior próprios, a área segura daquele lado fica com eles.
  const edges = (['top', 'right', 'bottom', 'left'] as const).filter(
    (edge) => !(edge === 'top' && top) && !(edge === 'bottom' && (footer || bottomNav)),
  );

  const body = (
    <View style={page} testID="screen-page">
      <View style={column} testID="screen-column">
        {children}
      </View>
    </View>
  );

  return (
    <SafeAreaView edges={edges} style={[styles.fill, { backgroundColor: theme.colors.surface }]}>
      {wide ? null : top}
      {scroll ? (
        <ScrollView
          testID="screen-content"
          stickyHeaderIndices={header ? [wide && top ? 1 : 0] : undefined}
          onScroll={header ? handleScroll : undefined}
          scrollEventThrottle={16}
        >
          {wide ? top : null}
          {headerBar}
          {body}
        </ScrollView>
      ) : (
        <View style={styles.fill} testID="screen-content">
          {wide ? top : null}
          {headerBar}
          {body}
        </View>
      )}
      {footer ? (
        <SafeAreaView
          edges={['bottom']}
          testID="screen-footer"
          style={{
            backgroundColor: theme.colors.surfaceRaised,
            boxShadow: theme.shadow.sheet,
          }}
        >
          <View
            style={{
              paddingVertical: theme.space[4],
              paddingHorizontal: gutter,
              width: '100%',
              maxWidth: wide ? theme.size.formMax + 2 * gutter : undefined,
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
