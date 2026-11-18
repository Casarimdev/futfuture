import { Check } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { focusRing, useFocusVisible, useTheme } from '../theme';
import { Text } from './Text';

interface CheckboxRowProps {
  /** O que se marca ("Li e aceito os termos de uso e a política de privacidade"). */
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Erro embaixo da linha, em `danger` (ex.: aceite obrigatório não marcado). */
  error?: string | null;
  testID?: string;
}

/**
 * Caixa de marcar com o rótulo ao lado (tarefa 17, aprovada pelo Lucas): caixa de 24 px
 * (`size-icon`) e a linha inteira tocável com pelo menos 44 px. Marcada: fundo `brand` com o
 * check em `on-brand`; desmarcada: `surface-raised` com borda `border-strong` (`brand` com o mouse
 * em cima, na web). Nunca só a cor: o check aparece. Leitor de tela: `checkbox` com o estado
 * marcado e o rótulo.
 */
export function CheckboxRow({ label, checked, onChange, error, testID }: CheckboxRowProps) {
  const theme = useTheme();
  const { focusVisible, onFocus, onBlur } = useFocusVisible();
  // Web: com o mouse em cima, a caixa desmarcada ganha a borda `brand` (o estado de hover).
  const [hovered, setHovered] = useState(false);
  return (
    <View style={{ gap: theme.space[1] }}>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityLabel={label}
        accessibilityState={{ checked }}
        accessibilityHint={error ?? undefined}
        onPress={() => onChange(!checked)}
        onFocus={onFocus}
        onBlur={onBlur}
        onHoverIn={() => setHovered(true)}
        onHoverOut={() => setHovered(false)}
        testID={testID}
        style={[
          styles.row,
          {
            minHeight: theme.size.touch,
            gap: theme.space[3],
            paddingVertical: theme.space[2],
            borderRadius: theme.radius.sm,
          },
          focusRing(theme, focusVisible),
        ]}
      >
        <View
          testID={testID ? `${testID}-box` : undefined}
          style={[
            styles.box,
            {
              width: theme.size.icon,
              height: theme.size.icon,
              borderRadius: theme.radius.sm / 2,
              borderWidth: checked ? 0 : theme.line.focus,
              borderColor: error
                ? theme.colors.danger
                : hovered
                  ? theme.colors.brand
                  : theme.colors.borderStrong,
              backgroundColor: checked ? theme.colors.brand : theme.colors.surfaceRaised,
            },
          ]}
        >
          {checked ? (
            <Check
              color={theme.colors.onBrand}
              size={theme.size.icon - theme.space[1]}
              strokeWidth={theme.line.icon}
            />
          ) : null}
        </View>
        <Text style={styles.label}>{label}</Text>
      </Pressable>
      {error ? (
        <Text variant="caption" color="danger" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  box: { alignItems: 'center', justifyContent: 'center', marginTop: 0 },
  label: { flex: 1, flexShrink: 1 },
});
