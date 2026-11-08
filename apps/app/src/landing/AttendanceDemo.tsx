import { initials, streakLabel } from '@futfuture/shared';
import { Check, Flame } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, View } from 'react-native';
import { AttendanceChip, Button, ProgressBar, PulseDot, Text } from '../components';
import { focusRing, useFocusVisible, useReducedMotion, useTheme, webTransition } from '../theme';
import { DEMO_ATTENDANCE, type DemoStudent } from './content';
import { useLandingMotion } from './motion';

// Medidas da ilustração do celular (não são tamanhos da interface, como as coordenadas do
// FieldLines): largura da tela de demonstração, moldura e cantos, iguais ao desenho.
export const DEVICE = { width: 330, bezel: 10, radius: 40, screenRadius: 32 } as const;
/** Bolinha das iniciais dentro do celular (menor que o Avatar do app, como no desenho). */
const DEMO_AVATAR = 36;
/** Altura mínima da linha do aluno (56 no desenho; acima dos 44 de toque). */
const ROW_MIN_HEIGHT = 56;

export function demoScore(students: DemoStudent[], absent: ReadonlySet<string>) {
  const total = students.length;
  const present = students.filter((s) => !absent.has(s.id)).length;
  return { present, total };
}

/**
 * O número do placar dá um pulo curto quando muda (só depois da primeira vez; parado com
 * "reduzir movimento").
 */
