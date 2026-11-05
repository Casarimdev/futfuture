import { Check, Clock, TriangleAlert, X, type LucideIcon } from 'lucide-react-native';
import { Animated, StyleSheet } from 'react-native';
import { useTheme, type ColorName } from '../theme';
import { Text } from './Text';
import { useEnterScale } from './useEnterScale';

/** Os valores de `invoices.status` (docs/design-system.md). */
export type InvoiceStatus = 'paid' | 'paid_manual' | 'pending' | 'overdue' | 'cancelled';

interface ChipStyle {
  label: string;
  Icon: LucideIcon;
  color: ColorName;
  background: ColorName;
  border?: ColorName;
}

const chips: Record<InvoiceStatus, ChipStyle> = {
  paid: { label: 'Pago', Icon: Check, color: 'success', background: 'successTint' },
  paid_manual: { label: 'Pago por fora', Icon: Check, color: 'success', background: 'successTint' },
  pending: { label: 'Pendente', Icon: Clock, color: 'warning', background: 'warningTint' },
  overdue: { label: 'Atrasado', Icon: TriangleAlert, color: 'danger', background: 'dangerTint' },
  cancelled: {
    label: 'Cancelada',
    Icon: X,
    color: 'inkMuted',
    background: 'surface',
    border: 'borderStrong',
  },
};

/** Status de cobrança: sempre palavra + ícone, nunca só a cor. */
export function StatusChip({ status }: { status: InvoiceStatus }) {
  const theme = useTheme();
  const scale = useEnterScale(status);
  const { label, Icon, color, background, border } = chips[status];
  return (
    <Animated.View
      accessible
      accessibilityLabel={`Status: ${label}`}
      style={[
        styles.chip,
        {
          backgroundColor: theme.colors[background],
          borderRadius: theme.radius.pill,
          paddingHorizontal: theme.space[3],
          paddingVertical: theme.space[1],
          gap: theme.space[1],
        },
        border && { borderWidth: theme.line.border, borderColor: theme.colors[border] },
        { transform: [{ scale }] },
      ]}
    >
      {/* Ícone na altura da linha do texto do chip, para o chip não esticar. */}
      <Icon
        testID={`status-icon-${status}`}
        color={theme.colors[color]}
        size={theme.typography.label.style.lineHeight}
        strokeWidth={theme.line.icon}
      />
      <Text variant="label" color={color}>
        {label}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  chip: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start' },
});
