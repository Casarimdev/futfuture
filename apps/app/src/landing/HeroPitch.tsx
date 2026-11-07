import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Animated, Easing, Platform, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { useReducedMotion, useTheme } from '../theme';
import { HeroStands, STANDS, type Cheer } from './HeroStands';

export type { Cheer, CheerKind } from './HeroStands';

// Campo de futebol em escala (105 × 68 m → 1050 × 680), coordenadas da ilustração.
const VIEW = { width: 1050, height: 680 };
const M = 10; // margem para o traço não cortar na borda
const MID_Y = VIEW.height / 2;
const LINES: string[] = [
  // contorno e meio-campo
  `M${M} ${M}H${VIEW.width - M}V${VIEW.height - M}H${M}Z`,
  `M${VIEW.width / 2} ${M}V${VIEW.height - M}`,
  // círculo central (r 9,15 m)
  `M${VIEW.width / 2 - 91.5} ${MID_Y}a91.5 91.5 0 1 0 183 0a91.5 91.5 0 1 0 -183 0`,
  // grandes áreas (16,5 × 40,32 m) e pequenas áreas (5,5 × 18,32 m)
  `M${M} ${MID_Y - 201.6}H${M + 165}V${MID_Y + 201.6}H${M}`,
  `M${VIEW.width - M} ${MID_Y - 201.6}H${VIEW.width - M - 165}V${MID_Y + 201.6}H${VIEW.width - M}`,
  `M${M} ${MID_Y - 91.6}H${M + 55}V${MID_Y + 91.6}H${M}`,
  `M${VIEW.width - M} ${MID_Y - 91.6}H${VIEW.width - M - 55}V${MID_Y + 91.6}H${VIEW.width - M}`,
  // meias-luas das áreas (r 9,15 m a partir da marca do pênalti, a 11 m)
  `M${M + 165} ${MID_Y - 73.1}A91.5 91.5 0 0 1 ${M + 165} ${MID_Y + 73.1}`,
  `M${VIEW.width - M - 165} ${MID_Y - 73.1}A91.5 91.5 0 0 0 ${VIEW.width - M - 165} ${MID_Y + 73.1}`,
];
const STRIPES = 12;
/** Inclinação da vista de arquibancada e distância da câmera (ilustração). */
const TILT = '56deg';
const PERSPECTIVE = 1100;

const PATH_LENGTH = { pathLength: 1 } as object;
const SIN_TILT = Math.sin((56 * Math.PI) / 180);

/**
 * Maior largura em que o campo inteiro cabe: com a perspectiva, a borda de perto aparece maior
 * (fator P / (P - d), d = metade da altura × seno da inclinação).
 */
export function pitchWidth(maxWidth: number, maxHeight: number): number {
  const ratio = VIEW.height / VIEW.width;
  const byWidth = (maxWidth * PERSPECTIVE) / (PERSPECTIVE + (ratio / 2) * maxWidth * SIN_TILT);
  // Altura vista de frente (cos 56° ≈ 0,56) com folga para a ampliação da perspectiva.
  const byHeight = maxHeight / (ratio * 0.8);
  return Math.max(0, Math.min(byWidth, byHeight, 1280));
}

/** Na web o setNativeProps do react-native-svg lê os atributos de `style` (fora dos tipos). */
function setDashOffset(path: unknown, offset: number) {
  (path as { setNativeProps: (props: object) => void } | null)?.setNativeProps({
    style: { strokeDashoffset: offset },
  });
}

/** Quanto falta desenhar de cada linha (1 = nada, 0 = inteira) num ponto da animação. */
function lineOffset(progress: number, index: number) {
  const start = (index / LINES.length) * 0.5;
  return 1 - Math.min(1, Math.max(0, (progress - start) / 0.5));
}

/**
 * Fundo do hero: um campo inteiro, centralizado, visto da arquibancada (perspectiva na web).
 * As linhas se desenham uma vez ao abrir; uma luz suave varre o gramado em loop lento, só na web
 * larga e sem "reduzir movimento" (no celular fica parado). Decorativo: fora do leitor de tela.
 */
