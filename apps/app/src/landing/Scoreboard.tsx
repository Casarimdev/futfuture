import { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { PulseDot, Text } from '../components';
import { useReducedMotion, useTheme } from '../theme';
import { HOW_IT_WORKS } from './content';
import { useLandingLayout } from './layout';
import { Reveal, useLandingMotion, useRevealed } from './motion';

/** Número que a contagem mostra num ponto da animação (0 a 1), arredondado. */
export function countAt(from: number, to: number, progress: number): number {
  return Math.round(from + (to - from) * Math.min(1, Math.max(0, progress)));
}

/**
 * Placar de estádio com os números do produto: painel escuro, números grandes em Barlow e
 * divisórias como num placar. Contam até o valor quando aparecem (o 0 conta de trás para frente);
 * com "reduzir movimento", já aparecem no valor final. O leitor de tela ouve o valor final.
 */
export function Scoreboard() {
  const theme = useTheme();
  const { wide, narrow } = useLandingLayout();
  const moving = useLandingMotion();
  return (
    <Reveal
      style={{
        borderRadius: theme.radius.xxl,
        backgroundColor: theme.colors.frame,
        borderWidth: theme.line.border,
        borderColor: theme.colors.frameDivider,
        boxShadow: theme.shadow.device,
        overflow: 'hidden',
      }}
    >
      <View
        style={[
          styles.strip,
          {
            gap: theme.space[2],
            paddingVertical: theme.space[3],
            paddingHorizontal: theme.space[6],
            borderBottomWidth: theme.line.border,
            borderBottomColor: theme.colors.frameDivider,
            backgroundColor: theme.colors.frameRaised,
          },
        ]}
      >
        <PulseDot still={!moving} />
        <Text variant="landingEyebrow" color="frameAccent">
          {HOW_IT_WORKS.scoreboardLabel}
        </Text>
      </View>
      <View style={{ flexDirection: wide ? 'row' : 'column' }}>
        {HOW_IT_WORKS.facts.map((fact, index) => (
          <View
            key={fact.text}
            accessible
            accessibilityLabel={`${fact.a11y} ${fact.text}`}
            style={[
              styles.cell,
              {
                paddingVertical: narrow ? theme.space[6] : theme.space[10],
                paddingHorizontal: narrow ? theme.space[6] : theme.space[8],
                gap: theme.space[2],
              },
              index > 0 &&
                (wide
                  ? {
                      borderLeftWidth: theme.line.border,
                      borderLeftColor: theme.colors.frameDivider,
                    }
                  : {
                      borderTopWidth: theme.line.border,
                      borderTopColor: theme.colors.frameDivider,
                    }),
            ]}
          >
            <CountUp from={fact.from} to={fact.value} unit={fact.unit} delay={index * 150} />
            <Text variant="landingLead" color="onFrameMuted">
              {fact.text}
            </Text>
          </View>
        ))}
      </View>
    </Reveal>
  );
}

function CountUp({
  from,
  to,
  unit,
  delay,
}: {
  from: number;
  to: number;
  unit: string;
  delay: number;
}) {
  const theme = useTheme();
  const { narrow } = useLandingLayout();
  const reducedMotion = useReducedMotion();
  const revealed = useRevealed();
  const [shown, setShown] = useState(reducedMotion ? to : from);
  const [progress] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (reducedMotion || !revealed) return;
    const id = progress.addListener(({ value }) => setShown(countAt(from, to, value)));
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: theme.motion.reveal,
      delay,
      // Desacelera no fim, como um placar que assenta no número.
      easing: Easing.bezier(0.22, 1, 0.36, 1),
      useNativeDriver: false,
    });
    animation.start();
    return () => {
      animation.stop();
      progress.removeListener(id);
    };
  }, [delay, from, progress, reducedMotion, revealed, theme.motion.reveal, to]);

  const value = reducedMotion ? to : shown;
  const big = narrow ? 'displayScoreboardSm' : 'displayScoreboard';
  return (
    <View style={[styles.number, { gap: theme.space[1] + theme.space[1] / 2 }]} aria-hidden>
      <Text variant={big} color="onFrame" tabular>
        {value}
      </Text>
      {unit ? (
        <Text variant={narrow ? 'displayLg' : 'displayXl'} color="frameAccent">
          {unit}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { flexDirection: 'row', alignItems: 'center' },
  cell: { flex: 1 },
  number: { flexDirection: 'row', alignItems: 'baseline' },
});
