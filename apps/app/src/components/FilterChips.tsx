import { ScrollView, View } from 'react-native';
import { useTheme } from '../theme';
import { SelectableChip } from './SelectableChip';

export interface FilterChipOption {
  value: string;
  label: string;
}

interface FilterChipsProps {
  /** Nome do grupo para o leitor de tela ("Filtrar por turma"). */
  label: string;
  /** Na ordem da tela ("Todas" primeiro). */
  options: readonly FilterChipOption[];
  value: string;
  onChange: (value: string) => void;
}

/**
 * Filtro de escolha única: uma linha de chips com rolagem horizontal, sem quebrar linha.
 * Cada chip é um radio com o estado marcado; o marcado tem check e negrito, além da cor.
 */
export function FilterChips({ label, options, value, onChange }: FilterChipsProps) {
  const theme = useTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: theme.space[2] }}
        testID="filter-chips"
      >
        {options.map((option) => (
          <SelectableChip
            key={option.value}
            label={option.label}
            role="radio"
            checked={option.value === value}
            onPress={() => onChange(option.value)}
            style={{ paddingHorizontal: theme.space[3] }}
            testID={`filter-${option.value}`}
          />
        ))}
      </ScrollView>
    </View>
  );
}
