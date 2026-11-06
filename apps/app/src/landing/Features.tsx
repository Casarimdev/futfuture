import { AlertTriangle, Check, Flame } from 'lucide-react-native';
import { useEffect, useState, type ReactNode } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import { Card, Money, Text } from '../components';
import { SchoolThemeProvider, useReducedMotion, useTheme } from '../theme';
import { DEMO_SCHOOL, FEATURES } from './content';
import { DEVICE } from './AttendanceDemo';
import {
  Eyebrow,
  Grid,
  Heading,
  SectionTitle,
  Wrap,
  cardPadding,
  sectionGap,
  sectionSpace,
  useLandingLayout,
} from './layout';
import { Reveal, useRevealed } from './motion';

const native = Platform.OS !== 'web';
// Ilustração do celular da página dos pais (menor que o do hero), como no desenho.
const PARENTS_DEVICE = { width: 220, bezel: 8 } as const;
/** Altura do gráfico de barras do painel (70 no desenho). */
const CHART_HEIGHT = 70;

export function FeaturesBento() {
  const theme = useTheme();
  const { wide, narrow } = useLandingLayout();
  const columns = wide ? 3 : narrow ? 1 : 2;
  return (
    <Wrap style={{ paddingVertical: sectionSpace(theme, narrow), gap: sectionGap(theme) }}>
      <Reveal
        style={{
          gap: theme.space[4],
          maxWidth: theme.size.formMax + theme.space[16] + theme.space[4],
        }}
      >
        <Eyebrow>{FEATURES.eyebrow}</Eyebrow>
        <SectionTitle>{FEATURES.title}</SectionTitle>
        <Text variant="landingLead" color="inkMuted">
          {FEATURES.lead}
        </Text>
      </Reveal>
      <Grid
        columns={columns}
        gap={theme.space[5]}
        items={[
          { key: 'dashboard', span: 2, node: <DashboardCard /> },
          { key: 'import', node: <ImportCard /> },
          { key: 'streak', node: <StreakCard /> },
          { key: 'missing', node: <MissingCard /> },
          { key: 'pix', node: <PixCard /> },
          { key: 'parents', span: 2, node: <ParentsCard /> },
        ]}
      />
    </Wrap>
  );
}

function BentoCard({ children, row = false }: { children: ReactNode; row?: boolean }) {
  const theme = useTheme();
  const { narrow } = useLandingLayout();
  const sideBySide = row && !narrow;
  return (
    <Reveal style={styles.fill}>
      <Card
        style={[
          styles.fill,
          {
            borderRadius: theme.radius.xl,
            padding: cardPadding(theme),
            gap: sideBySide ? theme.space[6] : theme.space[3] + theme.space[1] / 2,
          },
          sideBySide && styles.row,
        ]}
      >
        {children}
      </Card>
    </Reveal>
  );
}

function SoonTag() {
  const theme = useTheme();
  return (
    <View
      style={{
        alignSelf: 'flex-start',
        paddingVertical: theme.space[1],
        paddingHorizontal: theme.space[2] + theme.space[1] / 2,
        borderRadius: theme.radius.pill,
        backgroundColor: theme.colors.brandTint,
      }}
    >
      <Text variant="micro" color="brandStrong" style={styles.upper}>
        {FEATURES.soon}
      </Text>
    </View>
  );
}

function DashboardCard() {
  const theme = useTheme();
  const { dashboard } = FEATURES;
  return (
    <BentoCard row>
      <View style={[styles.fill, { gap: theme.space[3] }]}>
        <Heading level={3} variant="landingTitleLg">
          {dashboard.title}
        </Heading>
        <Text color="inkMuted">{dashboard.text}</Text>
      </View>
      <View
        accessible
        role="img"
        accessibilityLabel={dashboard.chartA11y}
        style={[
          styles.fill,
          {
            borderRadius: theme.radius.lg,
            backgroundColor: theme.colors.surface,
            padding: theme.space[4] + theme.space[1] / 2,
            gap: theme.space[3],
          },
        ]}
      >
        <Text variant="caption" bold color="inkMuted">
          {dashboard.chartLabel}
        </Text>
        <Text variant="displayXl">{dashboard.chartValue}</Text>
        <WeekBars />
      </View>
    </BentoCard>
  );
}

