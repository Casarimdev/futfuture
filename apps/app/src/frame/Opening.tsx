import { Shirt, Timer, TrafficCone, Trophy, type LucideIcon } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import {
  Animated,
  Easing,
  Platform,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import Svg, { Circle, Defs, Line, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { Text } from '../components';
import { useReducedMotion, useTheme, type ColorName } from '../theme';
import {
  markOpeningSeen,
  openingFinished,
  openingSeen,
  openingTimeline,
  openingVariant,
  type Segment,
} from './openingPlan';

// Medidas da ilustração da abertura (docs/design/landing/abertura.dc.html), não da interface:
// palco de 320, ícones de 56 em volta, selo de 104 e o campo desenhado num quadro de 1440 × 900.
const STAGE = 320;
const ICON_BOX = 56;
const BADGE = 104;
const GLOW = 720;
const PITCH_VIEW = { width: 1440, height: 900 };
const ICON_SPOTS: { x: number; y: number; Icon: LucideIcon | 'ball'; color: ColorName }[] = [
  { x: 0, y: -130, Icon: 'ball', color: 'frameAccent' },
  { x: 124, y: -40, Icon: Trophy, color: 'frameAccent' },
  { x: 77, y: 105, Icon: Shirt, color: 'frameAccent' },
  { x: -77, y: 105, Icon: Timer, color: 'frameAccent' },
  { x: -124, y: -40, Icon: TrafficCone, color: 'frameStreak' },
];
const WORD = [
  ...'FUT'.split('').map((letter) => ({ letter, color: 'onFrame' as const })),
  ...'Future'.split('').map((letter) => ({ letter, color: 'frameAccent' as const })),
];
export const OPENING_LABEL = 'FUTFuture. Sua escolinha em boas mãos.';

const native = Platform.OS !== 'web';
const easeOut = Easing.bezier(0.2, 0.8, 0.2, 1);

interface OpeningProps {
  /** O app ainda está carregando (sessão, escola): a marca fica parada com a barra até terminar. */
  loading: boolean;
}

/**
 * Abertura animada por cima do app, toda vez que ele abre (tarefa 29). Roda junto com o
 * carregamento; toque, clique ou qualquer tecla pulam; com "reduzir movimento", fica parada só
 * enquanto carrega. Fica montada uma vez no layout raiz: navegar entre telas não a mostra de novo.
 */
export function Opening({ loading }: OpeningProps) {
  const theme = useTheme();
  const reducedMotion = useReducedMotion();
  // Decidida uma vez, na abertura.
  const [variant] = useState(() => openingVariant(reducedMotion, openingSeen()));
  const timeline = useMemo(
    () =>
      openingTimeline(
        variant,
        variant === 'full' ? theme.motion.opening : theme.motion.openingShort,
      ),
    [theme.motion.opening, theme.motion.openingShort, variant],
  );
  const [time] = useState(() => new Animated.Value(variant === 'static' ? timeline.total : 0));
  const [exit] = useState(() => new Animated.Value(1));
  const [timeDone, setTimeDone] = useState(variant === 'static');
  const [skipped, setSkipped] = useState(false);
  // Segurança: sem quadros (aba aberta em segundo plano), o Animated não termina; o relógio sim.
  const [forced, setForced] = useState(false);
  const [gone, setGone] = useState(false);
  const finished = openingFinished(timeDone || forced, skipped, loading);
  const instantExit = variant === 'static' || skipped || forced;

  useEffect(() => {
    markOpeningSeen();
    if (variant === 'static') return;
    const animation = Animated.timing(time, {
      toValue: timeline.total,
      duration: timeline.total,
      easing: Easing.linear,
      useNativeDriver: false,
    });
    animation.start(({ finished: ended }) => {
      if (ended) setTimeDone(true);
    });
    // Se a animação não andar (sem requestAnimationFrame), a abertura sai pelo relógio: nunca
    // prende a página. No caminho normal ela já saiu antes disto.
    const safety = setTimeout(() => setForced(true), timeline.total + theme.motion.reveal);
    return () => {
      animation.stop();
      clearTimeout(safety);
    };
  }, [theme.motion.reveal, time, timeline.total, variant]);

  // Qualquer tecla pula (web).
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const onKey = () => setSkipped(true);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    // Parada ou pulada: sai na hora (sem esmaecer), direto no render.
    if (!finished || instantExit) return;
    const fade = Animated.timing(exit, {
      toValue: 0,
      duration: theme.motion.chipIn,
      useNativeDriver: native,
    });
    fade.start(() => setGone(true));
    return () => fade.stop();
  }, [exit, finished, instantExit, theme.motion.chipIn]);

  if (gone || (finished && instantExit)) return null;

  const seg = (segment: Segment | null, from: number, to: number, easing = easeOut) =>
    segment
      ? time.interpolate({
          inputRange: [segment.start, segment.start + Math.max(segment.duration, 1)],
          outputRange: [from, to],
          extrapolate: 'clamp',
          easing,
        })
      : to;

  return (
    <Animated.View
      testID="opening"
      style={[StyleSheet.absoluteFill, { backgroundColor: theme.colors.frame, opacity: exit }]}
    >
      <Pressable
        accessible={false}
        onPress={() => setSkipped(true)}
        style={[StyleSheet.absoluteFill, styles.center]}
      >
        <PitchLines reveal={seg(timeline.pitch, 0, 1, Easing.bezier(0.6, 0, 0.2, 1))} />
        <Animated.View
          pointerEvents="none"
          style={[
            styles.glow,
            {
              opacity: seg(timeline.glow, 0, 1),
              transform: [{ scale: seg(timeline.glow, 0.6, 1) }],
            },
          ]}
        >
          <Glow />
        </Animated.View>
        <View
          accessible
          role="img"
          accessibilityLabel={OPENING_LABEL}
          testID="opening-mark"
          style={styles.center}
        >
          <View
            style={[styles.stage, styles.center]}
            importantForAccessibility="no-hide-descendants"
            accessibilityElementsHidden
            aria-hidden
          >
            {timeline.icons.map((segment, index) => {
              const spot = ICON_SPOTS[index];
              return spot ? (
                <OrbitIcon key={index} spot={spot} time={time} segment={segment} />
              ) : null;
            })}
            <Animated.View
              style={[
                styles.ring,
                {
                  borderRadius: theme.radius.xl + theme.space[2] + theme.space[1] / 2,
                  borderWidth: theme.line.focus,
                  borderColor: theme.colors.brandRing,
                  opacity: time.interpolate({
                    inputRange: [
                      timeline.ring.start - 1,
                      timeline.ring.start,
                      timeline.ring.start + timeline.ring.duration,
                    ],
                    outputRange: [0, 0.9, 0],
                    extrapolate: 'clamp',
                  }),
                  transform: [{ scale: seg(timeline.ring, 1, 2.4, Easing.out(Easing.quad)) }],
                },
              ]}
            />
            <Animated.View
              style={[
                styles.center,
                styles.badge,
                {
                  borderRadius: theme.radius.xl + theme.space[1] + theme.space[1] / 2,
                  backgroundColor: theme.colors.brand,
                  boxShadow: theme.shadow.badgeGlow,
                  opacity: seg(timeline.badge, 0, 1, Easing.out(Easing.quad)),
                  transform: [
                    { scale: seg(timeline.badge, 0.2, 1, Easing.bezier(0.2, 1.4, 0.3, 1)) },
                    {
                      rotate: time.interpolate({
                        inputRange: [
                          timeline.badge.start,
                          timeline.badge.start + timeline.badge.duration,
                        ],
                        outputRange: ['-12deg', '0deg'],
                        extrapolate: 'clamp',
                      }),
                    },
                  ],
                },
              ]}
            >
              <Text variant="displayOpeningBadge" color="onBrand">
                10
              </Text>
            </Animated.View>
          </View>
          <View
            style={[styles.brand, { marginTop: -(theme.space[16] + theme.space[8]) }]}
            importantForAccessibility="no-hide-descendants"
            accessibilityElementsHidden
            aria-hidden
          >
            <View style={[styles.word, { marginTop: theme.space[5] + theme.space[1] / 2 }]}>
              {WORD.map(({ letter, color }, index) => {
                const segment = timeline.letters[index] ?? null;
                return (
                  <Animated.View
                    key={index}
                    style={{
                      opacity: seg(segment, 0, 1),
                      transform: [
                        { translateY: seg(segment, theme.space[5] + theme.space[1] / 2, 0) },
                      ],
                    }}
                  >
                    <Text variant="displayOpening" color={color}>
                      {letter}
                    </Text>
                  </Animated.View>
                );
              })}
            </View>
            <Animated.View
              style={{
                marginTop: theme.space[3] + theme.space[1] / 2,
                opacity: seg(timeline.tag, 0, 1),
                transform: [{ translateY: seg(timeline.tag, theme.space[2], 0) }],
              }}
            >
              <Text variant="openingTag" color="onFrame" style={styles.centerText}>
                Sua escolinha em boas mãos.
              </Text>
            </Animated.View>
            <Animated.View
              style={{
                marginTop: theme.space[1] + theme.space[1] / 2,
                opacity: seg(timeline.sub, 0, 1),
                transform: [{ translateY: seg(timeline.sub, theme.space[2], 0) }],
              }}
            >
              <Text variant="label" color="onFrameMuted" style={styles.centerText}>
                Gestão para escolinhas esportivas
              </Text>
            </Animated.View>
            <Animated.View
              style={[
                styles.bar,
                {
                  marginTop: theme.space[6] + theme.space[1],
                  height: theme.space[1],
                  borderRadius: theme.radius.pill,
                  backgroundColor: theme.colors.frameLine,
                  opacity: seg(timeline.bar, 0, 1),
                },
              ]}
            >
              <Animated.View
                style={{
                  height: '100%',
                  borderRadius: theme.radius.pill,
                  backgroundColor: theme.colors.frameSuccess,
                  transformOrigin: 'left',
                  transform: [{ scaleX: seg(timeline.fill, 0, 1, Easing.bezier(0.4, 0, 0.2, 1)) }],
                }}
              />
            </Animated.View>
          </View>
        </View>
      </Pressable>
    </Animated.View>
  );
}

