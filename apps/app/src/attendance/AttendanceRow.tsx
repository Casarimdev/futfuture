import {
  ATTENDANCE_SPOKEN,
  initials,
  streakLabel,
  toggleAttendance,
  type AttendanceStatus,
} from '@futfuture/shared';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, View, type AccessibilityActionEvent } from 'react-native';
import { AttendanceChip, StreakBadge, Text } from '../components';
import { focusRing, useTheme } from '../theme';

interface AttendanceRowProps {
  name: string;
  status: AttendanceStatus;
  onChange: (status: AttendanceStatus) => void;
  /**
   * Sequência de presença de antes desta chamada, embaixo do nome (só com 1 ou mais). Não muda
   * enquanto se marca.
   */
  streak?: number;
}

const ACTIONS = [
  { name: 'present', label: 'Presente' },
  { name: 'absent', label: 'Faltou' },
  { name: 'excused', label: 'Falta justificada' },
] as const;

const HINTS: Record<AttendanceStatus, string> = {
  present: 'Toque para marcar falta. Segure para falta justificada.',
  absent: 'Toque para marcar presente. Segure para falta justificada.',
  excused: 'Toque para marcar presente.',
};

// Na web não há ações do leitor de tela nem "segurar" pelo teclado: Enter alterna e J marca
// falta justificada (dito no hint).
const WEB_KEY_HINT = ' No teclado, Enter alterna e J marca falta justificada.';

/**
 * Linha do aluno na chamada: um toque alterna presente/faltou, segurar marca falta justificada.
 * Para o leitor de tela: "Arthur Lima, 12 treinos seguidos, presente" e as ações nomeadas presente, faltou e falta
 * justificada. A linha inteira é a área de toque (pelo menos 44 px de altura).
 */
export function AttendanceRow({ name, status, onChange, streak = 0 }: AttendanceRowProps) {
  const theme = useTheme();
  const streakText = streak >= 1 ? `, ${streakLabel(streak)}` : '';
  const [focused, setFocused] = useState(false);
  const web = Platform.OS === 'web';

  function handleAction(event: AccessibilityActionEvent) {
    const action = ACTIONS.find((item) => item.name === event.nativeEvent.actionName);
    if (action) onChange(action.name);
  }

  const webKeys = web
    ? {
        onKeyDown: (event: { nativeEvent: { key?: string } }) => {
          if (event.nativeEvent.key?.toLowerCase() === 'j') onChange('excused');
        },
      }
    : null;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}${streakText}, ${ATTENDANCE_SPOKEN[status]}`}
      accessibilityHint={HINTS[status] + (web ? WEB_KEY_HINT : '')}
      accessibilityActions={ACTIONS}
      onAccessibilityAction={handleAction}
      onPress={() => onChange(toggleAttendance(status))}
      onLongPress={() => onChange('excused')}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      testID={`attendance-row-${name}`}
      {...webKeys}
      style={({ pressed }) => [
        styles.row,
        {
          minHeight: theme.size.touch,
          gap: theme.space[3],
          padding: theme.space[3],
          borderRadius: theme.radius.lg,
          backgroundColor: pressed ? theme.colors.surface : theme.colors.surfaceRaised,
        },
        focusRing(theme, focused),
      ]}
    >
      <View
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
        style={[
          styles.avatar,
          {
            width: theme.size.touch,
            height: theme.size.touch,
            borderRadius: theme.radius.pill,
            backgroundColor: theme.colors.brandTint,
          },
        ]}
      >
        <Text variant="label" bold color="brand">
          {initials(name)}
        </Text>
      </View>
      <View style={styles.text}>
        <Text variant="bodyStrong">{name}</Text>
        {/* O rótulo da linha já diz a sequência. */}
        <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          <StreakBadge count={streak} />
        </View>
      </View>
      <AttendanceChip status={status} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  avatar: { alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1 },
});
