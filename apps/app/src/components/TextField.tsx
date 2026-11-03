import { useState } from 'react';
import { TextInput, View, type TextInputProps } from 'react-native';
import { focusRing, useTheme } from '../theme';
import { Text } from './Text';

interface TextFieldProps extends Omit<TextInputProps, 'style' | 'placeholderTextColor'> {
  /** Rótulo acima do campo. */
  label: string;
  /** Mensagem de erro abaixo, em `danger`: o que houve e como resolver. */
  error?: string;
}

export function TextField({ label, error, onFocus, onBlur, ...props }: TextFieldProps) {
  const theme = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ gap: theme.space[1] }}>
      <Text variant="label">{label}</Text>
      <TextInput
        accessibilityLabel={label}
        accessibilityHint={error}
        allowFontScaling
        placeholderTextColor={theme.colors.inkMuted}
        {...props}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        style={[
          theme.typography.body.style,
          {
            color: theme.colors.ink,
            backgroundColor: theme.colors.surfaceRaised,
            borderWidth: theme.line.border,
            borderColor: error ? theme.colors.danger : theme.colors.borderStrong,
            borderRadius: theme.radius.sm,
            minHeight: theme.size.touch,
            paddingHorizontal: theme.space[3],
          },
          focusRing(theme, focused),
        ]}
      />
      {error ? (
        <Text variant="caption" color="danger" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </View>
  );
}