function OrbitIcon({
  spot,
  time,
  segment,
}: {
  spot: (typeof ICON_SPOTS)[number];
  time: Animated.Value;
  segment: Segment;
}) {
  const theme = useTheme();
  const { start, duration: d } = segment;
  const at = [start, start + d * 0.22, start + d * 0.32, start + d * 0.62, start + d];
  const range = (outputRange: number[]) =>
    time.interpolate({ inputRange: at, outputRange, extrapolate: 'clamp' });
  const turn = time.interpolate({
    inputRange: at,
    outputRange: ['-25deg', '0deg', '0deg', '0deg', '0deg'],
    extrapolate: 'clamp',
  });
  const color = theme.colors[spot.color];
  const iconSize = theme.space[6] + theme.space[1];
  return (
    <Animated.View
      style={[
        styles.center,
        styles.icon,
        {
          borderRadius: theme.radius.lg,
          borderWidth: theme.line.border,
          borderColor:
            spot.color === 'frameStreak' ? theme.colors.frameStreak : theme.colors.frameAccentLine,
          backgroundColor: theme.colors.frameRaised,
          opacity: range([0, 1, 1, 1, 0]),
          transform: [
            { translateX: range([spot.x, spot.x, spot.x, spot.x * 1.06, 0]) },
            { translateY: range([spot.y, spot.y, spot.y, spot.y * 1.06, 0]) },
            { scale: range([0.3, 1.08, 1, 1, 0.2]) },
            { rotate: turn },
          ],
        },
      ]}
    >
      {spot.Icon === 'ball' ? (
        <SoccerBall color={color} size={iconSize} />
      ) : (
        <spot.Icon color={color} size={iconSize} strokeWidth={theme.line.icon - 0.2} />
      )}
    </Animated.View>
  );
}

