import { WEEKDAYS, type Weekday } from '@futfuture/shared';
import { Check } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import { focusRing, useTheme } from '../theme';
import { Text } from './Text';

interface DayPickerProps {
  /** Rótulo acima dos chips. */
  label: string;
  /** Dias marcados, no valor do banco (0 = domingo). */
  value: readonly number[];
  onChange: (next: number[]) => void;
  /** Mensagem de erro abaixo, em `danger`. */
  error?: string;
}

// Grade de duas linhas (Seg a Qui, Sex a Dom) com 4 colunas de largura igual: os chips da
// segunda linha têm a mesma largura dos da primeira, e nada muda de tamanho ao marcar.
const ROWS = [WEEKDAYS.slice(0, 4), WEEKDAYS.slice(4)];
const SLOTS_PER_ROW = 4;

/**
 * Dias da semana como chips marcáveis, na ordem da tela (segunda primeiro).
 * Marcado: fundo `brand-tint`, borda 2px `brand`, texto `brand` em negrito e ícone de check.
 */
export function DayPicker({ label, value, onChange, error }: DayPickerProps) {
  const theme = useTheme();
  const gap = theme.space[2];
  // Largura da grade, medida na tela: cada coluna é (largura - vãos) / 4. Antes da medida
  // (primeiro quadro), as colunas dividem o espaço com flex.
  const [gridWidth, setGridWidth] = useState<number | null>(null);
  const columnWidth =
    gridWidth === null ? null : (gridWidth - gap * (SLOTS_PER_ROW - 1)) / SLOTS_PER_ROW;
  const column = columnWidth === null ? styles.slot : { width: columnWidth };

  function toggle(day: number) {
    onChange(
      value.includes(day) ? value.filter((d) => d !== day) : [...value, day].sort((a, b) => a - b),
    );
  }

  return (
    <View style={{ gap: theme.space[1] }}>
      <Text variant="label">{label}</Text>
      <View
        style={{ gap }}
        onLayout={(event) => setGridWidth(event.nativeEvent.layout.width)}
        testID="day-grid"
      >
        {ROWS.map((row, index) => (
          <View key={index} style={[styles.row, { gap }]}>
            {row.map((day) => (
              <DayChip
                key={day.value}
                day={day}
                checked={value.includes(day.value)}
                onPress={() => toggle(day.value)}
                column={column}
              />
            ))}
            {Array.from({ length: SLOTS_PER_ROW - row.length }, (_, i) => (
              <View key={`vazio-${i}`} style={column} />
            ))}
          </View>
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

function DayChip({
  day,
  checked,
  onPress,
  column,
}: {
  day: Weekday;
  checked: boolean;
  onPress: () => void;
  /** Largura da coluna da grade (medida, ou flex antes da medida). */
  column: ViewStyle;
}) {
  const theme = useTheme();
  const [focused, setFocused] = useState(false);
  const borderWidth = checked ? theme.line.focus : theme.line.border;
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={day.long}
      accessibilityState={{ checked }}
      onPress={onPress}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      testID={`day-${day.value}`}
      style={[
        column,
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
        <View testID={`day-${day.value}-check`}>
          <Check color={theme.colors.brand} size={theme.size.icon} strokeWidth={theme.line.icon} />
        </View>
      ) : null}
      <Text variant="label" color={checked ? 'brand' : 'ink'} bold={checked}>
        {day.short}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row' },
  slot: { flex: 1, flexBasis: 0 },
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
