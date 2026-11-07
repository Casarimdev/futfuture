import { Fragment, useEffect, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import { Text } from '../components';
import { useReducedMotion, useTheme } from '../theme';
import { SPORTS } from './content';
import { useLandingMotion } from './motion';

// Esmaece as pontas da faixa (só a transparência da máscara; nenhuma cor aparece).
const EDGE_FADE = {
  maskImage: 'linear-gradient(90deg, transparent, black 8%, black 92%, transparent)',
  WebkitMaskImage: 'linear-gradient(90deg, transparent, black 8%, black 92%, transparent)',
} as object;

/**
 * Faixa de modalidades e categorias andando para a esquerda. Para com o mouse em cima (mais de
 * 5 s de movimento precisa de pausa) e, com "reduzir movimento", fica parada.
 */
export function SportsMarquee() {
  const theme = useTheme();
  const reducedMotion = useReducedMotion();
  const [copyWidth, setCopyWidth] = useState(0);
  const [paused, setPaused] = useState(false);
  const [offset] = useState(() => new Animated.Value(0));
  // Anda só na web larga com mouse; no celular, em tela de toque e com "reduzir movimento",
  // vira uma lista parada e centralizada.
  const moving = useLandingMotion();
  const running = moving && !paused && copyWidth > 0;

  useEffect(() => {
    if (!running) return;
    // Continua de onde parou: o tempo que falta é proporcional ao caminho que falta.
    let current = 0;
    const id = offset.addListener(({ value }) => {
      current = value;
    });
    offset.stopAnimation((value) => {
      current = value;
    });
    const remaining = 1 + current / copyWidth;
    const first = Animated.timing(offset, {
      toValue: -copyWidth,
      duration: theme.motion.marquee * remaining,
      easing: Easing.linear,
      useNativeDriver: Platform.OS !== 'web',
    });
    const loop = Animated.loop(
      Animated.timing(offset, {
        toValue: -copyWidth,
        duration: theme.motion.marquee,
        easing: Easing.linear,
        useNativeDriver: Platform.OS !== 'web',
      }),
    );
    let stopped = false;
    first.start(({ finished }) => {
      if (finished && !stopped) {
        offset.setValue(0);
        loop.start();
      }
    });
    return () => {
      stopped = true;
      first.stop();
      loop.stop();
      offset.removeListener(id);
    };
  }, [copyWidth, offset, running, theme.motion.marquee]);

  useEffect(() => {
    if (reducedMotion) offset.setValue(0);
  }, [offset, reducedMotion]);

  const gap = theme.space[10] + theme.space[2];
  const copy = (measure: boolean) => (
    <View
      style={[styles.row, { gap, paddingRight: gap }]}
      onLayout={measure ? (e) => setCopyWidth(e.nativeEvent.layout.width) : undefined}
      importantForAccessibility={measure ? 'auto' : 'no-hide-descendants'}
      accessibilityElementsHidden={!measure}
      aria-hidden={!measure}
    >
      {SPORTS.map((sport) => (
        <Fragment key={sport}>
          <Text variant="displayMarquee" color="onFrameMuted" style={styles.upper}>
            {sport}
          </Text>
          <Text variant="displayMarquee" color="brandBright" aria-hidden>
            ·
          </Text>
        </Fragment>
      ))}
    </View>
  );

  return (
    <View
      role="region"
      aria-label="Modalidades e categorias"
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      style={{
        backgroundColor: theme.colors.frame,
        paddingVertical: theme.space[5] + theme.space[1] / 2,
      }}
    >
      {moving ? (
        // A máscara fica por dentro do fundo escuro: as pontas somem no frame, não no branco.
        <View style={[styles.clip, EDGE_FADE]}>
          <Animated.View style={[styles.row, { transform: [{ translateX: offset }] }]}>
            {copy(true)}
            {copy(false)}
          </Animated.View>
        </View>
      ) : (
        <View
          style={[
            styles.still,
            {
              columnGap: theme.space[4],
              rowGap: theme.space[2],
              paddingHorizontal: theme.space[4],
            },
          ]}
        >
          {SPORTS.map((sport) => (
            <Text key={sport} variant="displayMarquee" color="onFrameMuted" style={styles.upper}>
              {sport}
            </Text>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', flexShrink: 0 },
  upper: { textTransform: 'uppercase' },
  still: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' },
});
