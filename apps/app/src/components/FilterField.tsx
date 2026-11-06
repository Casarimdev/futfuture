import { ListFilter, X } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { focusRing, useTheme } from '../theme';

export const FILTER_PLACEHOLDER = 'Filtrar por nome';

interface FilterFieldProps {
  value: string;
  onChangeText: (text: string) => void;
  testID?: string;
}

/**
 * "Filtrar por nome": filtra só a lista da tela (a busca do topo é a geral). Ícone de filtro,
 * mesma borda do `TextField`, e um "x" para limpar quando há texto.
 */
export function FilterField({ value, onChangeText, testID = 'filter-field' }: FilterFieldProps) {
  const theme = useTheme();
  const [focused, setFocused] = useState(false);
  const iconProps = {
    color: theme.colors.inkMuted,
    size: theme.size.icon,
    strokeWidth: theme.line.icon,
  };
  return (
    <View
      testID={testID}
      style={[
        styles.field,
        {
          gap: theme.space[2],
          minHeight: theme.size.touch,
          paddingLeft: theme.space[3],
          backgroundColor: theme.colors.surfaceRaised,
          borderWidth: theme.line.border,
          borderColor: theme.colors.borderStrong,
          borderRadius: theme.radius.sm,
        },
        focusRing(theme, focused),
      ]}
    >
      <ListFilter {...iconProps} />
      <TextInput
        accessibilityLabel={FILTER_PLACEHOLDER}
        placeholder={FILTER_PLACEHOLDER}
        placeholderTextColor={theme.colors.inkMuted}
        value={value}
        onChangeText={onChangeText}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        autoCapitalize="none"
        autoCorrect={false}
        style={[
          theme.typography.body.style,
          styles.input,
          // O anel é do campo inteiro; o texto não tem borda nem contorno próprios.
          {
            color: theme.colors.ink,
            minHeight: theme.size.touch,
            borderWidth: 0,
            backgroundColor: 'transparent',
            outlineWidth: 0,
            // "solid" com largura 0: com o "auto" padrão, o Chrome desenha o anel dele mesmo assim.
            outlineStyle: 'solid',
          },
        ]}
      />
      {value !== '' ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Limpar o filtro"
          onPress={() => onChangeText('')}
          style={[styles.clear, { width: theme.size.touch, height: theme.size.touch }]}
        >
          <X {...iconProps} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { flexDirection: 'row', alignItems: 'center' },
  input: { flex: 1 },
  clear: { alignItems: 'center', justifyContent: 'center' },
});
