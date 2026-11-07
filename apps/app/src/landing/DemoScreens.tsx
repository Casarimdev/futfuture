import { streakLabel } from '@futfuture/shared';
import { AlertTriangle, Check, FileSpreadsheet, Flame } from 'lucide-react-native';
import { useEffect, useState, type ReactNode } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import { AttendanceChip, Money, ProgressBar, Text } from '../components';
import { SchoolThemeProvider, useReducedMotion, useTheme } from '../theme';
import { DEVICE } from './AttendanceDemo';
import { AUDIENCE, DEMO_ATTENDANCE, DEMO_SCHOOL, FEATURES, HOW_IT_WORKS } from './content';
import { useDemoState } from './demoState';

// Telas do produto em miniatura, dentro do celular de demonstração: os passos do "Como funciona"
// e as abas "Cada um vê só o que precisa". Dados fictícios.

/** Celular de demonstração (a mesma moldura do hero) com uma tela do produto. */
export function DemoPhone({
  children,
  screenHeight,
}: {
  children: ReactNode;
  /** Altura fixa da tela (quando ela troca de conteúdo, o celular não muda de tamanho). */
  screenHeight?: number;
}) {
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
          height: screenHeight,
        }}
      >
        {children}
      </View>
    </View>
  );
}

/**
 * Troca a tela do celular com um esmaecer curto quando `swapKey` muda (sem "reduzir movimento").
 */
export function SwapScreen({
  swapKey,
  testID,
  children,
}: {
  swapKey: string | number;
  testID?: string;
  children: ReactNode;
}) {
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
  }, [enter, swapKey, reducedMotion, theme.motion.chipIn, theme.motion.hover]);

  return (
    <Animated.View
      testID={testID}
      style={{
        opacity: enter,
        transform: [
          {
            translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [theme.space[3], 0] }),
          },
        ],
      }}
    >
      {children}
    </Animated.View>
  );
}

/** As telas dos 3 passos do "Como funciona". */
export function StepScreen({ index }: { index: number }) {
  const screens = [
    <SchoolScreen key="school" />,
    <ImportScreen key="import" />,
    <CallScreen key="call" />,
  ];
  return (
    <SwapScreen swapKey={index} testID={`how-screen-${index}`}>
      {screens[index]}
    </SwapScreen>
  );
}

