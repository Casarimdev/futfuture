import { initials } from '@futfuture/shared';
import { StyleSheet, View } from 'react-native';
import { useTheme } from '../theme';
import { Text } from './Text';

interface AvatarProps {
  /** Nome de onde saem as iniciais ("Arthur Lima" → "AL"). */
  name: string;
  /** `tint`: alunos nas listas. `solid`: a escola no menu. */
  tone?: 'tint' | 'solid';
}

/** Círculo de 44px com as iniciais. Decorativo: o nome ao lado já é lido. */
export function Avatar({ name, tone = 'tint' }: AvatarProps) {
  const theme = useTheme();
  const solid = tone === 'solid';
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      aria-hidden
      style={[
        styles.avatar,
        {
          width: theme.size.touch,
          height: theme.size.touch,
          borderRadius: theme.radius.pill,
          backgroundColor: solid ? theme.colors.brand : theme.colors.brandTint,
        },
      ]}
    >
      <Text variant="label" bold color={solid ? 'onBrand' : 'brand'}>
        {initials(name)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  avatar: { alignItems: 'center', justifyContent: 'center' },
});
