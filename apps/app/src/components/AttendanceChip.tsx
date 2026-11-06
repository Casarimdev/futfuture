import { ATTENDANCE_LABELS, type AttendanceStatus } from '@futfuture/shared';
import { Check, FileText, X, type LucideIcon } from 'lucide-react-native';
import { Animated, StyleSheet } from 'react-native';
import { useTheme, type ColorName } from '../theme';
import { Text } from './Text';
import { useEnterScale } from './useEnterScale';

interface ChipStyle {
  Icon: LucideIcon;
  color: ColorName;
  background: ColorName;
  border?: ColorName;
}

// Verde e vermelho são as cores de status; a falta justificada fica neutra (como "Cancelada"),
// porque o âmbar é o "Pendente" do financeiro.
const chips: Record<AttendanceStatus, ChipStyle> = {
  present: { Icon: Check, color: 'success', background: 'successTint' },
  absent: { Icon: X, color: 'danger', background: 'dangerTint' },
  excused: { Icon: FileText, color: 'inkMuted', background: 'surface', border: 'borderStrong' },
};

/**
 * Selo da chamada: sempre palavra e ícone, nunca só a cor. Decorativo para o leitor de tela:
 * a linha do aluno já diz o status no rótulo dela.
 */
export function AttendanceChip({ status }: { status: AttendanceStatus }) {
  const theme = useTheme();
  const scale = useEnterScale(status);
  const { Icon, color, background, border } = chips[status];
  return (
    <Animated.View
      testID={`attendance-chip-${status}`}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      aria-hidden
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
      <Icon
        testID={`attendance-icon-${status}`}
        color={theme.colors[color]}
        size={theme.typography.label.style.lineHeight}
        strokeWidth={theme.line.icon}
      />
      <Text variant="label" color={color}>
        {ATTENDANCE_LABELS[status]}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  chip: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start' },
});
