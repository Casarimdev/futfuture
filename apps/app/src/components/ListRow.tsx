import { ChevronRight } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type AccessibilityState } from 'react-native';
import { useTheme, webTransition } from '../theme';
import { Text } from './Text';

interface ListRowProps {
  /** Nome em `body-strong`. */
  title: string;
  /** Detalhe em `caption`. */
  detail?: string;
  /** Ação ou valor à direita (ex.: StatusChip, Money). Linha tocável sem `right` mostra uma seta. */
  right?: ReactNode;
  /** Divisória embaixo. Desligue na última linha. */
  divider?: boolean;
  /** Torna a linha inteira tocável (botão para o leitor de tela). */
  onPress?: () => void;
  /** Rótulo para o leitor de tela. Padrão: título e detalhe. */
  accessibilityLabel?: string;
  /** Ex.: `{ expanded }` numa linha que abre e fecha uma seção. */
  accessibilityState?: AccessibilityState;
}

export function ListRow({
  title,
  detail,
  right,
  divider = true,
  onPress,
  accessibilityLabel,
  accessibilityState,
}: ListRowProps) {
  const theme = useTheme();
  const [hovered, setHovered] = useState(false);
  const trailing =
    right ??
    (onPress ? (
      <ChevronRight
        color={theme.colors.inkMuted}
        size={theme.size.icon}
        strokeWidth={theme.line.icon}
      />
    ) : null);
  const rowStyle = [
    styles.row,
    { minHeight: theme.size.touch, paddingVertical: theme.space[3], gap: theme.space[3] },
    divider && { borderBottomWidth: theme.line.border, borderBottomColor: theme.colors.border },
  ];
  const content = (
    <>
      <View style={styles.text}>
        <Text variant="bodyStrong">{title}</Text>
        {detail ? (
          <Text variant="caption" color="inkMuted">
            {detail}
          </Text>
        ) : null}
      </View>
      {trailing ? (
        <View style={[styles.right, { minHeight: theme.size.touch, minWidth: theme.size.touch }]}>
          {trailing}
        </View>
      ) : null}
    </>
  );

  if (!onPress) {
    return <View style={rowStyle}>{content}</View>;
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? (detail ? `${title}, ${detail}` : title)}
      accessibilityState={accessibilityState}
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      // Pressionada ou com o mouse em cima: o fundo vira `surface`, como o botão secundário.
      style={({ pressed }) => [
        rowStyle,
        webTransition('background-color', theme.motion.rowHover),
        (pressed || hovered) && { backgroundColor: theme.colors.surface },
      ]}
    >
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  text: { flex: 1 },
  right: { alignItems: 'flex-end', justifyContent: 'center' },
});
