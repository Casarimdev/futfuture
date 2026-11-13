import { calendarDate, formatDateInput, toDateInput } from '@futfuture/shared';
import { useState } from 'react';
import { Platform } from 'react-native';
import { TextField } from './TextField';
import { WebNativeInput } from './TimeField';

interface DateFieldProps {
  /** Rótulo acima do campo ("Data do pagamento"). */
  label: string;
  /** "YYYY-MM-DD", ou "" enquanto não há data completa e válida. */
  value: string;
  onChange: (value: string) => void;
  /** Limites "YYYY-MM-DD" (na web, o calendário do navegador já respeita). */
  min?: string;
  max?: string;
  /** Mensagem de erro abaixo, em `danger`: o que houve e como resolver. */
  error?: string;
  /** Dica abaixo, só no celular (ex.: "Ex.: 13/11/2026"); na web o campo mostra o formato. */
  hint?: string;
  name?: string;
  testID?: string;
}

/** "13/11/2026" completo e de verdade → "2026-11-13"; senão "". */
function toIso(text: string): string {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
  if (!match) return '';
  return calendarDate(Number(match[3]), Number(match[2]), Number(match[1])) ?? '';
}

/**
 * Campo de data. Web: o campo nativo do navegador (`input type="date"`), com calendário e
 * digitação. Celular: o `TextField` com máscara ("13112026" vira "13/11/2026") e teclado
 * numérico, como a data de nascimento. Sem janela de calendário própria.
 */
export function DateField(props: DateFieldProps) {
  if (Platform.OS === 'web') return <WebNativeInput type="date" {...props} />;
  return <PhoneDateField {...props} />;
}

function PhoneDateField({ label, value, onChange, error, hint, testID }: DateFieldProps) {
  const [text, setText] = useState(value ? toDateInput(value) : '');
  return (
    <TextField
      label={label}
      value={text}
      onChangeText={(next) => {
        const formatted = formatDateInput(next);
        setText(formatted);
        onChange(toIso(formatted));
      }}
      error={error}
      hint={hint}
      keyboardType="number-pad"
      maxLength={10}
      testID={testID}
    />
  );
}
