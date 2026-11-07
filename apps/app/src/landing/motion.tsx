import {
  Children,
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
  View,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useReducedMotion, useTheme } from '../theme';

const native = Platform.OS !== 'web';

/** Distância que o bloco sobe ao aparecer (28 no desenho). */
const REVEAL_OFFSET = 28;

const Revealed = createContext(true);

/** Se o bloco em volta já apareceu na tela (para animações que começam junto, ex.: as barras). */
export function useRevealed() {
  return useContext(Revealed);
}

/**
 * Bloco que sobe e aparece uma vez, quando entra na tela (só na web, com IntersectionObserver).
 * Com "reduzir movimento", sem IntersectionObserver ou fora da web, já começa visível: nada fica
 * escondido.
 */
export function Reveal({
  children,
  style,
  delay = 0,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  delay?: number;
}) {
  const theme = useTheme();
  const reducedMotion = useReducedMotion();
  const canObserve =
    Platform.OS === 'web' && typeof window !== 'undefined' && 'IntersectionObserver' in window;
  const animate = canObserve && !reducedMotion;
  const ref = useRef<ComponentRef<typeof View>>(null);
  const [seen, setSeen] = useState(false);
  const visible = !animate || seen;
  const [progress] = useState(() => new Animated.Value(animate ? 0 : 1));

  useEffect(() => {
    if (!animate) {
      progress.setValue(1);
      return;
    }
    // No react-native-web, a ref da View é o elemento do DOM.
    const element = ref.current as unknown as Element | null;
    if (!element) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect();
          setSeen(true);
          Animated.timing(progress, {
            toValue: 1,
            duration: theme.motion.reveal,
            delay,
            easing: Easing.bezier(0.2, 0.8, 0.2, 1),
            useNativeDriver: native,
          }).start();
        }
      },
      { rootMargin: '0px 0px -10% 0px' },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [animate, delay, progress, theme.motion.reveal]);

  return (
    <Revealed.Provider value={visible}>
      <Animated.View
        ref={ref}
        style={[
          style,
          animate && {
            opacity: progress,
            transform: [
              {
                translateY: progress.interpolate({
                  inputRange: [0, 1],
                  outputRange: [REVEAL_OFFSET, 0],
                }),
              },
            ],
          },
        ]}
      >
        {children}
      </Animated.View>
    </Revealed.Provider>
  );
}

/**
 * Valor que vai de 0 a 1 e volta, em loop (flutuar, piscar). Com "reduzir movimento" ou
 * `paused`, fica parado em 0.
 */
export function useLoopValue(duration: number, { delay = 0, paused = false } = {}) {
  const reducedMotion = useReducedMotion();
  const [value] = useState(() => new Animated.Value(0));
  const running = !reducedMotion && !paused;
  useEffect(() => {
    if (!running) {
      value.setValue(0);
      return;
    }
    const half = duration / 2;
    const ease = Easing.inOut(Easing.sin);
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(value, {
          toValue: 1,
          duration: half,
          easing: ease,
          useNativeDriver: native,
        }),
        Animated.timing(value, {
          toValue: 0,
          duration: half,
          easing: ease,
          useNativeDriver: native,
        }),
      ]),
    );
    const timer = setTimeout(() => loop.start(), delay);
    return () => {
      clearTimeout(timer);
      loop.stop();
    };
  }, [delay, duration, running, value]);
  return value;
}

/** Flutuação vertical lenta (10px), como o celular e os cartões do hero. */
export function Float({
  children,
  delay = 0,
  paused = false,
  style,
}: {
  children: ReactNode;
  delay?: number;
  /** Parado (pausa do hero, celular ou tela de toque). */
  paused?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  const value = useLoopValue(theme.motion.float, { delay, paused });
  return (
    <Animated.View
      style={[
        style,
        {
          transform: [
            {
              translateY: value.interpolate({
                inputRange: [0, 1],
                outputRange: [0, -(theme.space[2] + theme.space[1] / 2)],
              }),
            },
          ],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

/**
 * Mouse ou trackpad (web): só aí entram a inclinação do celular e o brilho que segue o cursor.
 * Em tela de toque e no app, falso.
 */
export function useFinePointer(): boolean {
  const [fine] = useState(
    () =>
      Platform.OS === 'web' &&
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(hover: hover) and (pointer: fine)').matches,
  );
  return fine;
}

/** Intervalo entre os itens de um grupo que aparece em sequência. */
export const STAGGER = 90;

/**
 * Grupo que aparece em sequência ao entrar na tela (rótulo, título, texto...): cada filho sobe
 * um pouco depois do anterior. Com "reduzir movimento", tudo já visível.
 */
export function RevealGroup({
  children,
  style,
  start = 0,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Atraso do primeiro item (ms). */
  start?: number;
}) {
  return (
    <View style={style}>
      {Children.toArray(children).map((child, index) => (
        <Reveal key={index} delay={start + index * STAGGER}>
          {child}
        </Reveal>
      ))}
    </View>
  );
}

/**
 * Movimento contínuo (loops) na landing: só na web larga, com mouse e sem "reduzir movimento".
 * No celular e em tela de toque, tudo parado (leve num Android simples).
 */
export function useLandingMotion(): boolean {
  const reducedMotion = useReducedMotion();
  const finePointer = useFinePointer();
  const { width } = useWindowDimensions();
  const theme = useTheme();
  return width >= theme.size.landingWide && finePointer && !reducedMotion;
}
