import { ChevronRight } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useLayoutMode } from '../frame/useLayoutMode';
import { useFocusVisible, useTheme, webTransition, focusRing } from '../theme';
import { ListRow } from './ListRow';
import { Text } from './Text';

export interface DataColumn {
  key: string;
  /** Cabeçalho da coluna (web larga). */
  label: string;
  /** Peso da largura. Padrão: 1. */
  flex?: number;
}

/** Célula sem nada para mostrar (texto vazio, `null`, `undefined` ou `false`). */
function isEmptyCell(value: ReactNode): boolean {
  return value === null || value === undefined || value === false || value === '';
}

/**
 * Só as colunas em que alguma linha tem valor: coluna toda vazia some do cabeçalho e das linhas
 * (ex.: "Situação" sem nenhum inativo). A primeira coluna (o nome) fica sempre.
 */
export function visibleColumns(
  columns: readonly DataColumn[],
  rows: readonly Readonly<Record<string, ReactNode>>[],
): DataColumn[] {
  return columns.filter(
    (column, index) => index === 0 || rows.some((cells) => !isEmptyCell(cells[column.key])),
  );
}

interface DataRowProps {
  columns: readonly DataColumn[];
  /** O valor de cada coluna pela `key`. Texto vira `Text`; o resto aparece como está. */
  cells: Readonly<Record<string, ReactNode>>;
  /** Celular: título da linha empilhada (o nome). */
  title: string;
  /** Celular: detalhe embaixo do título. */
  detail?: string;
  onPress: () => void;
  divider?: boolean;
  /** Padrão: título e detalhe, nos dois layouts. */
  accessibilityLabel?: string;
}

/**
 * Uma linha de lista com dois layouts: na web larga, colunas (com `DataHeader` em cima) e hover;
 * no celular, a `ListRow` empilhada de sempre. O leitor de tela ouve o mesmo nos dois.
 */
export function DataRow({
  columns,
  cells,
  title,
  detail,
  onPress,
  divider = true,
  accessibilityLabel,
}: DataRowProps) {
  const theme = useTheme();
  const wide = useLayoutMode() === 'wide';
  const [hovered, setHovered] = useState(false);
  const { focusVisible, onFocus, onBlur } = useFocusVisible();
  const label = accessibilityLabel ?? (detail ? `${title}, ${detail}` : title);

  if (!wide) {
    return (
      <ListRow
        title={title}
        detail={detail}
        divider={divider}
        onPress={onPress}
        accessibilityLabel={label}
      />
    );
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      onFocus={onFocus}
      onBlur={onBlur}
      testID="data-row"
      style={({ pressed }) => [
        styles.row,
        {
          minHeight: theme.size.touch,
          paddingVertical: theme.space[3],
          paddingHorizontal: theme.space[2],
          gap: theme.space[3],
          borderRadius: theme.radius.sm,
        },
        divider && { borderBottomWidth: theme.line.border, borderBottomColor: theme.colors.border },
        webTransition('background-color', theme.motion.rowHover),
        (pressed || hovered) && { backgroundColor: theme.colors.surface },
        focusRing(theme, focusVisible),
      ]}
    >
      {columns.map((column, index) => {
        const value = cells[column.key];
        return (
          <View key={column.key} style={{ flex: column.flex ?? 1 }}>
            {typeof value === 'string' || typeof value === 'number' ? (
              <Text
                variant={index === 0 ? 'bodyStrong' : 'body'}
                color={index === 0 ? 'ink' : 'inkMuted'}
              >
                {value}
              </Text>
            ) : (
              value
            )}
          </View>
        );
      })}
      <ChevronRight
        color={theme.colors.inkMuted}
        size={theme.size.icon}
        strokeWidth={theme.line.icon}
      />
    </Pressable>
  );
}

/** Cabeçalho das colunas. Só na web larga; no celular não aparece. */
export function DataHeader({ columns }: { columns: readonly DataColumn[] }) {
  const theme = useTheme();
  const wide = useLayoutMode() === 'wide';
  if (!wide) return null;
  return (
    <View
      testID="data-header"
      // As linhas já dizem tudo no rótulo delas; o cabeçalho é visual.
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      aria-hidden
      style={[
        styles.row,
        {
          paddingHorizontal: theme.space[2],
          paddingBottom: theme.space[2],
          gap: theme.space[3],
          borderBottomWidth: theme.line.border,
          borderBottomColor: theme.colors.border,
        },
      ]}
    >
      {columns.map((column) => (
        <Text
          key={column.key}
          variant="micro"
          color="inkMuted"
          style={[styles.upper, { flex: column.flex ?? 1 }]}
        >
          {column.label}
        </Text>
      ))}
      {/* Lugar da seta das linhas. */}
      <View style={{ width: theme.size.icon }} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  upper: { textTransform: 'uppercase' },
});
