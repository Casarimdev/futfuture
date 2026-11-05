import { Check } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { focusRing, useTheme } from '../theme';
import { Text } from './Text';

export interface ChoiceOption {
  value: string;
  /** Nome da opção ("Sub-9 manhã"). */
  title: string;
  /** Linha de baixo, em `caption` ("Ter e Qui, 8h às 9h"). */
  detail?: string;
}

interface ChoiceListProps {
  /** Rótulo acima da lista ("Turma"). */
  label: string;
  /** Na ordem da tela; quem usa ordena. */
  options: readonly ChoiceOption[];
  /** Valor marcado, ou `null` se nenhum. */
  value: string | null;
  onChange: (value: string) => void;
  /** Mensagem de erro abaixo, em `danger`. */
  error?: string;
}

/**
 * Escolha de uma opção numa lista, na própria tela. Cada opção é uma linha inteira tocável
 * (pelo menos 44 px), lida como radio com o estado marcado. Marcada: check, título em negrito,
 * borda 2px `brand` e fundo `brand-tint`, nunca só a cor.
 */
export function ChoiceList({ label, options, value, onChange, error }: ChoiceListProps) {
  const theme = useTheme();
  return (
    <View style={{ gap: theme.space[1] }}>
      <Text variant="label">{label}</Text>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={label}
        style={{ gap: theme.space[2] }}
      >
        {options.map((option) => (
          <ChoiceRow
            key={option.value}
            option={option}
            checked={option.value === value}
            onPress={() => onChange(option.value)}
          />
        ))}
      </View>
      {error ? (
        <Text variant="caption" color="danger" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

function ChoiceRow({
  option,
  checked,
  onPress,
}: {
  option: ChoiceOption;
  checked: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const [focused, setFocused] = useState(false);
  const borderWidth = checked ? theme.line.focus : theme.line.border;
  // A borda de 2px come 1px de cada lado: o padding compensa e a linha não muda de tamanho.
  const padding = theme.space[3] - (borderWidth - theme.line.border);
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={option.detail ? `${option.title}, ${option.detail}` : option.title}
      accessibilityState={{ checked }}
      onPress={onPress}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      testID={`choice-${option.value}`}
      style={[
        styles.row,
        {
          minHeight: theme.size.touch,
          gap: theme.space[3],
          padding,
          borderRadius: theme.radius.md,
          borderWidth,
          backgroundColor: checked ? theme.colors.brandTint : theme.colors.surfaceRaised,
          borderColor: checked ? theme.colors.brand : theme.colors.borderStrong,
        },
        focusRing(theme, focused),
      ]}
    >
      {/* O lugar do check fica reservado: o texto não pula ao marcar. */}
      <View style={{ width: theme.size.icon }}>
        {checked ? (
          <View testID={`choice-${option.value}-check`}>
            <Check
              color={theme.colors.brand}
              size={theme.size.icon}
              strokeWidth={theme.line.icon}
            />
          </View>
        ) : null}
      </View>
      <View style={styles.text}>
        <Text variant={checked ? 'bodyStrong' : 'body'} color={checked ? 'brand' : 'ink'}>
          {option.title}
        </Text>
        {option.detail ? (
          <Text variant="caption" color="inkMuted">
            {option.detail}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  text: { flex: 1 },
});
