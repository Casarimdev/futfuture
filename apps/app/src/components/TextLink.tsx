import { ChevronRight } from 'lucide-react-native';
import { Pressable, StyleSheet } from 'react-native';
import { focusRing, useFocusVisible, useTheme, type ColorName } from '../theme';
import { Text } from './Text';

interface TextLinkProps {
  label: string;
  onPress: () => void;
  /** Padrão `brand` (links). `danger` só para ação de cobrança atrasada. */
  color?: Extract<ColorName, 'brand' | 'danger'>;
  /** Seta à direita ("Cobrar pelo WhatsApp >"). */
  chevron?: boolean;
  accessibilityLabel?: string;
  testID?: string;
}

/**
 * Link de texto ("Ver semana", "Adicionar um por um"): `label` em negrito, sem fundo, com área de
 * toque de 44 px e anel de foco do teclado. Para a ação principal da tela, use `Button`.
 */
export function TextLink({
  label,
  onPress,
  color = 'brand',
  chevron = false,
  accessibilityLabel,
  testID,
}: TextLinkProps) {
  const theme = useTheme();
  const { focusVisible, onFocus, onBlur } = useFocusVisible();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={onPress}
      onFocus={onFocus}
      onBlur={onBlur}
      testID={testID}
      style={({ pressed }) => [
        styles.row,
        {
          minHeight: theme.size.touch,
          gap: theme.space[1],
          borderRadius: theme.radius.sm,
          opacity: pressed ? 0.7 : 1,
        },
        focusRing(theme, focusVisible),
      ]}
    >
      <Text variant="label" color={color} bold>
        {label}
      </Text>
      {chevron ? (
        <ChevronRight
          color={theme.colors[color]}
          size={theme.typography.label.style.lineHeight}
          strokeWidth={theme.line.icon}
        />
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start' },
});
