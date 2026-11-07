import { AlertTriangle, Check, FileSpreadsheet } from 'lucide-react-native';
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import {
  Animated,
  Easing,
  Platform,
  StyleSheet,
  View,
  useWindowDimensions,
  type ViewStyle,
} from 'react-native';
import { AttendanceChip, ProgressBar, Text } from '../components';
import { useReducedMotion, useTheme, webTransition } from '../theme';
import { DEVICE } from './AttendanceDemo';
import { DEMO_ATTENDANCE, FEATURES, HOW_IT_WORKS } from './content';
import { headerHeight } from './LandingHeader';
import {
  Eyebrow,
  Heading,
  SectionTitle,
  Wrap,
  sectionGap,
  sectionSpace,
  useLandingLayout,
} from './layout';
import { Reveal, RevealGroup } from './motion';
import { Scoreboard } from './Scoreboard';

/** Quanto cada passo ocupa na rolagem do computador (fração da altura da janela). */
const STEP_SCREEN = 0.5;

/**
 * "Como funciona" contado com a rolagem: no computador, o celular fica fixo ao lado enquanto os
 * 3 passos passam, e a tela dele muda a cada passo. No celular (e fora da web), cada
 * passo mostra a sua tela logo abaixo, sem fixar.
 */
export function HowItWorks() {
  const theme = useTheme();
  const { wide, narrow } = useLandingLayout();
  const { height } = useWindowDimensions();
  const [active, setActive] = useState(0);
  const steps = useRef<(ComponentRef<typeof View> | null)[]>([]);
  const canTrack = Platform.OS === 'web' && typeof document !== 'undefined';
  const scrolly = wide && canTrack;

  useEffect(() => {
    if (!scrolly) return;
    // O passo da vez é o último cujo topo já passou do meio da tela. Lido a cada rolagem (uma vez
    // por quadro), pelas posições: não perde a troca quando a rolagem pula rápido.
    let frame = 0;
    const update = () => {
      frame = 0;
      const middle = window.innerHeight / 2;
      let current = 0;
      steps.current.forEach((step, index) => {
        const element = step as unknown as HTMLElement | null;
        if (element && element.getBoundingClientRect().top <= middle) current = index;
      });
      setActive(current);
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };
    // A rolagem é a do ScrollView (uma div): `scroll` não sobe, então escuta na captura.
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    update();
    return () => {
      document.removeEventListener('scroll', onScroll, { capture: true });
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [scrolly]);

  // `position: sticky` é do react-native-web (não está nos tipos do RN).
  const sticky = {
    position: 'sticky',
    top: headerHeight(theme.size.touch, theme.space[1]) + theme.space[8],
  } as unknown as ViewStyle;

  return (
    <Wrap style={{ paddingVertical: sectionSpace(theme, narrow), gap: sectionGap(theme) }}>
      <RevealGroup style={{ gap: theme.space[4], maxWidth: theme.size.formMax }}>
        <Eyebrow>{HOW_IT_WORKS.eyebrow}</Eyebrow>
        <SectionTitle>{HOW_IT_WORKS.title}</SectionTitle>
      </RevealGroup>

      {scrolly ? (
        <View style={[styles.row, { gap: theme.space[16] }]}>
          <View style={styles.fill}>
            {HOW_IT_WORKS.steps.map((step, index) => (
              <View
                key={step.number}
                ref={(node) => {
                  steps.current[index] = node;
                }}
                style={[styles.stepSlot, { minHeight: Math.max(height * STEP_SCREEN, 380) }]}
              >
                <Step index={index} dimmed={index !== active} />
              </View>
            ))}
          </View>
          <View style={[styles.phoneColumn, sticky]} testID="how-phone">
            <DemoPhone>
              <StepScreen index={active} />
            </DemoPhone>
          </View>
        </View>
      ) : (
        <View style={{ gap: theme.space[16] }}>
          {HOW_IT_WORKS.steps.map((step, index) => (
            <Reveal key={step.number} style={{ gap: theme.space[8] }}>
              <Step index={index} dimmed={false} />
              <View style={styles.center}>
                <DemoPhone>
                  <StepScreen index={index} />
                </DemoPhone>
              </View>
            </Reveal>
          ))}
        </View>
      )}

      <Scoreboard />
    </Wrap>
  );
}

function Step({ index, dimmed }: { index: number; dimmed: boolean }) {
  const theme = useTheme();
  const step = HOW_IT_WORKS.steps[index];
  if (!step) return null;
  return (
    <View
      style={[
        { gap: theme.space[4], maxWidth: theme.size.contentMax, opacity: dimmed ? 0.35 : 1 },
        webTransition('opacity', theme.motion.reveal / 2),
      ]}
    >
      <Text variant="displayStep" color="brand" aria-hidden>
        {step.number}
      </Text>
      <Heading
        level={3}
        variant="landingTitleLg"
        accessibilityLabel={`Passo ${index + 1}: ${step.title}`}
      >
        {step.title}
      </Heading>
      <Text variant="landingLead" color="inkMuted">
        {step.text}
      </Text>
    </View>
  );
}

/** Celular de demonstração (a mesma moldura do hero) com a tela de um passo. */
function DemoPhone({ children }: { children: ReactNode }) {
  const theme = useTheme();
  return (
    <View
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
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
          minHeight: DEVICE.width * 1.45,
        }}
      >
        {children}
      </View>
    </View>
  );
}

