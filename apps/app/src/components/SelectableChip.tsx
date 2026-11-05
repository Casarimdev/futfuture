import { Check } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { focusRing, useTheme } from '../theme';
import { Text } from './Text';

interface SelectableChipProps {
  /** Texto do chip ("Seg", "Sub-9 manhã"). */
  label: string;
  /** Nome para o leitor de tela, quando o texto é uma sigla ("segunda-feira"). Padrão: `label`. */
  accessibilityLabel?: string;
  /** `checkbox` quando vários podem ser marcados (dias); `radio` quando só um (filtro). */
  role: 'checkbox' | 'radio';
  checked: boolean;
  onPress: () => void;
  /** Largura ou posição definida por quem usa (ex.: coluna da grade). */
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * Chip marcável do design system (usado no DayPicker e no FilterChips).
 * Marcado: fundo `brand-tint`, borda 2px `brand`, texto `brand` em negrito e ícone de check,
 * nunca só a cor. Desmarcado: `surface-raised`, borda 1px `border-strong`, texto `ink`.
 * Pelo menos 44×44.
 */
export function SelectableChip({
  label,
  accessibilityLabel,
  role,
  checked,
  onPress,
  style,
  testID,
}: SelectableChipProps) {
  const theme = useTheme();
  const [focused, setFocused] = useState(false);
  const borderWidth = checked ? theme.line.focus : theme.line.border;
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ checked }}
      onPress={onPress}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      testID={testID}
      style={[
        style,
        styles.chip,
        {
          minHeight: theme.size.touch,
          minWidth: theme.size.touch,
          gap: theme.space[1],
          borderRadius: theme.radius.pill,
          borderWidth,
          // A borda de 2px come 1px de cada lado: o padding compensa e o chip não muda de tamanho.
          paddingHorizontal: theme.space[2] - (borderWidth - theme.line.border),
          backgroundColor: checked ? theme.colors.brandTint : theme.colors.surfaceRaised,
          borderColor: checked ? theme.colors.brand : theme.colors.borderStrong,
        },
        focusRing(theme, focused),
      ]}
    >
      {checked ? (
        <View testID={testID ? `${testID}-check` : undefined}>
          <Check color={theme.colors.brand} size={theme.size.icon} strokeWidth={theme.line.icon} />
        </View>
      ) : null}
      <Text variant="label" color={checked ? 'brand' : 'ink'} bold={checked}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // Em tela muito estreita (ou fonte grande), o check vai para cima do texto em vez de vazar.
  // alignContent centraliza as linhas na vertical (com flexWrap, o padrão as cola no topo).
  chip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    alignContent: 'center',
    justifyContent: 'center',
  },
});
