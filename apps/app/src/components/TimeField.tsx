import { formatTimeInput } from '@futfuture/shared';
import { useId, useState, type CSSProperties } from 'react';
import { Platform, View } from 'react-native';
import { useTheme } from '../theme';
import { Text } from './Text';
import { TextField } from './TextField';

interface TimeFieldProps {
  /** Rótulo acima do campo ("Começa"). */
  label: string;
  /** "HH:MM" (ou o que está sendo digitado no celular: "18", "18:3"); "" quando vazio. */
  value: string;
  onChange: (value: string) => void;
  /** Mensagem de erro abaixo, em `danger`: o que houve e como resolver. */
  error?: string;
  /** Nome do campo no formulário (web), ex.: "startTime". */
  name?: string;
  /** Dica abaixo, só no celular (ex.: "Ex.: 18:00"); na web o próprio campo mostra o formato. */
  hint?: string;
  testID?: string;
}

/**
 * Campo de hora. Web: o campo nativo do navegador (`input type="time"`), com digitação e setas,
 * sem `step` (aceita qualquer minuto: 18:10 continua valendo), com a cara do `TextField`.
 * Celular: o `TextField` com máscara ("1830" vira "18:30") e teclado numérico.
 */
export function TimeField(props: TimeFieldProps) {
  if (Platform.OS === 'web') return <WebNativeInput type="time" {...props} />;
  const { label, value, onChange, error, hint, testID } = props;
  return (
    <TextField
      label={label}
      value={value}
      onChangeText={(next) => onChange(formatTimeInput(next))}
      error={error}
      hint={hint}
      keyboardType="number-pad"
      testID={testID}
    />
  );
}

interface WebNativeInputProps {
  type: 'time' | 'date';
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  name?: string;
  /** Só `date`: "YYYY-MM-DD". */
  min?: string;
  max?: string;
  testID?: string;
}

/**
 * Campo nativo do navegador (`input type="time"` ou `"date"`) com a cara do `TextField`. Usado
 * pelo `TimeField` e pelo `DateField` na web.
 */
export function WebNativeInput({
  type,
  label,
  value,
  onChange,
  error,
  name,
  min,
  max,
  testID,
}: WebNativeInputProps) {
  const theme = useTheme();
  const [focused, setFocused] = useState(false);
  const id = useId();
  const errorId = `${id}-erro`;
  const body = theme.typography.body.style;
  // CSS do DOM: aqui `lineHeight` sem unidade seria multiplicador, por isso o "px".
  const style: CSSProperties = {
    boxSizing: 'border-box',
    width: '100%',
    fontFamily: body.fontFamily,
    fontSize: body.fontSize,
    lineHeight: `${body.lineHeight}px`,
    letterSpacing: body.letterSpacing,
    color: theme.colors.ink,
    backgroundColor: theme.colors.surfaceRaised,
    borderWidth: theme.line.border,
    borderStyle: 'solid',
    borderColor: error ? theme.colors.danger : theme.colors.borderStrong,
    borderRadius: theme.radius.sm,
    minHeight: theme.size.touch,
    paddingLeft: theme.space[3],
    paddingRight: theme.space[3],
    margin: 0,
    // O relógio, o calendário e o menu do navegador seguem o tema (no escuro, ícone claro).
    colorScheme: theme.scheme,
    // Anel de foco do tema (2px `focus`, afastado 2px), igual ao do TextField.
    outlineStyle: 'solid',
    outlineColor: theme.colors.focus,
    outlineWidth: focused ? theme.line.focus : 0,
    outlineOffset: theme.line.focus,
  };
  return (
    <View style={{ gap: theme.space[1] }}>
      {/* <label> de verdade: clicar no rótulo leva ao campo. */}
      <label htmlFor={id} style={{ display: 'contents' }}>
        <Text variant="label">{label}</Text>
      </label>
      <input
        type={type}
        id={id}
        min={min}
        max={max}
        name={name}
        // Campo de hora ou data, não de login: o gerenciador de senhas não tem o que sugerir.
        autoComplete="off"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        data-testid={testID}
        style={style}
      />
      {error ? (
        <Text variant="caption" color="danger" accessibilityLiveRegion="polite" nativeID={errorId}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}
