import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Platform, StyleSheet, View, useWindowDimensions, type ViewStyle } from 'react-native';
import { Text } from '../components';
import { useTheme, webTransition } from '../theme';
import { HOW_IT_WORKS } from './content';
import { headerHeight } from './LandingHeader';
import {
  Eyebrow,
  Heading,
  SectionTitle,
  Wrap,
  sectionGap,
  sectionSpace,
  useLandingLayout,
} from './layout';
import { DemoPhone, StepScreen } from './DemoScreens';
import { Reveal, RevealGroup } from './motion';
import { Scoreboard } from './Scoreboard';

/** Quanto cada passo ocupa na rolagem do computador (fração da altura da janela). */
const STEP_SCREEN = 0.5;

/**
 * "Como funciona" contado com a rolagem: no computador, o celular fica fixo ao lado enquanto os
 * 3 passos passam, e a tela dele muda a cada passo. No celular (e fora da web), cada
 * passo mostra a sua tela logo abaixo, sem fixar.
 */
export function HowItWorks() {
  const theme = useTheme();
  const { wide, narrow } = useLandingLayout();
  const { height } = useWindowDimensions();
  const [active, setActive] = useState(0);
  const steps = useRef<(ComponentRef<typeof View> | null)[]>([]);
  const canTrack = Platform.OS === 'web' && typeof document !== 'undefined';
  const scrolly = wide && canTrack;

  useEffect(() => {
    if (!scrolly) return;
    // O passo da vez é o último cujo topo já passou do meio da tela. Lido a cada rolagem (uma vez
    // por quadro), pelas posições: não perde a troca quando a rolagem pula rápido.
    let frame = 0;
    const update = () => {
      frame = 0;
      const middle = window.innerHeight / 2;
      let current = 0;
      steps.current.forEach((step, index) => {
        const element = step as unknown as HTMLElement | null;
        if (element && element.getBoundingClientRect().top <= middle) current = index;
      });
      setActive(current);
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };
    // A rolagem é a do ScrollView (uma div): `scroll` não sobe, então escuta na captura.
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    update();
    return () => {
      document.removeEventListener('scroll', onScroll, { capture: true });
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [scrolly]);

  // `position: sticky` é do react-native-web (não está nos tipos do RN).
  const sticky = {
    position: 'sticky',
    top: headerHeight(theme.size.touch, theme.space[1]) + theme.space[8],
  } as unknown as ViewStyle;

  return (
    <Wrap style={{ paddingVertical: sectionSpace(theme, narrow), gap: sectionGap(theme) }}>
      <RevealGroup style={{ gap: theme.space[4], maxWidth: theme.size.formMax }}>
        <Eyebrow>{HOW_IT_WORKS.eyebrow}</Eyebrow>
        <SectionTitle>{HOW_IT_WORKS.title}</SectionTitle>
      </RevealGroup>

      {scrolly ? (
        <View style={[styles.row, { gap: theme.space[16] }]}>
          <View style={styles.fill}>
            {HOW_IT_WORKS.steps.map((step, index) => (
              <View
                key={step.number}
                ref={(node) => {
                  steps.current[index] = node;
                }}
                style={[styles.stepSlot, { minHeight: Math.max(height * STEP_SCREEN, 380) }]}
              >
                <Step index={index} dimmed={index !== active} />
              </View>
            ))}
          </View>
          <View style={[styles.phoneColumn, sticky]} testID="how-phone">
            <DemoPhone>
              <StepScreen index={active} />
            </DemoPhone>
          </View>
        </View>
      ) : (
        <View style={{ gap: theme.space[16] }}>
          {HOW_IT_WORKS.steps.map((step, index) => (
            <Reveal key={step.number} style={{ gap: theme.space[8] }}>
              <Step index={index} dimmed={false} />
              <View style={styles.center}>
                <DemoPhone>
                  <StepScreen index={index} />
                </DemoPhone>
              </View>
            </Reveal>
          ))}
        </View>
      )}

      <Scoreboard />
    </Wrap>
  );
}

function Step({ index, dimmed }: { index: number; dimmed: boolean }) {
  const theme = useTheme();
  const step = HOW_IT_WORKS.steps[index];
  if (!step) return null;
  return (
    <View
      style={[
        { gap: theme.space[4], maxWidth: theme.size.contentMax, opacity: dimmed ? 0.6 : 1 },
        webTransition('opacity', theme.motion.reveal / 2),
      ]}
    >
      <Text variant="displayStep" color="brand" aria-hidden>
        {step.number}
      </Text>
      <Heading
        level={3}
        variant="landingTitleLg"
        accessibilityLabel={`Passo ${index + 1}: ${step.title}`}
      >
        {step.title}
      </Heading>
      <Text variant="landingLead" color="inkMuted">
        {step.text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  between: { justifyContent: 'space-between' },
  center: { alignItems: 'center', justifyContent: 'center' },
  fill: { flex: 1 },
  shrink: { flexShrink: 1 },
  stepSlot: { justifyContent: 'center' },
  phoneColumn: { alignSelf: 'flex-start' },
});
