import { Search } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { useTheme } from '../theme';
import { Text } from './Text';

export const SEARCH_PLACEHOLDER = 'Buscar aluno ou turma';

interface SearchFieldProps {
  /** Mostra o atalho "Ctrl K" (web com teclado). */
  shortcutHint?: boolean;
}

/**
 * Campo de busca do topo escuro (docs/design-direcao-a.md, Busca). Nesta versão é só o campo:
 * os resultados e o atalho Ctrl K chegam na tarefa 20, neste mesmo componente.
 */
export function SearchField({ shortcutHint = false }: SearchFieldProps) {
  const theme = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View
      testID="search-field"
      style={[
        styles.field,
        {
          minHeight: theme.size.touch,
          maxWidth: theme.size.contentMax,
          paddingHorizontal: theme.space[3],
          gap: theme.space[2],
          borderRadius: theme.radius.md,
          borderWidth: theme.line.border,
          borderColor: theme.colors.frameLine,
        },
        // Campo de texto: o anel aparece também no clique (como o :focus-visible do navegador).
        focused && {
          outlineColor: theme.colors.frameAccent,
          outlineWidth: theme.line.focus,
          outlineStyle: 'solid',
          outlineOffset: theme.line.focus,
        },
      ]}
    >
      <Search
        color={theme.colors.onFrameMuted}
        size={theme.size.icon}
        strokeWidth={theme.line.icon}
      />
      <TextInput
        accessibilityLabel={SEARCH_PLACEHOLDER}
        placeholder={SEARCH_PLACEHOLDER}
        placeholderTextColor={theme.colors.onFrameMuted}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        returnKeyType="search"
        style={[
          theme.typography.body.style,
          styles.input,
          // O anel fica no campo inteiro (acima), não só na área do texto.
          { color: theme.colors.onFrame, minHeight: theme.size.touch, outlineWidth: 0 },
        ]}
      />
      {shortcutHint ? (
        <View
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
          style={{
            paddingHorizontal: theme.space[2],
            borderRadius: theme.radius.sm,
            borderWidth: theme.line.border,
            borderColor: theme.colors.frameLine,
          }}
        >
          <Text variant="micro" color="onFrameMuted">
            Ctrl K
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch' },
  input: { flex: 1 },
});