function useScorePop(value: number) {
  const theme = useTheme();
  const reducedMotion = useReducedMotion();
  const [scale] = useState(() => new Animated.Value(1));
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (reducedMotion) return;
    const half = theme.motion.chipIn / 2;
    const native = Platform.OS !== 'web';
    const animation = Animated.sequence([
      Animated.timing(scale, {
        toValue: 1.18,
        duration: half,
        easing: Easing.out(Easing.quad),
        useNativeDriver: native,
      }),
      Animated.timing(scale, {
        toValue: 1,
        duration: half,
        easing: Easing.in(Easing.quad),
        useNativeDriver: native,
      }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [reducedMotion, scale, theme.motion.chipIn, value]);
  return scale;
}

export function studentLabel(name: string, isAbsent: boolean) {
  return isAbsent
    ? `${name}, faltou. Toque para marcar presente`
    : `${name}, presente. Toque para marcar falta`;
}

/**
 * A chamada de verdade, em miniatura, no hero: todos começam presentes (menos o Isaac, como no
 * desenho), um toque marca a falta e o placar muda na hora. Nada é salvo.
 */
interface AttendanceDemoProps {
  /** O visitante marcou falta ou presença (a arquibancada do hero reage). */
  onMark?: () => void;
  /** O visitante salvou a chamada. */
  onSave?: () => void;
}

/** Resumo que aparece ao salvar: quem faltou, com a mensagem pronta, ou todos presentes. */
export function savedSummary(absent: ReadonlySet<string>): string {
  const names = DEMO_ATTENDANCE.students.filter((s) => absent.has(s.id)).map((s) => s.name);
  return names.length === 0 ? DEMO_ATTENDANCE.allPresent : DEMO_ATTENDANCE.absentSummary(names);
}

export function AttendanceDemo({ onMark, onSave }: AttendanceDemoProps = {}) {
  const theme = useTheme();
  const [absent, setAbsent] = useState<ReadonlySet<string>>(
    () => new Set(DEMO_ATTENDANCE.initiallyAbsent),
  );
  const [saved, setSaved] = useState(false);
  const { present, total } = demoScore(DEMO_ATTENDANCE.students, absent);
  const pop = useScorePop(present);
  const moving = useLandingMotion();

  function toggle(id: string) {
    setAbsent((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    onMark?.();
  }

  function save() {
    setSaved(true);
    onSave?.();
  }

  // Refazer volta ao começo (como abrir a chamada de novo).
  function redo() {
    setSaved(false);
    setAbsent(new Set(DEMO_ATTENDANCE.initiallyAbsent));
  }

  return (
    <View
      testID="attendance-demo"
      style={{
        width: DEVICE.width,
        maxWidth: '100%',
        borderRadius: DEVICE.radius,
        padding: DEVICE.bezel,
        backgroundColor: theme.colors.deviceBezel,
        boxShadow: theme.shadow.device,
      }}
    >
      <View
        style={{
          borderRadius: DEVICE.screenRadius,
          overflow: 'hidden',
          backgroundColor: theme.colors.surface,
        }}
      >
        <View
          style={{
            backgroundColor: theme.colors.frame,
            paddingTop: theme.space[5] + theme.space[1] / 2,
            paddingHorizontal: theme.space[4] + theme.space[1] / 2,
            paddingBottom: theme.space[4],
            gap: theme.space[2] + theme.space[1] / 2,
          }}
        >
          <Text variant="micro" color="frameAccent">
            {DEMO_ATTENDANCE.date}
          </Text>
          <View style={styles.scoreRow}>
            <View>
              <Text variant="displayMd" color="onFrame">
                {DEMO_ATTENDANCE.classGroup}
              </Text>
              <View style={[styles.row, { gap: theme.space[2] }]}>
                <Text variant="caption" color="onFrameMuted">
                  {DEMO_ATTENDANCE.time}
                </Text>
                <View style={[styles.row, { gap: theme.space[1] + theme.space[1] / 2 }]}>
                  <PulseDot still={!moving} />
                  <Text variant="micro" color="frameStreak">
                    {DEMO_ATTENDANCE.live}
                  </Text>
                </View>
              </View>
            </View>
            <Animated.View style={{ transform: [{ scale: pop }] }}>
              <Text
                testID="demo-score"
                variant="displayXl"
                color="onFrame"
                accessibilityLiveRegion="polite"
                aria-live="polite"
                accessibilityLabel={`${present} de ${total} presentes`}
              >
                {present}
                <Text variant="displayMd" color="onFrameSubtle">
                  /{total}
                </Text>
              </Text>
            </Animated.View>
          </View>
          <ProgressBar value={present / total} tone="frame" testID="demo-progress" />
          {saved ? (
            <View style={[styles.row, { gap: theme.space[1] }]}>
              <Check
                aria-hidden
                color={theme.colors.frameSuccess}
                size={theme.space[3]}
                strokeWidth={theme.line.icon + 1}
              />
              <Text variant="micro" color="frameSuccess">
                {DEMO_ATTENDANCE.saved}
              </Text>
            </View>
          ) : (
            <Text variant="micro" color="onFrameMuted">
              {DEMO_ATTENDANCE.hint}
            </Text>
          )}
        </View>
        <View style={{ padding: theme.space[2] + theme.space[1] / 2, gap: theme.space[1] }}>
          {DEMO_ATTENDANCE.students.map((student) => (
            <StudentRow
              key={student.id}
              student={student}
              isAbsent={absent.has(student.id)}
              locked={saved}
              onToggle={() => toggle(student.id)}
            />
          ))}
        </View>
        <View
          style={{
            paddingHorizontal: theme.space[3],
            paddingTop: theme.space[2],
            paddingBottom: theme.space[4],
            backgroundColor: theme.colors.surfaceRaised,
            borderTopWidth: theme.line.border,
            borderTopColor: theme.colors.border,
          }}
        >
          {saved ? (
            <Text
              testID="demo-saved-summary"
              variant="caption"
              color="ink"
              accessibilityLiveRegion="polite"
              aria-live="polite"
              style={{ paddingBottom: theme.space[2] }}
            >
              {savedSummary(absent)}
            </Text>
          ) : null}
          {saved ? (
            <Button
              label={DEMO_ATTENDANCE.redo}
              variant="secondary"
              onPress={redo}
              testID="demo-redo"
            />
          ) : (
            <Button label={DEMO_ATTENDANCE.save} onPress={save} testID="demo-save" />
          )}
        </View>
      </View>
    </View>
  );
}

function StudentRow({
  student,
  isAbsent,
  locked,
  onToggle,
}: {
  student: DemoStudent;
  isAbsent: boolean;
  /** Chamada salva: as linhas param até "Refazer chamada". */
  locked: boolean;
  onToggle: () => void;
}) {
  const theme = useTheme();
  const { focusVisible, onFocus, onBlur } = useFocusVisible();
  const [hovered, setHovered] = useState(false);
  // `aria-pressed` é lido pelo react-native-web; não está nos tipos do RN.
  const pressed = { 'aria-pressed': isAbsent } as object;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={studentLabel(student.name, isAbsent)}
      {...pressed}
      testID={`demo-student-${student.id}`}
      onPress={onToggle}
      disabled={locked}
      accessibilityState={{ disabled: locked }}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      onFocus={onFocus}
      onBlur={onBlur}
      style={[
        styles.row,
        {
          minHeight: ROW_MIN_HEIGHT,
          gap: theme.space[3],
          paddingVertical: theme.space[2],
          paddingHorizontal: theme.space[3],
          borderRadius: theme.radius.md,
          backgroundColor: hovered ? theme.colors.surface : theme.colors.surfaceRaised,
        },
        focusRing(theme, focusVisible),
        webTransition('background-color', theme.motion.rowHover),
      ]}
    >
      <View
        style={[
          styles.center,
          {
            width: DEMO_AVATAR,
            height: DEMO_AVATAR,
            borderRadius: theme.radius.pill,
            backgroundColor: isAbsent ? theme.colors.dangerTint : theme.colors.brandTint,
          },
        ]}
      >
        <Text variant="micro" color={isAbsent ? 'danger' : 'brandStrong'}>
          {initials(student.name)}
        </Text>
      </View>
      <View style={styles.name}>
        <Text variant="label" numberOfLines={1}>
          {student.name}
        </Text>
        {!isAbsent && student.streak > 0 ? (
          // Linha pequena (12px) como no desenho: o selo do app (14px) quebra em duas no celular de 330.
          <View style={[styles.row, { gap: theme.space[1] }]}>
            <Flame
              aria-hidden
              color={theme.colors.streak}
              fill={theme.colors.streak}
              size={theme.space[3]}
              strokeWidth={theme.line.icon - 0.5}
            />
            <Text variant="micro" color="streakText" style={styles.shrink}>
              {streakLabel(student.streak)}
            </Text>
          </View>
        ) : null}
      </View>
      <AttendanceChip status={isAbsent ? 'absent' : 'present'} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  scoreRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  row: { flexDirection: 'row', alignItems: 'center' },
  name: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
});