function WeekBars() {
  const theme = useTheme();
  const reducedMotion = useReducedMotion();
  const revealed = useRevealed();
  const { bars, today } = FEATURES.dashboard;
  const [grow] = useState(() => new Animated.Value(reducedMotion ? 1 : 0));

  useEffect(() => {
    if (reducedMotion) {
      grow.setValue(1);
      return;
    }
    if (!revealed) return;
    const animation = Animated.timing(grow, {
      toValue: 1,
      duration: theme.motion.reveal + theme.motion.chipIn,
      easing: Easing.bezier(0.2, 0.8, 0.2, 1),
      useNativeDriver: native,
    });
    animation.start();
    return () => animation.stop();
  }, [grow, reducedMotion, revealed, theme.motion.chipIn, theme.motion.reveal]);

  return (
    <View style={[styles.bars, { height: CHART_HEIGHT, gap: theme.space[2] }]}>
      {bars.map((value, index) => (
        <Animated.View
          key={index}
          style={{
            flex: 1,
            height: `${Math.round(value * 100)}%`,
            // Cresce de baixo para cima só com transform (sem mexer no layout).
            transformOrigin: 'bottom',
            transform: [{ scaleY: grow }],
            borderRadius: theme.radius.sm - theme.space[1] / 2,
            backgroundColor: index === today ? theme.colors.brand : theme.colors.frameAccent,
          }}
        />
      ))}
      {/* Sábado: sem treino ainda. */}
      <View
        style={{
          flex: 1,
          height: theme.space[1],
          borderRadius: theme.radius.sm - theme.space[1] / 2,
          backgroundColor: theme.colors.border,
        }}
      />
    </View>
  );
}

function ImportCard() {
  const theme = useTheme();
  const { import: data } = FEATURES;
  return (
    <BentoCard>
      <Heading level={3} variant="title">
        {data.title}
      </Heading>
      <Text variant="body" color="inkMuted">
        {data.text}
      </Text>
      <View
        style={{
          gap: theme.space[1] + theme.space[1] / 2,
          padding: theme.space[3],
          borderRadius: theme.radius.md + theme.space[1] / 2,
          backgroundColor: theme.colors.surface,
        }}
      >
        {data.rows.map((row, index) => (
          <ImportRow key={row.name} name={row.name} ok={row.ok} index={index} />
        ))}
      </View>
    </BentoCard>
  );
}