export function HeroPitch({
  sweep,
  paused,
  stands = false,
  cheer = null,
}: {
  sweep: boolean;
  paused: boolean;
  /** Arquibancada em volta do campo (web larga). */
  stands?: boolean;
  /** Último evento para a torcida comemorar. */
  cheer?: Cheer | null;
}) {
  const theme = useTheme();
  const reducedMotion = useReducedMotion();
  const [box, setBox] = useState({ width: 0, height: 0 });
  const [draw] = useState(() => new Animated.Value(reducedMotion ? 1 : 0));
  const paths = useRef<(ComponentRef<typeof Path> | null)[]>([]);
  const [light] = useState(() => new Animated.Value(0));
  const sweeping = sweep && !paused && !reducedMotion;
  const native = Platform.OS !== 'web';

  useEffect(() => {
    if (reducedMotion) {
      draw.setValue(1);
      return;
    }
    // Traço atualizado direto no SVG (setNativeProps; na web o react-native-svg lê de `style`):
    // sem componente animado, que na web repassa props do React Native para o <path>.
    const id = draw.addListener(({ value }) => {
      paths.current.forEach((path, i) => setDashOffset(path, lineOffset(value, i)));
    });
    const animation = Animated.timing(draw, {
      toValue: 1,
      duration: theme.motion.pitchDraw,
      easing: Easing.bezier(0.6, 0, 0.2, 1),
      // strokeDashoffset é atributo do SVG: não roda no driver nativo.
      useNativeDriver: false,
    });
    animation.start();
    return () => {
      animation.stop();
      draw.removeListener(id);
    };
  }, [draw, reducedMotion, theme.motion.pitchDraw]);

  useEffect(() => {
    if (!sweeping) return;
    const loop = Animated.loop(
      Animated.timing(light, {
        toValue: 1,
        duration: theme.motion.sweep,
        easing: Easing.inOut(Easing.sin),
        useNativeDriver: native,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [light, native, sweeping, theme.motion.sweep]);

  // O campo inteiro sempre cabe: largura limitada pela tela e pela altura do hero.
  // Com a arquibancada, o campo encolhe para ela também caber inteira.
  const fit = stands
    ? {
        width: (box.width * 0.94 * VIEW.width) / (VIEW.width + STANDS.side * 2),
        height: (box.height * 0.9 * VIEW.height) / (VIEW.height + STANDS.top),
      }
    : { width: box.width * 0.94, height: box.height * 0.9 };
  const width = pitchWidth(fit.width, fit.height);
  const height = (width * VIEW.height) / VIEW.width;
  const bandWidth = width * 0.32;

  return (
    <View
      pointerEvents="none"
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      onLayout={(event: LayoutChangeEvent) => setBox(event.nativeEvent.layout)}
      style={[StyleSheet.absoluteFill, styles.center]}
    >
      {width > 0 ? (
        <View
          testID="hero-pitch"
          style={{
            width,
            height,
            // Desce um pouco quando há arquibancada em cima, para o conjunto ficar centrado.
            marginTop: stands ? (STANDS.top * width) / VIEW.width / 2 : 0,
            transform: [{ perspective: PERSPECTIVE }, { rotateX: TILT }],
          }}
        >
          <Svg width={width} height={height} viewBox={`0 0 ${VIEW.width} ${VIEW.height}`}>
            {Array.from({ length: STRIPES }, (_, i) =>
              i % 2 === 0 ? (
                <Rect
                  key={i}
                  x={M + ((VIEW.width - 2 * M) / STRIPES) * i}
                  y={M}
                  width={(VIEW.width - 2 * M) / STRIPES}
                  height={VIEW.height - 2 * M}
                  fill={theme.colors.pitchStripe}
                />
              ) : null,
            )}
            {LINES.map((d, i) => (
              <Path
                key={i}
                ref={(node) => {
                  paths.current[i] = node;
                }}
                d={d}
                fill="none"
                stroke={theme.colors.pitchLine}
                strokeWidth={theme.line.focus + 1}
                strokeLinecap="round"
                // pathLength normaliza o traço (0 a 1) na web; não está nos tipos do react-native-svg.
                {...PATH_LENGTH}
                strokeDasharray="1 1"
                strokeDashoffset={reducedMotion ? 0 : 1}
              />
            ))}
          </Svg>
          {stands ? (
            <HeroStands
              fieldWidth={width}
              cheer={cheer}
              animate={sweep && !paused && !reducedMotion}
            />
          ) : null}
          {sweep && !reducedMotion ? (
            <View style={[StyleSheet.absoluteFill, styles.clip]}>
              <Animated.View
                style={[
                  styles.band,
                  {
                    width: bandWidth,
                    transform: [
                      {
                        translateX: light.interpolate({
                          inputRange: [0, 0.5, 1],
                          outputRange: [-bandWidth, width, -bandWidth],
                        }),
                      },
                    ],
                  },
                ]}
              >
                <Svg width={bandWidth} height={height}>
                  <Defs>
                    <LinearGradient id="luz-gramado" x1="0" y1="0" x2="1" y2="0">
                      <Stop offset="0" stopColor={theme.colors.frameSweep} stopOpacity={0} />
                      <Stop offset="0.5" stopColor={theme.colors.frameSweep} />
                      <Stop offset="1" stopColor={theme.colors.frameSweep} stopOpacity={0} />
                    </LinearGradient>
                  </Defs>
                  <Rect width={bandWidth} height={height} fill="url(#luz-gramado)" />
                </Svg>
              </Animated.View>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  band: { position: 'absolute', top: 0, left: 0, bottom: 0 },
  clip: { overflow: 'hidden' },
});
