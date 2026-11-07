import { Check, Flame } from 'lucide-react-native';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  Animated,
  Easing,
  Platform,
  StyleSheet,
  View,
  type GestureResponderEvent,
} from 'react-native';
import { Text } from '../components';
import { useReducedMotion, useTheme } from '../theme';
import { AttendanceDemo, DEVICE } from './AttendanceDemo';
import type { CheerKind } from './HeroPitch';
import { DEMO_ATTENDANCE, HERO_STREAK, HERO_TOAST } from './content';
import { Float } from './motion';

// Medidas da composição do hero (ilustração): altura da área do celular no computador, largura
// do cartão da sequência, inclinação máxima do celular e quanto os cartões se deslocam com ela.
const STAGE_MIN_HEIGHT = 640;
const STREAK_CARD_WIDTH = 230;
const MAX_TILT = 6;
const PARALLAX = 12;
const PERSPECTIVE = 1200;

const native = Platform.OS !== 'web';

interface HeroStageProps {
  /** Loops do hero (flutuar, aviso do Pix) rodando: web larga, com mouse, sem pausa. */
  looping: boolean;
  /** Celular inclina com o mouse (web larga, com mouse, sem "reduzir movimento"). */
  tilt: boolean;
  wide: boolean;
  narrow: boolean;
  /** Algo para a torcida comemorar: falta marcada, chamada salva, Pix recebido. */
  onCheer: (kind: CheerKind) => void;
}

/**
 * O celular da chamada com os cartões em volta. Com o mouse, o celular inclina até 6° na direção
 * do cursor e os cartões andam um pouco ao contrário (profundidade). Só transform.
 */
export function HeroStage({ looping, tilt, wide, narrow, onCheer }: HeroStageProps) {
  const theme = useTheme();
  const stage = useRef<ComponentRef<typeof View>>(null);
  const [rx] = useState(() => new Animated.Value(0));
  const [ry] = useState(() => new Animated.Value(0));

  function aim(x: number, y: number, duration: number) {
    Animated.parallel([
      Animated.timing(rx, {
        toValue: -y * MAX_TILT,
        duration,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: native,
      }),
      Animated.timing(ry, {
        toValue: x * MAX_TILT,
        duration,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: native,
      }),
    ]).start();
  }

  function onPointerMove(event: GestureResponderEvent | { nativeEvent: object }) {
    if (!tilt) return;
    // No react-native-web, a ref é o elemento do DOM e o evento traz clientX/clientY.
    const element = stage.current as unknown as HTMLElement | null;
    const pointer = event.nativeEvent as { clientX?: number; clientY?: number };
    if (!element || pointer.clientX === undefined || pointer.clientY === undefined) return;
    const rect = element.getBoundingClientRect();
    const x = ((pointer.clientX - rect.left) / rect.width) * 2 - 1;
    const y = ((pointer.clientY - rect.top) / rect.height) * 2 - 1;
    aim(Math.max(-1, Math.min(1, x)), Math.max(-1, Math.min(1, y)), theme.motion.hover);
  }

  const deg = (value: Animated.Value) =>
    value.interpolate({ inputRange: [-MAX_TILT, MAX_TILT], outputRange: ['-6deg', '6deg'] });
  const shift = (value: Animated.Value, amount: number) =>
    value.interpolate({ inputRange: [-MAX_TILT, MAX_TILT], outputRange: [amount, -amount] });

  return (
    <View
      ref={stage}
      onPointerMove={tilt ? onPointerMove : undefined}
      onPointerLeave={tilt ? () => aim(0, 0, theme.motion.reveal / 2) : undefined}
      style={{
        flex: wide ? 0.95 : undefined,
        alignItems: 'center',
        minHeight: wide ? STAGE_MIN_HEIGHT : undefined,
        paddingTop: theme.space[10] + theme.space[2],
        paddingBottom: theme.space[8],
      }}
    >
      <Float paused={!looping} style={styles.device}>
        <Animated.View
          style={{
            transform: [{ perspective: PERSPECTIVE }, { rotateX: deg(rx) }, { rotateY: deg(ry) }],
          }}
        >
          <AttendanceDemo onMark={() => onCheer('mark')} onSave={() => onCheer('save')} />
        </Animated.View>
      </Float>
      <Animated.View
        style={[
          styles.toastSpot,
          {
            transform: [
              { translateX: shift(ry, PARALLAX) },
              { translateY: shift(rx, -PARALLAX / 2) },
            ],
          },
        ]}
      >
        <PixToast looping={looping} onEnter={() => onCheer('pix')} />
      </Animated.View>
      {narrow ? (
        // No celular, o cartão vai para baixo do aparelho (por cima, cobria a última linha e o
        // botão "Salvar chamada").
        <View style={{ marginTop: theme.space[6], alignSelf: 'stretch', alignItems: 'center' }}>
          <StreakCard />
        </View>
      ) : (
        <Float
          paused={!looping}
          delay={theme.motion.float / 3}
          style={[
            styles.streakSpot,
            { bottom: theme.space[16] + theme.space[1] + theme.space[1] / 2 },
            { right: -theme.space[2] },
          ]}
        >
          <Animated.View
            style={{
              transform: [
                { translateX: shift(ry, PARALLAX * 1.6) },
                { translateY: shift(rx, -PARALLAX) },
              ],
            }}
          >
            <StreakCard />
          </Animated.View>
        </Float>
      )}
      <Text
        variant="caption"
        color="onFrameSubtle"
        style={[styles.tryIt, { bottom: 0 }]}
        numberOfLines={1}
      >
        {DEMO_ATTENDANCE.tryIt}
      </Text>
    </View>
  );
}