/** Linha da importação entrando, uma depois da outra, em loop de 6 s (como o desenho). */
function ImportRow({ name, ok, index }: { name: string; ok: boolean; index: number }) {
  const theme = useTheme();
  const reducedMotion = useReducedMotion();
  const [shown] = useState(() => new Animated.Value(reducedMotion ? 1 : 0));
  const cycle = theme.motion.float;
  const step = theme.motion.float / 12;

  useEffect(() => {
    if (reducedMotion) {
      shown.setValue(1);
      return;
    }
    const enter = cycle * 0.1;
    const leave = cycle * 0.15;
    const hold = cycle - enter - leave - step * 3;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(step * index),
        Animated.timing(shown, {
          toValue: 1,
          duration: enter,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: native,
        }),
        Animated.delay(hold),
        Animated.timing(shown, { toValue: 0, duration: leave, useNativeDriver: native }),
        Animated.delay(step * (3 - index)),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [cycle, index, reducedMotion, shown, step]);

  const Icon = ok ? Check : AlertTriangle;
  const color = ok ? 'success' : 'warning';
  return (
    <Animated.View
      style={[
        styles.row,
        styles.between,
        {
          gap: theme.space[2],
          paddingVertical: theme.space[2],
          paddingHorizontal: theme.space[2] + theme.space[1] / 2,
          borderRadius: theme.radius.sm,
          backgroundColor: theme.colors.surfaceRaised,
          opacity: shown,
          transform: [
            {
              translateX: shown.interpolate({
                inputRange: [0, 1],
                outputRange: [-theme.space[3], 0],
              }),
            },
          ],
        },
      ]}
    >
      <Text variant="caption" numberOfLines={1} style={styles.shrink}>
        {name}
      </Text>
      <View style={[styles.row, { gap: theme.space[1] }]}>
        <Icon
          aria-hidden
          color={theme.colors[color]}
          size={theme.space[3] + theme.space[1] / 2}
          strokeWidth={theme.line.icon + 0.5}
        />
        <Text variant="caption" bold color={color}>
          {ok ? FEATURES.import.ready : FEATURES.import.check}
        </Text>
      </View>
    </Animated.View>
  );
}

function StreakCard() {
  const theme = useTheme();
  const { streak } = FEATURES;
  return (
    <BentoCard>
      <Heading level={3} variant="title">
        {streak.title}
      </Heading>
      <Text color="inkMuted">{streak.text}</Text>
      <View
        style={[
          styles.row,
          {
            gap: theme.space[3],
            padding: theme.space[4],
            borderRadius: theme.radius.md + theme.space[1] / 2,
            backgroundColor: theme.colors.streakTint,
          },
        ]}
      >
        <Flame
          aria-hidden
          color={theme.colors.streak}
          fill={theme.colors.streak}
          size={theme.space[10]}
          strokeWidth={theme.line.icon - 0.5}
        />
        <View>
          <Text variant="displayLg" color="streakText">
            {streak.count} treinos
          </Text>
          <Text variant="caption" color="streakDeep">
            {streak.detail}
          </Text>
        </View>
      </View>
    </BentoCard>
  );
}

function MissingCard() {
  const theme = useTheme();
  const { missing } = FEATURES;
  return (
    <BentoCard>
      <Heading level={3} variant="title">
        {missing.title}
      </Heading>
      <Text color="inkMuted">{missing.text}</Text>
      <View style={{ gap: theme.space[2] }}>
        {missing.students.map((student) => (
          <View key={student.name} style={[styles.row, styles.between]}>
            <Text variant="bodyStrong">{student.name}</Text>
            <Text color="inkMuted">{student.classGroup}</Text>
          </View>
        ))}
        {/* Ilustração do botão do painel: aqui não manda nada, então não é um botão. */}
        <View
          style={[
            styles.center,
            {
              marginTop: theme.space[1] + theme.space[1] / 2,
              minHeight: theme.size.touch,
              borderRadius: theme.radius.md,
              borderWidth: theme.line.border,
              borderColor: theme.colors.borderStrong,
            },
          ]}
        >
          <Text variant="label" bold>
            {missing.action}
          </Text>
        </View>
      </View>
    </BentoCard>
  );
}

function PixCard() {
  const { pix } = FEATURES;
  return (
    <BentoCard>
      <SoonTag />
      <Heading level={3} variant="title">
        {pix.title}
      </Heading>
      <Text color="inkMuted">{pix.text}</Text>
    </BentoCard>
  );
}

function ParentsCard() {
  const theme = useTheme();
  const { parents } = FEATURES;
  return (
    <BentoCard row>
      <View style={[styles.fill, { gap: theme.space[3] }]}>
        <SoonTag />
        <Heading level={3} variant="landingTitleLg">
          {parents.title}
        </Heading>
        <Text color="inkMuted">{parents.text}</Text>
      </View>
      <View style={[styles.fill, styles.center]}>
        <SchoolThemeProvider schoolColor={DEMO_SCHOOL.color}>
          <ParentsPhone />
        </SchoolThemeProvider>
      </View>
    </BentoCard>
  );
}

/** A página do responsável em miniatura, na cor da escola fictícia. */
function ParentsPhone() {
  const theme = useTheme();
  const { parents } = FEATURES;
  const crest = theme.space[8] + theme.space[1] / 2;
  return (
    <View
      style={{
        width: PARENTS_DEVICE.width,
        maxWidth: '100%',
        borderRadius: theme.radius.xxl,
        padding: PARENTS_DEVICE.bezel,
        backgroundColor: theme.colors.deviceBezel,
      }}
    >
      <View
        style={{
          borderRadius: DEVICE.screenRadius - theme.space[2] - theme.space[1] / 2,
          overflow: 'hidden',
          backgroundColor: theme.colors.surfaceRaised,
        }}
      >
        <View
          style={[
            styles.row,
            {
              gap: theme.space[2] + theme.space[1] / 2,
              padding: theme.space[4],
              backgroundColor: theme.colors.school,
            },
          ]}
        >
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
          <Text variant="label" bold color="onSchool" numberOfLines={1} style={styles.shrink}>
            {DEMO_SCHOOL.name}
          </Text>
        </View>
        <View
          style={{
            padding: theme.space[3] + theme.space[1] / 2,
            gap: theme.space[2] + theme.space[1] / 2,
          }}
        >
          <Text variant="micro" color="inkMuted">
            {parents.monthLabel}
          </Text>
          <Money cents={parents.amountCents} variant="displayMd" singleLine />
          {/* Ilustração do botão de pagar: na demonstração não cobra nada. */}
          <View
            style={[
              styles.center,
              {
                minHeight: theme.size.touch - theme.space[1],
                borderRadius: theme.radius.md - theme.space[1] / 2,
                backgroundColor: theme.colors.school,
              },
            ]}
          >
            <Text variant="caption" bold color="onSchool">
              {parents.pay}
            </Text>
          </View>
          <Text variant="micro" color="inkMuted">
            {parents.attendance}
          </Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  between: { justifyContent: 'space-between' },
  center: { alignItems: 'center', justifyContent: 'center' },
  bars: { flexDirection: 'row', alignItems: 'flex-end' },
  shrink: { flexShrink: 1 },
  upper: { textTransform: 'uppercase' },
});
