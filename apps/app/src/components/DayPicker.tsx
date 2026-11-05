import { WEEKDAYS, type Weekday } from '@futfuture/shared';
import { useState } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import { useTheme } from '../theme';
import { SelectableChip } from './SelectableChip';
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
  return (
    <SelectableChip
      label={day.short}
      accessibilityLabel={day.long}
      role="checkbox"
      checked={checked}
      onPress={onPress}
      style={column}
      testID={`day-${day.value}`}
    />
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row' },
  slot: { flex: 1, flexBasis: 0 },
});
