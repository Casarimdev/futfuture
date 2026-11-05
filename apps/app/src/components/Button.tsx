import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, type ViewStyle } from 'react-native';
import { focusRing, useTheme, type Theme } from '../theme';
import { Text } from './Text';

interface ButtonProps {
  /** Diz o que acontece: "Cobrar", "Salvar chamada". Nunca "OK". */
  label: string;
  onPress: () => void;
  /** `primary`: um por tela. `secondary`: as outras ações. */
  variant?: 'primary' | 'secondary';
  disabled?: boolean;
  loading?: boolean;
  /**
   * Nome para o leitor de tela quando o texto se repete na tela (ex.: "Tirar da turma Sub-9").
   * Padrão: `label`.
   */
  accessibilityLabel?: string;
  testID?: string;
}

/** O design system não define a cor do botão desabilitado; ele fica com metade da opacidade. */
const DISABLED_OPACITY = 0.5;

interface ButtonState {
  variant: 'primary' | 'secondary';
  pressed: boolean;
  disabled: boolean;
  focused: boolean;
}

/** Estilo do botão em cada estado. Separado do componente para os estados serem testáveis. */
export function buttonStyle(
  theme: Theme,
  { variant, pressed, disabled, focused }: ButtonState,
): ViewStyle {
  const primary = variant === 'primary';
  return {
    ...styles.base,
    minHeight: primary ? theme.size.button : theme.size.touch,
    paddingHorizontal: theme.space[4],
    borderRadius: theme.radius.md,
    ...(primary
      ? {
          backgroundColor: pressed ? theme.colors.brandStrong : theme.colors.brand,
          opacity: pressed ? theme.pressedOpacity : 1,
        }
      : {
          backgroundColor: pressed ? theme.colors.surface : theme.colors.surfaceRaised,
          borderWidth: theme.line.border,
          borderColor: theme.colors.borderStrong,
        }),
    ...(disabled ? { opacity: DISABLED_OPACITY } : null),
    ...focusRing(theme, focused),
  };
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled = false,
  loading = false,
  accessibilityLabel,
  testID,
}: ButtonProps) {
  const theme = useTheme();
  const [focused, setFocused] = useState(false);
  const inactive = disabled || loading;
  const primary = variant === 'primary';
  const textColor = primary ? 'onBrand' : 'ink';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      onPress={onPress}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      testID={testID}
      style={({ pressed }) => buttonStyle(theme, { variant, pressed, disabled, focused })}
    >
      {loading ? (
        <ActivityIndicator color={theme.colors[textColor]} testID="button-loading" />
      ) : (
        <Text variant="label" bold color={textColor}>
          {label}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: 'center', justifyContent: 'center', alignSelf: 'stretch' },
});