/** Bola de futebol no traço dos ícones Lucide (o Lucide não tem uma). */
function SoccerBall({ color, size }: { color: string; size: number }) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <Circle cx="12" cy="12" r="10" />
      <Path d="m12 7 4.2 3-1.6 5H9.4l-1.6-5z" />
      <Path d="M12 2v5" />
      <Path d="m21.5 9-5.3 1" />
      <Path d="m18 20.5-3.4-5.5" />
      <Path d="m6 20.5 3.4-5.5" />
      <Path d="m2.5 9 5.3 1" />
    </Svg>
  );
}

/**
 * Linhas do campo se desenhando: o desenho aparece do meio para as laterais (como o giz no
 * campo), recortado por uma janela que cresce. Mesmo enquadramento do desenho (cobre a tela).
 */
function PitchLines({ reveal }: { reveal: Animated.AnimatedInterpolation<number> | number }) {
  const theme = useTheme();
  const { width, height } = useWindowDimensions();
  const scale = Math.max(width / PITCH_VIEW.width, height / PITCH_VIEW.height);
  const w = PITCH_VIEW.width * scale;
  const h = PITCH_VIEW.height * scale;
  const stroke = theme.colors.framePattern;
  const clipWidth =
    typeof reveal === 'number'
      ? width * reveal
      : reveal.interpolate({ inputRange: [0, 1], outputRange: [0, width] });
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.center]}>
      <Animated.View style={{ width: clipWidth, height, overflow: 'hidden', alignItems: 'center' }}>
        <View style={{ width, height, alignItems: 'center', justifyContent: 'center' }}>
          <Svg
            width={w}
            height={h}
            viewBox={`0 0 ${PITCH_VIEW.width} ${PITCH_VIEW.height}`}
            fill="none"
            stroke={stroke}
            strokeWidth={theme.line.focus}
          >
            <Rect x="80" y="80" width="1280" height="740" rx="4" />
            <Line x1="720" y1="80" x2="720" y2="820" />
            <Circle cx="720" cy="450" r="150" />
            <Rect x="80" y="270" width="190" height="360" />
            <Rect x="1170" y="270" width="190" height="360" />
          </Svg>
        </View>
      </Animated.View>
    </View>
  );
}

/** Brilho azul em volta do selo (frame-glow no centro, sumindo para fora). */
function Glow() {
  const theme = useTheme();
  return (
    <Svg width={GLOW} height={GLOW}>
      <Defs>
        <RadialGradient id="abertura-brilho" cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor={theme.colors.frameGlow} />
          <Stop offset="0.62" stopColor={theme.colors.frameGlow} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Circle cx={GLOW / 2} cy={GLOW / 2} r={GLOW / 2} fill="url(#abertura-brilho)" />
    </Svg>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  centerText: { textAlign: 'center' },
  glow: { position: 'absolute', width: GLOW, height: GLOW },
  stage: { width: STAGE, height: STAGE },
  icon: { position: 'absolute', width: ICON_BOX, height: ICON_BOX },
  badge: { width: BADGE, height: BADGE },
  ring: { position: 'absolute', width: BADGE, height: BADGE },
  brand: { alignItems: 'center' },
  word: { flexDirection: 'row' },
  bar: { width: STAGE - 140, overflow: 'hidden' },
});
