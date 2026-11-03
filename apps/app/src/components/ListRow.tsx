import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTheme } from '../theme';
import { Text } from './Text';

interface ListRowProps {
  /** Nome em `body-strong`. */
  title: string;
  /** Detalhe em `caption`. */
  detail?: string;
  /** Ação ou valor à direita (ex.: StatusChip, Money). */
  right?: ReactNode;
  /** Divisória embaixo. Desligue na última linha. */
  divider?: boolean;
}

export function ListRow({ title, detail, right, divider = true }: ListRowProps) {
  const theme = useTheme();
  return (
    <View
      style={[
        styles.row,
        { minHeight: theme.size.touch, paddingVertical: theme.space[3], gap: theme.space[3] },
        divider && { borderBottomWidth: theme.line.border, borderBottomColor: theme.colors.border },
      ]}
    >
      <View style={styles.text}>
        <Text variant="bodyStrong">{title}</Text>
        {detail ? (
          <Text variant="caption" color="inkMuted">
            {detail}
          </Text>
        ) : null}
      </View>
      {right ? (
        <View style={[styles.right, { minHeight: theme.size.touch, minWidth: theme.size.touch }]}>
          {right}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  text: { flex: 1 },
  right: { alignItems: 'flex-end', justifyContent: 'center' },
});
