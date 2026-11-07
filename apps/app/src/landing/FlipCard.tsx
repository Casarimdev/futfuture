import { ArrowRight, CheckCircle2, type LucideIcon } from 'lucide-react-native';
import { useEffect, useState, type ReactNode } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../components';
import { cardStyle } from '../components/Card';
import { focusRing, useFocusVisible, useReducedMotion, useTheme, type ColorName } from '../theme';
import { FEATURES, PROBLEM } from './content';
import { cardPadding } from './layout';
import { useFinePointer } from './motion';

const native = Platform.OS !== 'web';
/** Distância da câmera na virada da placa (ilustração). */
const FLIP_PERSPECTIVE = 900;

interface Problem {
  title: string;
  text: string;
  answer: { title: string; text: string; soon: boolean };
}

/**
 * Cartão do problema que vira como placa de placar: na frente, a dor do dono; no verso (escuro,
 * na moldura), a resposta do FUTFuture. Vira com o mouse em cima (web com mouse) ou com toque,
 * clique e Enter. Com "reduzir movimento", troca sem girar.
 */
export function FlipCard({
  problem,
  icon,
}: {
  problem: Problem;
  /** Quadro do ícone da frente (já com a cor do tom). */
  icon: ReactNode;
}) {
  const theme = useTheme();
  const reducedMotion = useReducedMotion();
  const finePointer = useFinePointer();
  const { focusVisible, onFocus, onBlur } = useFocusVisible();
  const [pinned, setPinned] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [heights, setHeights] = useState({ front: 0, back: 0 });
  const flipped = pinned || hovered;
  const [turn] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (reducedMotion) {
      turn.setValue(flipped ? 1 : 0);
      return;
    }
    const animation = Animated.timing(turn, {
      toValue: flipped ? 1 : 0,
      duration: theme.motion.chipIn * 2,
      easing: Easing.inOut(Easing.cubic),
      useNativeDriver: native,
    });
    animation.start();
    return () => animation.stop();
  }, [flipped, reducedMotion, theme.motion.chipIn, turn]);

  // Placa de placar: a frente gira para cima até sumir na metade, o verso entra de baixo.
  const front = {
    opacity: turn.interpolate({ inputRange: [0, 0.49, 0.5, 1], outputRange: [1, 1, 0, 0] }),
    transform: [
      { perspective: FLIP_PERSPECTIVE },
      {
        rotateX: turn.interpolate({
          inputRange: [0, 0.5, 1],
          outputRange: ['0deg', '90deg', '90deg'],
        }),
      },
    ],
  };
  const back = {
    opacity: turn.interpolate({ inputRange: [0, 0.5, 0.51, 1], outputRange: [0, 0, 1, 1] }),
    transform: [
      { perspective: FLIP_PERSPECTIVE },
      {
        rotateX: turn.interpolate({
          inputRange: [0, 0.5, 1],
          outputRange: ['-90deg', '-90deg', '0deg'],
        }),
      },
    ],
  };
  const minHeight = Math.max(heights.front, heights.back) || undefined;
  // `aria-pressed` é lido pelo react-native-web; não está nos tipos do RN.
  const pressed = { 'aria-pressed': flipped } as object;
  const padding = cardPadding(theme);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${problem.title}. ${flipped ? 'Mostrando a solução' : 'Ver a solução'}`}
      {...pressed}
      onPress={() => setPinned((p) => !p)}
      onHoverIn={finePointer ? () => setHovered(true) : undefined}
      onHoverOut={finePointer ? () => setHovered(false) : undefined}
      onFocus={onFocus}
      onBlur={onBlur}
      testID={`flip-${problem.title}`}
      style={[
        cardStyle(theme, hovered, reducedMotion),
        styles.fill,
        { borderRadius: theme.radius.xl, padding: 0, gap: 0, minHeight, overflow: 'hidden' },
        focusRing(theme, focusVisible),
      ]}
    >
      <Animated.View
        aria-hidden={flipped}
        onLayout={(e) => {
          const h = e.nativeEvent.layout.height;
          setHeights((x) => (x.front === h ? x : { ...x, front: h }));
        }}
        style={[{ padding, gap: theme.space[3] + theme.space[1] / 2 }, front]}
      >
        {icon}
        {/* Dentro de um botão, o título é só texto (o leitor de tela lê o rótulo do botão). */}
        <Text variant="title">{problem.title}</Text>
        <Text color="inkMuted">{problem.text}</Text>
        <View style={[styles.row, { gap: theme.space[1] }]}>
          <Text variant="label" color="brand">
            {PROBLEM.flipHint}
          </Text>
          <ArrowRight
            aria-hidden
            color={theme.colors.brand}
            size={theme.space[4]}
            strokeWidth={theme.line.icon}
          />
        </View>
      </Animated.View>
      <Animated.View
        aria-hidden={!flipped}
        onLayout={(e) => {
          const h = e.nativeEvent.layout.height;
          setHeights((x) => (x.back === h ? x : { ...x, back: h }));
        }}
        style={[
          styles.back,
          {
            padding,
            gap: theme.space[3],
            minHeight,
            backgroundColor: theme.colors.frame,
            borderRadius: theme.radius.xl,
          },
          back,
        ]}
      >
        <View style={[styles.row, styles.between]}>
          <Text variant="landingEyebrow" color="frameAccent">
            {PROBLEM.answerLabel}
          </Text>
          {problem.answer.soon ? <SoonOnFrame /> : null}
        </View>
        <View style={[styles.row, { gap: theme.space[2] }]}>
          <AnswerIcon Icon={CheckCircle2} color="frameSuccess" />
          <Text variant="title" color="onFrame" style={styles.shrink}>
            {problem.answer.title}
          </Text>
        </View>
        <Text color="onFrameMuted">{problem.answer.text}</Text>
      </Animated.View>
    </Pressable>
  );
}

function AnswerIcon({ Icon, color }: { Icon: LucideIcon; color: ColorName }) {
  const theme = useTheme();
  return (
    <Icon
      aria-hidden
      color={theme.colors[color]}
      size={theme.space[6]}
      strokeWidth={theme.line.icon}
    />
  );
}

function SoonOnFrame() {
  const theme = useTheme();
  return (
    <View
      style={{
        paddingVertical: theme.space[1] / 2,
        paddingHorizontal: theme.space[2],
        borderRadius: theme.radius.pill,
        backgroundColor: theme.colors.frameAccentTint,
      }}
    >
      <Text variant="micro" color="frameAccent" style={styles.upper}>
        {FEATURES.soon}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  between: { justifyContent: 'space-between' },
  shrink: { flexShrink: 1 },
  upper: { textTransform: 'uppercase' },
  back: { position: 'absolute', top: 0, left: 0, right: 0 },
});
