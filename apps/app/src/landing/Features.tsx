import { AlertTriangle, Check, Flame } from 'lucide-react-native';
import { firstName, missingMessage, pickOnColor } from '@futfuture/shared';
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
} from 'react';
import {
  Animated,
  Easing,
  Platform,
  Pressable,
  StyleSheet,
  View,
  type GestureResponderEvent,
} from 'react-native';
import { cardStyle } from '../components/Card';
import { Button, Money, Text } from '../components';
import {
  SchoolThemeProvider,
  focusRing,
  useFocusVisible,
  useReducedMotion,
  useTheme,
  webTransition,
} from '../theme';
import { landingClubColors } from '../theme/devSamples';
import { DEMO_SCHOOL, FEATURES } from './content';
import { useDemoState } from './demoState';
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
import { Reveal, RevealGroup, STAGGER, useFinePointer, useRevealed } from './motion';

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
      <RevealGroup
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
      </RevealGroup>
      <Grid
        columns={columns}
        gap={theme.space[5]}
        items={[
          { key: 'dashboard', span: 2, node: <DashboardCard /> },
          { key: 'import', node: <ImportCard /> },
          { key: 'streak', node: <StreakCard /> },
          { key: 'missing', node: <MissingCard /> },
          { key: 'pix', node: <PixCard /> },
          // Na linha toda (3 colunas no computador): sem buraco no fim do mosaico.
          { key: 'parents', span: columns, node: <ParentsCard /> },
        ]}
      />
    </Wrap>
  );
}

/**
 * Quantas vezes o mouse entrou no cartão: cada entrada repete a microinteração dele (a planilha
 * importando, as barras crescendo, o foguinho acendendo). 0 = ainda não.
 */
const CardReplay = createContext(0);
/** Raio do brilho que segue o cursor (ilustração). */
const SPOTLIGHT_RADIUS = 360;