/**
 * Aviso "Pix recebido" que entra, fica e sai em loop (9 s). Parado e visível sem o loop
 * (celular, toque, pausa ou "reduzir movimento").
 */
function PixToast({ looping, onEnter }: { looping: boolean; onEnter: () => void }) {
  const theme = useTheme();
  const reducedMotion = useReducedMotion();
  const [shown] = useState(() => new Animated.Value(1));
  const running = looping && !reducedMotion;
  // O aviso de entrada fica numa ref: trocar a função do pai não reinicia o loop.
  const onEnterRef = useRef(onEnter);
  useEffect(() => {
    onEnterRef.current = onEnter;
  }, [onEnter]);

  useEffect(() => {
    if (!running) {
      shown.setValue(1);
      return;
    }
    // Entra aos 8%, fica até 62%, sai até 70% (como o desenho).
    const total = theme.motion.toast;
    const ease = Easing.out(Easing.cubic);
    shown.setValue(0);
    // Cada vez que o aviso entra (passa da metade subindo), a torcida comemora.
    let last = 0;
    const id = shown.addListener(({ value }) => {
      if (last < 0.5 && value >= 0.5) onEnterRef.current();
      last = value;
    });
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(total * 0.08),
        Animated.timing(shown, {
          toValue: 1,
          duration: total * 0.06,
          easing: ease,
          useNativeDriver: native,
        }),
        Animated.delay(total * 0.48),
        Animated.timing(shown, {
          toValue: 0,
          duration: total * 0.08,
          easing: ease,
          useNativeDriver: native,
        }),
        Animated.delay(total * 0.3),
      ]),
    );
    loop.start();
    return () => {
      loop.stop();
      shown.removeListener(id);
      shown.setValue(1);
    };
  }, [running, shown, theme.motion.toast]);

  return (
    <Animated.View
      testID="pix-toast"
      style={[
        styles.row,
        {
          gap: theme.space[3],
          paddingVertical: theme.space[3],
          paddingHorizontal: theme.space[4],
          borderRadius: theme.radius.lg,
          backgroundColor: theme.colors.surfaceRaised,
          boxShadow: theme.shadow.float,
          opacity: shown,
          transform: [
            {
              translateY: shown.interpolate({
                inputRange: [0, 1],
                outputRange: [theme.space[4], 0],
              }),
            },
            { scale: shown.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) },
          ],
        },
      ]}
    >
      <View
        style={[
          styles.center,
          {
            width: theme.size.touch - theme.space[1] - theme.space[1] / 2,
            height: theme.size.touch - theme.space[1] - theme.space[1] / 2,
            borderRadius: theme.radius.md,
            backgroundColor: theme.colors.successTint,
          },
        ]}
      >
        <Check
          aria-hidden
          color={theme.colors.success}
          size={theme.space[5]}
          strokeWidth={theme.line.icon + 1}
        />
      </View>
      <View>
        <Text variant="label" bold>
          {HERO_TOAST.title}
        </Text>
        <Text variant="caption" color="inkMuted">
          {HERO_TOAST.detail}
        </Text>
      </View>
    </Animated.View>
  );
}

function StreakCard() {
  const theme = useTheme();
  return (
    <View
      style={{
        width: STREAK_CARD_WIDTH,
        padding: theme.space[4],
        borderRadius: theme.radius.lg + theme.space[1] / 2,
        backgroundColor: theme.colors.surfaceRaised,
        boxShadow: theme.shadow.float,
        gap: theme.space[1] + theme.space[1] / 2,
      }}
    >
      <Text variant="caption" bold color="inkMuted">
        {HERO_STREAK.title}
      </Text>
      <View style={[styles.row, { gap: theme.space[2] }]}>
        <Flame
          aria-hidden
          color={theme.colors.streak}
          fill={theme.colors.streak}
          size={theme.space[6] + theme.space[1]}
          strokeWidth={theme.line.icon - 0.5}
        />
        <Text variant="displayLg" color="streakText">
          {HERO_STREAK.count} treinos
        </Text>
      </View>
      <Text variant="caption" color="inkMuted">
        {HERO_STREAK.detail}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  center: { alignItems: 'center', justifyContent: 'center' },
  device: { zIndex: 2, maxWidth: DEVICE.width },
  toastSpot: { position: 'absolute', top: 0, left: 0, zIndex: 3 },
  streakSpot: { position: 'absolute', zIndex: 3 },
  tryIt: { position: 'absolute', alignSelf: 'center' },
});
