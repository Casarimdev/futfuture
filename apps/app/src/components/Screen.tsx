import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme';

interface ScreenProps {
  children: ReactNode;
  /** Rola o conteúdo quando passa da altura da tela. Padrão: sim. */
  scroll?: boolean;
  /** Barra fixa acima do conteúdo que rola (ex.: TopBar). */
  header?: ReactNode;
}

/**
 * Fundo `surface`, área segura e margem lateral `space-4`; entre seções, `space-6`.
 * Em tela mais larga que `size-content-max` (web no computador), o conteúdo fica centralizado
 * nessa largura; no celular ocupa a largura toda.
 */
export function Screen({ children, scroll = true, header }: ScreenProps) {
  const theme = useTheme();
  const content = {
    padding: theme.space[4],
    gap: theme.space[6],
    width: '100%' as const,
    maxWidth: theme.size.contentMax,
    alignSelf: 'center' as const,
  };
  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: theme.colors.surface }]}>
      {header ? (
        <View
          style={{
            paddingHorizontal: theme.space[4],
            paddingTop: theme.space[2],
            width: '100%',
            maxWidth: theme.size.contentMax,
            alignSelf: 'center',
          }}
        >
          {header}
        </View>
      ) : null}
      {scroll ? (
        <ScrollView contentContainerStyle={content} testID="screen-content">
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.fill, content]} testID="screen-content">
          {children}
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