function BentoCard({
  children,
  row = false,
  order = 0,
}: {
  children: ReactNode;
  row?: boolean;
  /** Posição no mosaico: os cartões aparecem um depois do outro. */
  order?: number;
}) {
  const theme = useTheme();
  const { narrow } = useLandingLayout();
  const reducedMotion = useReducedMotion();
  const finePointer = useFinePointer();
  const [hovered, setHovered] = useState(false);
  const [replay, setReplay] = useState(0);
  const glow = useRef<ComponentRef<typeof View>>(null);
  const sideBySide = row && !narrow;
  const spotlight = finePointer && !reducedMotion;

  // O brilho é desenhado direto no estilo do elemento (sem re-render a cada movimento do mouse).
  function onPointerMove(event: GestureResponderEvent | { nativeEvent: object }) {
    const element = glow.current as unknown as HTMLElement | null;
    const pointer = event.nativeEvent as { clientX?: number; clientY?: number };
    if (!element || pointer.clientX === undefined || pointer.clientY === undefined) return;
    const rect = element.getBoundingClientRect();
    const x = Math.round(pointer.clientX - rect.left);
    const y = Math.round(pointer.clientY - rect.top);
    element.style.backgroundImage = `radial-gradient(${SPOTLIGHT_RADIUS}px circle at ${x}px ${y}px, ${theme.colors.cardSpotlight}, transparent 70%)`;
  }

  return (
    <Reveal style={styles.fill} delay={STAGGER * order}>
      <View
        onPointerEnter={
          finePointer
            ? () => {
                setHovered(true);
                setReplay((n) => n + 1);
              }
            : undefined
        }
        onPointerLeave={finePointer ? () => setHovered(false) : undefined}
        onPointerMove={spotlight ? onPointerMove : undefined}
        style={[
          cardStyle(theme, hovered, reducedMotion),
          styles.fill,
          {
            overflow: 'hidden',
            borderRadius: theme.radius.xl,
            padding: cardPadding(theme),
            gap: sideBySide ? theme.space[6] : theme.space[3] + theme.space[1] / 2,
          },
          sideBySide && styles.row,
        ]}
      >
        {spotlight ? (
          <View
            ref={glow}
            pointerEvents="none"
            aria-hidden
            style={[
              StyleSheet.absoluteFill,
              { opacity: hovered ? 1 : 0 },
              webTransition('opacity', theme.motion.hover),
            ]}
          />
        ) : null}
        <CardReplay.Provider value={replay}>{children}</CardReplay.Provider>
      </View>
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
  // Dia escolhido nas barras (null = a semana toda).
  const [day, setDay] = useState<number | null>(null);
  const value =
    day === null ? dashboard.chartValue : `${Math.round((dashboard.bars[day] ?? 0) * 100)}%`;
  const label = day === null ? dashboard.weekLabel : dashboard.days[day];
  return (
    <BentoCard row order={0}>
      <View style={[styles.fill, { gap: theme.space[3] }]}>
        <Heading level={3} variant="landingTitleLg">
          {dashboard.title}
        </Heading>
        <Text color="inkMuted">{dashboard.text}</Text>
      </View>
      <View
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
        <View style={[styles.row, { alignItems: 'baseline', gap: theme.space[2] }]}>
          <Text
            variant="displayXl"
            testID="week-value"
            accessibilityLiveRegion="polite"
            aria-live="polite"
          >
            {value}
          </Text>
          <Text variant="label" color="inkMuted">
            {label}
          </Text>
        </View>
        <WeekBars
          selected={day}
          onSelect={(index) => setDay((d) => (d === index ? null : index))}
        />
      </View>
    </BentoCard>
  );
}

function WeekBars({
  selected,
  onSelect,
}: {
  selected: number | null;
  onSelect: (index: number) => void;
}) {
  const theme = useTheme();
  const reducedMotion = useReducedMotion();
  const revealed = useRevealed();
  const { bars, today, days } = FEATURES.dashboard;
  const replay = useContext(CardReplay);
  const [grow] = useState(() => new Animated.Value(reducedMotion ? 1 : 0));

  useEffect(() => {
    if (reducedMotion) {
      grow.setValue(1);
      return;
    }
    if (!revealed) return;
    // Ao aparecer e a cada vez que o mouse entra no cartão, as barras crescem de novo.
    if (replay > 0) grow.setValue(0);
    const animation = Animated.timing(grow, {
      toValue: 1,
      duration: theme.motion.reveal + theme.motion.chipIn,
      easing: Easing.bezier(0.2, 0.8, 0.2, 1),
      useNativeDriver: native,
    });
    animation.start();
    return () => animation.stop();
  }, [grow, reducedMotion, replay, revealed, theme.motion.chipIn, theme.motion.reveal]);

  return (
    <View style={[styles.bars, { height: CHART_HEIGHT, gap: theme.space[2] }]}>
      {bars.map((value, index) => {
        const lit = selected === null ? index === today : index === selected;
        const pct = Math.round(value * 100);
        // `aria-pressed` é lido pelo react-native-web; não está nos tipos do RN.
        const pressed = { 'aria-pressed': selected === index } as object;
        return (
          <Pressable
            key={days[index]}
            accessibilityRole="button"
            accessibilityLabel={`${days[index]}: ${pct}% de presença`}
            {...pressed}
            onPress={() => onSelect(index)}
            testID={`week-bar-${index}`}
            style={styles.barSlot}
          >
            <Animated.View
              style={{
                height: `${pct}%`,
                // Cresce de baixo para cima só com transform (sem mexer no layout).
                transformOrigin: 'bottom',
                transform: [{ scaleY: grow }],
                borderRadius: theme.radius.sm - theme.space[1] / 2,
                backgroundColor: lit ? theme.colors.brand : theme.colors.frameAccent,
                ...webTransition('background-color', theme.motion.hover),
              }}
            />
          </Pressable>
        );
      })}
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
    <BentoCard order={1}>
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

/**
 * Linha da importação entrando, uma depois da outra: ao aparecer e a cada vez que o mouse entra
 * no cartão (sem loop: leve no celular).
 */
function ImportRow({ name, ok, index }: { name: string; ok: boolean; index: number }) {
  const theme = useTheme();
  const reducedMotion = useReducedMotion();
  const revealed = useRevealed();
  const replay = useContext(CardReplay);
  const [shown] = useState(() => new Animated.Value(reducedMotion ? 1 : 0));

  useEffect(() => {
    if (reducedMotion) {
      shown.setValue(1);
      return;
    }
    if (!revealed) return;
    shown.setValue(0);
    const animation = Animated.timing(shown, {
      toValue: 1,
      duration: theme.motion.chipIn + theme.motion.hover,
      delay: index * (theme.motion.chipIn + theme.motion.press),
      easing: Easing.out(Easing.cubic),
      useNativeDriver: native,
    });
    animation.start();
    return () => animation.stop();
  }, [
    index,
    reducedMotion,
    replay,
    revealed,
    shown,
    theme.motion.chipIn,
    theme.motion.hover,
    theme.motion.press,
  ]);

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
    <BentoCard order={2}>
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
        <LitFlame />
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
  // Prévia da mensagem que o produto manda aos pais (missingMessage, a mesma do app).
  const [open, setOpen] = useState(false);
  return (
    <BentoCard order={3}>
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
        <View style={{ marginTop: theme.space[1] + theme.space[1] / 2 }}>
          <Button
            label={open ? missing.hide : missing.action}
            variant="secondary"
            onPress={() => setOpen((o) => !o)}
            testID="missing-message-toggle"
          />
        </View>
        {open ? (
          <View
            testID="missing-message"
            accessibilityLiveRegion="polite"
            aria-live="polite"
            style={{
              padding: theme.space[3],
              borderRadius: theme.radius.lg,
              borderTopLeftRadius: theme.space[1],
              backgroundColor: theme.colors.successTint,
              gap: theme.space[1],
            }}
          >
            <Text variant="micro" color="success">
              {`Para ${firstName(missing.guardian)}, responsável pelo ${firstName(missing.students[0]?.name ?? '')}`}
            </Text>
            <Text variant="caption">
              {missingMessage({
                guardianName: missing.guardian,
                schoolName: DEMO_SCHOOL.name,
                studentName: missing.students[0]?.name ?? '',
              })}
            </Text>
          </View>
        ) : null}
      </View>
    </BentoCard>
  );
}

function PixCard() {
  const { pix } = FEATURES;
  return (
    <BentoCard order={4}>
      <SoonTag />
      <Heading level={3} variant="title">
        {pix.title}
      </Heading>
      <Text color="inkMuted">{pix.text}</Text>
    </BentoCard>
  );
}

/** O foguinho acende (cresce e balança um pouco) quando o mouse entra no cartão. */
function LitFlame() {
  const theme = useTheme();
  const reducedMotion = useReducedMotion();
  const replay = useContext(CardReplay);
  const [lit] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (reducedMotion || replay === 0) return;
    lit.setValue(0);
    const animation = Animated.timing(lit, {
      toValue: 1,
      duration: theme.motion.reveal,
      easing: Easing.out(Easing.quad),
      useNativeDriver: native,
    });
    animation.start();
    return () => animation.stop();
  }, [lit, reducedMotion, replay, theme.motion.reveal]);

  return (
    <Animated.View
      style={{
        transformOrigin: 'bottom',
        transform: [
          {
            scale: lit.interpolate({
              inputRange: [0, 0.3, 0.6, 1],
              outputRange: [1, 1.18, 0.96, 1],
            }),
          },
          {
            rotate: lit.interpolate({
              inputRange: [0, 0.3, 0.6, 1],
              outputRange: ['0deg', '-5deg', '3deg', '0deg'],
            }),
          },
        ],
      }}
    >
      <Flame
        aria-hidden
        color={theme.colors.streak}
        fill={theme.colors.streak}
        size={theme.space[10]}
        strokeWidth={theme.line.icon - 0.5}
      />
    </Animated.View>
  );
}

function ParentsCard() {
  const theme = useTheme();
  const { parents } = FEATURES;
  // A cor escolhida vale também na aba "Pais" (estado da demonstração).
  const { clubColor: color, setClubColor: setColor } = useDemoState();
  return (
    <BentoCard row order={5}>
      <View style={[styles.fill, { gap: theme.space[3] }]}>
        <SoonTag />
        <Heading level={3} variant="landingTitleLg">
          {parents.title}
        </Heading>
        <Text color="inkMuted">{parents.text}</Text>
        <View style={{ gap: theme.space[2], marginTop: theme.space[2] }}>
          <Text variant="label" color="inkMuted" nativeID="cores-do-clube">
            {parents.tryColors}
          </Text>
          <View
            role="group"
            aria-labelledby="cores-do-clube"
            style={[styles.row, styles.wrap, { gap: theme.space[1] }]}
          >
            {landingClubColors.map((club) => (
              <ColorSwatch
                key={club.color}
                name={club.name}
                color={club.color}
                selected={club.color === color}
                onPress={() => setColor(club.color)}
              />
            ))}
          </View>
        </View>
      </View>
      <View style={[styles.fill, styles.center]}>
        <SchoolThemeProvider schoolColor={color}>
          <ParentsPhone />
        </SchoolThemeProvider>
      </View>
    </BentoCard>
  );
}

/**
 * Cor de clube para experimentar: botão de verdade, com nome ("Cor vermelha") e o selecionado
 * marcado com check (não só pela cor).
 */
function ColorSwatch({
  name,
  color,
  selected,
  onPress,
}: {
  name: string;
  color: string;
  selected: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const { focusVisible, onFocus, onBlur } = useFocusVisible();
  const [hovered, setHovered] = useState(false);
  const dot = theme.space[8];
  // `aria-pressed` é lido pelo react-native-web; não está nos tipos do RN.
  const pressed = { 'aria-pressed': selected } as object;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Cor ${name}`}
      {...pressed}
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      onFocus={onFocus}
      onBlur={onBlur}
      testID={`club-color-${name}`}
      style={[
        styles.center,
        { width: theme.size.touch, height: theme.size.touch, borderRadius: theme.radius.pill },
        focusRing(theme, focusVisible),
      ]}
    >
      <View
        style={[
          styles.center,
          {
            width: dot,
            height: dot,
            borderRadius: theme.radius.pill,
            backgroundColor: color,
            borderWidth: theme.line.focus,
            borderColor: selected
              ? theme.colors.ink
              : hovered
                ? theme.colors.borderStrong
                : theme.colors.border,
            transform: [{ scale: selected ? 1.08 : 1 }],
          },
          webTransition('transform, border-color', theme.motion.hover),
        ]}
      >
        {selected ? (
          <Check
            aria-hidden
            color={pickOnColor(color)}
            size={theme.space[4]}
            strokeWidth={theme.line.icon + 1}
          />
        ) : null}
      </View>
    </Pressable>
  );
}

/** A página do responsável em miniatura, na cor da escola escolhida. */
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
  barSlot: { flex: 1, height: '100%', justifyContent: 'flex-end' },
  shrink: { flexShrink: 1 },
  wrap: { flexWrap: 'wrap' },
  upper: { textTransform: 'uppercase' },
});