/** Troca a tela com um esmaecer curto (sem "reduzir movimento"). */
function StepScreen({ index }: { index: number }) {
  const theme = useTheme();
  const reducedMotion = useReducedMotion();
  const [enter] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (reducedMotion) return;
    enter.setValue(0);
    const animation = Animated.timing(enter, {
      toValue: 1,
      duration: theme.motion.chipIn + theme.motion.hover,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== 'web',
    });
    animation.start();
    return () => animation.stop();
  }, [enter, index, reducedMotion, theme.motion.chipIn, theme.motion.hover]);

  const screens = [
    <SchoolScreen key="school" />,
    <ImportScreen key="import" />,
    <CallScreen key="call" />,
  ];
  return (
    <Animated.View
      testID={`how-screen-${index}`}
      style={{
        opacity: enter,
        transform: [
          {
            translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [theme.space[3], 0] }),
          },
        ],
      }}
    >
      {screens[index]}
    </Animated.View>
  );
}

function ScreenTop({
  label,
  title,
  children,
}: {
  label: string;
  title: string;
  children?: ReactNode;
}) {
  const theme = useTheme();
  return (
    <View
      style={{
        backgroundColor: theme.colors.frame,
        paddingTop: theme.space[5] + theme.space[1] / 2,
        paddingHorizontal: theme.space[4] + theme.space[1] / 2,
        paddingBottom: theme.space[4],
        gap: theme.space[2],
      }}
    >
      <Text variant="micro" color="frameAccent">
        {label}
      </Text>
      <Text variant="displayMd" color="onFrame">
        {title}
      </Text>
      {children}
    </View>
  );
}

function ScreenAction({ label }: { label: string }) {
  const theme = useTheme();
  return (
    <View
      style={[
        styles.center,
        {
          minHeight: theme.size.touch,
          borderRadius: theme.radius.md,
          backgroundColor: theme.colors.brand,
        },
      ]}
    >
      <Text variant="label" bold color="onBrand">
        {label}
      </Text>
    </View>
  );
}

function SchoolScreen() {
  const theme = useTheme();
  const { school } = HOW_IT_WORKS.screens;
  return (
    <View>
      <ScreenTop label="PASSO 1" title={school.title} />
      <View style={{ padding: theme.space[4], gap: theme.space[4] }}>
        {school.fields.map((field) => (
          <View key={field.label} style={{ gap: theme.space[1] }}>
            <Text variant="micro" color="inkMuted">
              {field.label}
            </Text>
            <View
              style={{
                minHeight: theme.size.touch,
                justifyContent: 'center',
                paddingHorizontal: theme.space[3],
                borderRadius: theme.radius.sm,
                borderWidth: theme.line.border,
                borderColor: theme.colors.borderStrong,
                backgroundColor: theme.colors.surfaceRaised,
              }}
            >
              <Text variant="body">{field.value}</Text>
            </View>
          </View>
        ))}
        <View style={{ gap: theme.space[2] }}>
          <Text variant="micro" color="inkMuted">
            {school.classesLabel}
          </Text>
          {school.classes.map((item) => (
            <View
              key={item}
              style={[
                styles.row,
                {
                  gap: theme.space[2],
                  padding: theme.space[3],
                  borderRadius: theme.radius.md,
                  backgroundColor: theme.colors.surfaceRaised,
                },
              ]}
            >
              <Check
                aria-hidden
                color={theme.colors.success}
                size={theme.space[4]}
                strokeWidth={theme.line.icon}
              />
              <Text variant="label">{item}</Text>
            </View>
          ))}
        </View>
        <ScreenAction label={school.action} />
      </View>
    </View>
  );
}

