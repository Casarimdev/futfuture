import { CheckCircle2, CloudOff, Lock } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../components';
import { focusRing, useFocusVisible, useTheme, webTransition } from '../theme';
import { TRUST_DEMO } from './content';

type Role = 'owner' | 'coach';
type Sync = 'idle' | 'offline' | 'sent';

/**
 * Prova em vez de promessa: uma ficha de aluno em que o visitante troca o papel (o professor não
 * vê os dados do responsável) e tira o sinal do campo (a chamada fica salva e é enviada quando o
 * sinal volta). Estados com palavra e ícone, não só cor.
 */
export function TrustDemo() {
  const theme = useTheme();
  const [role, setRole] = useState<Role>('owner');
  const [online, setOnline] = useState(true);
  const [sync, setSync] = useState<Sync>('idle');

  function setSignal(next: boolean) {
    if (next === online) return;
    setOnline(next);
    // Sem sinal, a chamada fica no celular; com o sinal de volta, vai sozinha.
    setSync(next ? 'sent' : 'offline');
  }

  const coach = role === 'coach';
  return (
    <View
      testID="trust-demo"
      style={{
        borderRadius: theme.radius.xl,
        backgroundColor: theme.colors.surfaceRaised,
        padding: theme.space[6],
        gap: theme.space[5],
        boxShadow: theme.shadow.float,
      }}
    >
      <Segmented
        label={TRUST_DEMO.viewAs}
        options={[
          { key: 'owner', label: TRUST_DEMO.roles.owner },
          { key: 'coach', label: TRUST_DEMO.roles.coach },
        ]}
        value={role}
        onChange={(key) => setRole(key as Role)}
      />
      <View style={{ gap: theme.space[3] }}>
        <Text variant="micro" color="inkMuted">
          {TRUST_DEMO.title}
        </Text>
        <Text variant="displayMd">{TRUST_DEMO.student.name}</Text>
        <Field label={TRUST_DEMO.fields.classGroup} value={TRUST_DEMO.student.classGroup} />
        <Field label={TRUST_DEMO.fields.guardian} value={coach ? null : TRUST_DEMO.guardian} />
        <Field label={TRUST_DEMO.fields.whatsapp} value={coach ? null : TRUST_DEMO.whatsapp} />
      </View>
      <View style={{ height: theme.line.border, backgroundColor: theme.colors.border }} />
      <Segmented
        label={TRUST_DEMO.signal}
        options={[
          { key: 'on', label: TRUST_DEMO.signalStates.on },
          { key: 'off', label: TRUST_DEMO.signalStates.off },
        ]}
        value={online ? 'on' : 'off'}
        onChange={(key) => setSignal(key === 'on')}
      />
      <SyncStatus sync={sync} />
    </View>
  );
}

function Field({ label, value }: { label: string; value: string | null }) {
  const theme = useTheme();
  return (
    <View style={[styles.row, styles.between, { gap: theme.space[3] }]}>
      <Text variant="label" color="inkMuted">
        {label}
      </Text>
      {value === null ? (
        <View
          testID="trust-hidden"
          style={[
            styles.row,
            {
              gap: theme.space[1],
              paddingVertical: theme.space[1] / 2,
              paddingHorizontal: theme.space[2],
              borderRadius: theme.radius.pill,
              backgroundColor: theme.colors.surface,
              borderWidth: theme.line.border,
              borderColor: theme.colors.border,
            },
          ]}
        >
          <Lock
            aria-hidden
            color={theme.colors.inkMuted}
            size={theme.space[3]}
            strokeWidth={theme.line.icon}
          />
          <Text variant="micro" color="inkMuted">
            {TRUST_DEMO.hidden}
          </Text>
        </View>
      ) : (
        <Text variant="bodyStrong">{value}</Text>
      )}
    </View>
  );
}

const syncLooks = {
  idle: { Icon: CheckCircle2, color: 'success', background: 'successTint', text: TRUST_DEMO.idle },
  offline: {
    Icon: CloudOff,
    color: 'warning',
    background: 'warningTint',
    text: TRUST_DEMO.savedOffline,
  },
  sent: { Icon: CheckCircle2, color: 'success', background: 'successTint', text: TRUST_DEMO.sent },
} as const;

function SyncStatus({ sync }: { sync: Sync }) {
  const theme = useTheme();
  const { Icon, color, background, text } = syncLooks[sync];
  return (
    <View
      testID={`trust-sync-${sync}`}
      accessibilityLiveRegion="polite"
      aria-live="polite"
      style={[
        styles.row,
        {
          gap: theme.space[2],
          padding: theme.space[3],
          borderRadius: theme.radius.md,
          backgroundColor: theme.colors[background],
        },
        webTransition('background-color', theme.motion.hover),
      ]}
    >
      <Icon
        aria-hidden
        color={theme.colors[color]}
        size={theme.space[5]}
        strokeWidth={theme.line.icon}
      />
      <Text variant="label" color={color} style={styles.shrink}>
        {text}
      </Text>
    </View>
  );
}

/** Duas opções lado a lado (botões com aria-pressed), com o rótulo antes. */
function Segmented({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { key: string; label: string }[];
  value: string;
  onChange: (key: string) => void;
}) {
  const theme = useTheme();
  return (
    <View style={[styles.row, styles.between, styles.wrap, { gap: theme.space[3] }]}>
      <Text variant="label" color="inkMuted">
        {label}
      </Text>
      <View
        role="group"
        aria-label={label}
        style={[
          styles.row,
          {
            padding: theme.space[1],
            borderRadius: theme.radius.pill,
            backgroundColor: theme.colors.surface,
            gap: theme.space[1],
          },
        ]}
      >
        {options.map((option) => (
          <SegmentButton
            key={option.key}
            label={option.label}
            selected={option.key === value}
            onPress={() => onChange(option.key)}
          />
        ))}
      </View>
    </View>
  );
}

function SegmentButton({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const { focusVisible, onFocus, onBlur } = useFocusVisible();
  const [hovered, setHovered] = useState(false);
  // `aria-pressed` é lido pelo react-native-web; não está nos tipos do RN.
  const pressed = { 'aria-pressed': selected } as object;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      {...pressed}
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      onFocus={onFocus}
      onBlur={onBlur}
      testID={`segment-${label}`}
      style={[
        styles.center,
        {
          minHeight: theme.size.touch,
          paddingHorizontal: theme.space[4],
          borderRadius: theme.radius.pill,
          backgroundColor: selected
            ? theme.colors.frame
            : hovered
              ? theme.colors.surfaceRaised
              : 'transparent',
        },
        focusRing(theme, focusVisible),
        webTransition('background-color', theme.motion.rowHover),
      ]}
    >
      <Text variant="label" bold color={selected ? 'onFrame' : 'ink'}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  between: { justifyContent: 'space-between' },
  wrap: { flexWrap: 'wrap' },
  center: { alignItems: 'center', justifyContent: 'center' },
  shrink: { flexShrink: 1 },
});