export function ScreenTop({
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

export function ScreenAction({ label }: { label: string }) {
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

export function SchoolScreen() {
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

export function ImportScreen() {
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

export function CallScreen() {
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

/** Bloco claro dentro da tela (cartão do app em miniatura). */
function Panel({ children }: { children: ReactNode }) {
  const theme = useTheme();
  return (
    <View
      style={{
        padding: theme.space[3],
        borderRadius: theme.radius.md,
        backgroundColor: theme.colors.surfaceRaised,
        gap: theme.space[2],
      }}
    >
      {children}
    </View>
  );
}

/** O início do dono: presença da semana, treino de hoje e quem sumiu. */
export function DashboardScreen() {
  const theme = useTheme();
  const { screens } = AUDIENCE;
  const { dashboard, missing } = FEATURES;
  return (
    <View>
      <ScreenTop label={screens.dashboardLabel} title={DEMO_SCHOOL.name} />
      <View style={{ padding: theme.space[3], gap: theme.space[2] }}>
        <Panel>
          <Text variant="micro" color="inkMuted">
            {screens.attendanceLabel}
          </Text>
          <Text variant="displayLg">{dashboard.chartValue}</Text>
          <View style={[styles.bars, { height: theme.space[8], gap: theme.space[1] }]}>
            {dashboard.bars.map((value, index) => (
              <View
                key={dashboard.days[index]}
                style={{
                  flex: 1,
                  height: `${Math.round(value * 100)}%`,
                  borderRadius: theme.radius.sm / 2,
                  backgroundColor:
                    index === dashboard.today ? theme.colors.brand : theme.colors.frameAccent,
                }}
              />
            ))}
          </View>
        </Panel>
        <Panel>
          <Text variant="micro" color="inkMuted">
            {screens.todayLabel}
          </Text>
          <View style={[styles.row, styles.between]}>
            <Text variant="label">{DEMO_ATTENDANCE.classGroup}</Text>
            <Text variant="caption" color="inkMuted">
              {DEMO_ATTENDANCE.time}
            </Text>
          </View>
        </Panel>
        <Panel>
          <View style={[styles.row, { gap: theme.space[1] }]}>
            <AlertTriangle
              aria-hidden
              color={theme.colors.warning}
              size={theme.space[3] + theme.space[1] / 2}
              strokeWidth={theme.line.icon}
            />
            <Text variant="micro" color="warning">
              {screens.missingLabel}
            </Text>
          </View>
          {missing.students.map((student) => (
            <View key={student.name} style={[styles.row, styles.between]}>
              <Text variant="label">{student.name}</Text>
              <Text variant="caption" color="inkMuted">
                {student.classGroup}
              </Text>
            </View>
          ))}
        </Panel>
      </View>
    </View>
  );
}

/** A página do responsável na cor do clube escolhida na página (pelo SchoolThemeProvider). */
export function ParentsScreen() {
  const { clubColor } = useDemoState();
  return (
    <SchoolThemeProvider schoolColor={clubColor}>
      <ParentsScreenBody />
    </SchoolThemeProvider>
  );
}

function ParentsScreenBody() {
  const theme = useTheme();
  const { screens } = AUDIENCE;
  const { parents, streak } = FEATURES;
  const crest = theme.space[8] + theme.space[1] / 2;
  return (
    <View>
      <View
        testID="parents-screen-header"
        style={{
          backgroundColor: theme.colors.school,
          paddingTop: theme.space[5] + theme.space[1] / 2,
          paddingHorizontal: theme.space[4] + theme.space[1] / 2,
          paddingBottom: theme.space[4],
          gap: theme.space[2],
        }}
      >
        <Text variant="micro" color="onSchool">
          {screens.parentsLabel}
        </Text>
        <View style={[styles.row, { gap: theme.space[2] + theme.space[1] / 2 }]}>
          <View
            style={[
              styles.center,
              {
                width: crest,
                height: crest,
                borderRadius: theme.radius.pill,
                backgroundColor: theme.colors.onSchool,
              },
            ]}
          >
            <Text variant="micro" color="school">
              EC
            </Text>
          </View>
          <Text variant="displayMd" color="onSchool" numberOfLines={1} style={styles.shrink}>
            {DEMO_SCHOOL.name}
          </Text>
        </View>
      </View>
      <View style={{ padding: theme.space[3], gap: theme.space[2] }}>
        <Panel>
          <Text variant="micro" color="inkMuted">
            {parents.monthLabel}
          </Text>
          <Money cents={parents.amountCents} variant="displayMd" singleLine />
          <View
            style={[
              styles.center,
              {
                minHeight: theme.size.touch,
                borderRadius: theme.radius.md,
                backgroundColor: theme.colors.school,
              },
            ]}
          >
            <Text variant="label" bold color="onSchool">
              {parents.pay}
            </Text>
          </View>
        </Panel>
        <Panel>
          <Text variant="label">{screens.child}</Text>
          <Text variant="caption" color="inkMuted">
            {parents.attendance}
          </Text>
          <View style={[styles.row, { gap: theme.space[1] }]}>
            <Flame
              aria-hidden
              color={theme.colors.streak}
              fill={theme.colors.streak}
              size={theme.space[4]}
              strokeWidth={theme.line.icon - 0.5}
            />
            <Text variant="label" color="streakText">
              {streakLabel(streak.count)}
            </Text>
          </View>
        </Panel>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  between: { justifyContent: 'space-between' },
  center: { alignItems: 'center', justifyContent: 'center' },
  shrink: { flexShrink: 1 },
  bars: { flexDirection: 'row', alignItems: 'flex-end' },
});