function ImportScreen() {
  const theme = useTheme();
  const { import: data } = HOW_IT_WORKS.screens;
  return (
    <View>
      <ScreenTop label="PASSO 2" title={data.title}>
        <View style={[styles.row, { gap: theme.space[2] }]}>
          <FileSpreadsheet
            aria-hidden
            color={theme.colors.frameSuccess}
            size={theme.space[4]}
            strokeWidth={theme.line.icon}
          />
          <Text variant="caption" color="onFrameMuted">
            {data.file}
          </Text>
        </View>
      </ScreenTop>
      <View style={{ padding: theme.space[4], gap: theme.space[2] }}>
        {FEATURES.import.rows.map((row) => {
          const Icon = row.ok ? Check : AlertTriangle;
          const color = row.ok ? 'success' : 'warning';
          return (
            <View
              key={row.name}
              style={[
                styles.row,
                styles.between,
                {
                  padding: theme.space[3],
                  borderRadius: theme.radius.md,
                  backgroundColor: theme.colors.surfaceRaised,
                },
              ]}
            >
              <Text variant="label" numberOfLines={1} style={styles.shrink}>
                {row.name}
              </Text>
              <View style={[styles.row, { gap: theme.space[1] }]}>
                <Icon
                  aria-hidden
                  color={theme.colors[color]}
                  size={theme.space[3] + theme.space[1] / 2}
                  strokeWidth={theme.line.icon}
                />
                <Text variant="micro" color={color}>
                  {row.ok ? FEATURES.import.ready : FEATURES.import.check}
                </Text>
              </View>
            </View>
          );
        })}
        <Text variant="caption" color="inkMuted" style={{ paddingVertical: theme.space[2] }}>
          {data.summary}
        </Text>
        <ScreenAction label={data.action} />
      </View>
    </View>
  );
}

function CallScreen() {
  const theme = useTheme();
  const students = DEMO_ATTENDANCE.students.slice(0, 5);
  const present = students.filter((s) => !DEMO_ATTENDANCE.initiallyAbsent.includes(s.id)).length;
  return (
    <View>
      <ScreenTop label="PASSO 3" title={HOW_IT_WORKS.screens.attendance.summary}>
        <View style={[styles.row, styles.between]}>
          <Text variant="caption" color="onFrameMuted">
            {DEMO_ATTENDANCE.time}
          </Text>
          <Text variant="displayLg" color="onFrame">
            {present}
            <Text variant="displayMd" color="onFrameSubtle">
              /{students.length}
            </Text>
          </Text>
        </View>
        <ProgressBar value={present / students.length} tone="frame" />
      </ScreenTop>
      <View style={{ padding: theme.space[3], gap: theme.space[1] }}>
        {students.map((student) => {
          const absent = DEMO_ATTENDANCE.initiallyAbsent.includes(student.id);
          return (
            <View
              key={student.id}
              style={[
                styles.row,
                styles.between,
                {
                  minHeight: theme.size.touch + theme.space[1],
                  paddingHorizontal: theme.space[3],
                  borderRadius: theme.radius.md,
                  backgroundColor: theme.colors.surfaceRaised,
                },
              ]}
            >
              <Text variant="label">{student.name}</Text>
              <AttendanceChip status={absent ? 'absent' : 'present'} />
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  between: { justifyContent: 'space-between' },
  center: { alignItems: 'center', justifyContent: 'center' },
  fill: { flex: 1 },
  shrink: { flexShrink: 1 },
  stepSlot: { justifyContent: 'center' },
  phoneColumn: { alignSelf: 'flex-start' },
});
