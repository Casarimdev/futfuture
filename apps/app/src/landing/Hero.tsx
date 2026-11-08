import { ArrowRight, Check, Pause, Play } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button, PulseDot, Text } from '../components';
import { focusRing, useFocusVisible, useReducedMotion, useTheme, webTransition } from '../theme';
import { HERO } from './content';
import { HeroPitch, type Cheer, type CheerKind } from './HeroPitch';
import { HeroStage } from './HeroStage';
import { Heading, Wrap, useLandingLayout } from './layout';
import { useFinePointer } from './motion';

interface HeroProps {
  onPrimary: () => void;
  onSecondary: () => void;
}

export function Hero({ onPrimary, onSecondary }: HeroProps) {
  const theme = useTheme();
  const { wide, narrow } = useLandingLayout();
  const reducedMotion = useReducedMotion();
  const finePointer = useFinePointer();
  // Movimento só na web larga com mouse: no celular e em tela de toque, tudo parado (leve num
  // Android simples). Mais de 5 s de movimento pede pausa: o botão no canto do hero.
  const canMove = wide && finePointer && !reducedMotion;
  const [paused, setPaused] = useState(false);
  const looping = canMove && !paused;
  // O que a torcida da arquibancada comemora (cada evento novo dispara uma reação).
  const [cheer, setCheer] = useState<Cheer | null>(null);
  const onCheer = (kind: CheerKind) => setCheer((c) => ({ kind, id: (c?.id ?? 0) + 1 }));
  return (
    <View
      style={{
        backgroundColor: theme.colors.frame,
        overflow: 'hidden',
        borderBottomWidth: theme.line.border,
        borderBottomColor: theme.colors.frameDivider,
      }}
    >
      <HeroPitch sweep={canMove} paused={paused} stands={wide} cheer={cheer} />
      <Wrap
        style={{
          flexDirection: wide ? 'row' : 'column',
          alignItems: wide ? 'center' : 'stretch',
          gap: wide ? theme.space[10] + theme.space[4] : theme.space[10],
          paddingTop: narrow ? theme.space[8] : theme.space[10] + theme.space[4],
          paddingBottom: narrow ? theme.space[16] : theme.space[16] * 2 - theme.space[2],
        }}
      >
        <View style={{ flex: wide ? 1.05 : undefined, gap: theme.space[6] + theme.space[1] }}>
          <View
            style={[
              styles.pill,
              {
                gap: theme.space[2] + theme.space[1] / 2,
                paddingVertical: theme.space[2],
                paddingHorizontal: theme.space[3] + theme.space[1] / 2,
                borderRadius: theme.radius.pill,
                borderWidth: theme.line.border,
                borderColor: theme.colors.frameLine,
                backgroundColor: theme.colors.frameRaised,
              },
            ]}
          >
            <PulseDot still={!canMove} />
            <Text variant="label" color="frameAccent">
              {HERO.pill}
            </Text>
          </View>
          <Heading level={1} variant={narrow ? 'landingHeroSm' : 'landingHero'} color="onFrame">
            {HERO.title}{' '}
            <Text variant={narrow ? 'landingHeroSm' : 'landingHero'} color="frameAccent">
              {HERO.titleAccent}
            </Text>
          </Heading>
          <Text variant="landingLead" color="onFrameMuted">
            {HERO.lead}
          </Text>
          <View
            style={[
              narrow ? styles.column : styles.wrapRow,
              { gap: theme.space[3] + theme.space[1] / 2 },
            ]}
          >
            <Button
              label={HERO.primary}
              variant="primaryOnFrame"
              size="large"
              IconEnd={ArrowRight}
              onPress={onPrimary}
            />
            <Button
              label={HERO.secondary}
              variant="ghostOnFrame"
              size="large"
              onPress={onSecondary}
            />
          </View>
          <View
            role="list"
            style={[
              styles.wrapRow,
              { rowGap: theme.space[2] + theme.space[1] / 2, columnGap: theme.space[5] },
            ]}
          >
            {HERO.checks.map((item) => (
              <View key={item} role="listitem" style={[styles.row, { gap: theme.space[2] }]}>
                <Check
                  aria-hidden
                  color={theme.colors.frameSuccess}
                  size={theme.space[4]}
                  strokeWidth={theme.line.icon + 1}
                />
                <Text variant="label" color="onFrameMuted">
                  {item}
                </Text>
              </View>
            ))}
          </View>
        </View>

        <HeroStage looping={looping} tilt={canMove} wide={wide} narrow={narrow} onCheer={onCheer} />
      </Wrap>
      {canMove ? <PauseButton paused={paused} onToggle={() => setPaused((p) => !p)} /> : null}
    </View>
  );
}

/** Pausa e retoma as animações do hero (campo, celular flutuando, aviso do Pix). */
function PauseButton({ paused, onToggle }: { paused: boolean; onToggle: () => void }) {
  const theme = useTheme();
  const { focusVisible, onFocus, onBlur } = useFocusVisible();
  const [hovered, setHovered] = useState(false);
  const Icon = paused ? Play : Pause;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={paused ? 'Retomar animações' : 'Pausar animações'}
      onPress={onToggle}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      onFocus={onFocus}
      onBlur={onBlur}
      testID="hero-pause"
      style={[
        styles.center,
        styles.pause,
        {
          right: theme.space[6],
          bottom: theme.space[6],
          width: theme.size.touch,
          height: theme.size.touch,
          borderRadius: theme.radius.pill,
          borderWidth: theme.line.border,
          borderColor: theme.colors.frameLine,
          backgroundColor: hovered ? theme.colors.frameLine : theme.colors.frameRaised,
        },
        focusRing(theme, focusVisible),
        focusVisible && { outlineColor: theme.colors.frameAccent },
        webTransition('background-color', theme.motion.hover),
      ]}
    >
      <Icon
        aria-hidden
        color={theme.colors.onFrame}
        size={theme.space[4]}
        strokeWidth={theme.line.icon}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start' },
  row: { flexDirection: 'row', alignItems: 'center' },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap' },
  // No celular, as chamadas ocupam a largura toda (alvo grande para o polegar).
  column: { flexDirection: 'column', alignItems: 'stretch' },
  center: { alignItems: 'center', justifyContent: 'center' },
  pause: { position: 'absolute', zIndex: 4 },
});
