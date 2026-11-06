import { StyleSheet, View } from 'react-native';
import { Text } from '../components';
import { useTheme } from '../theme';

/** "10 FUTFuture" sobre o frame: o selo da camisa 10 em `brand` e o nome em Barlow Condensed. */
/**
 * `heading`: anuncia como título (padrão, no menu e no topo do app). Na landing, o logo do
 * cabeçalho e do rodapé não é título: a página tem um h1 só, o do hero.
 */
export function Logo({ heading = true }: { heading?: boolean } = {}) {
  const theme = useTheme();
  return (
    <View
      accessible
      accessibilityRole={heading ? 'header' : undefined}
      accessibilityLabel="FUTFuture"
      style={[styles.row, { gap: theme.space[2] }]}
    >
      <View
        style={[
          styles.badge,
          {
            minWidth: theme.size.touch - theme.space[2],
            minHeight: theme.size.touch - theme.space[2],
            borderRadius: theme.radius.sm,
            backgroundColor: theme.colors.brandBright,
          },
        ]}
      >
        <Text variant="displayMd" color="onBrand">
          10
        </Text>
      </View>
      <Text variant="displayLg" color="onFrame">
        FUTFuture
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  badge: { alignItems: 'center', justifyContent: 'center' },
});
