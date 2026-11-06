import { ArrowRight, Check, Flame } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import { Button, PulseDot, Text } from '../components';
import { useReducedMotion, useTheme } from '../theme';
import { AttendanceDemo, DEVICE } from './AttendanceDemo';
import { DEMO_ATTENDANCE, HERO, HERO_STREAK, HERO_TOAST } from './content';
import { HeroPitch } from './HeroPitch';
import { Heading, Wrap, useLandingLayout } from './layout';
import { Float } from './motion';

// Medidas da composição do hero (ilustração): altura da área do celular no computador e
// largura do cartão da sequência, iguais ao desenho.
const STAGE_MIN_HEIGHT = 640;
const STREAK_CARD_WIDTH = 230;

interface HeroProps {
  onPrimary: () => void;
  onSecondary: () => void;
}

export function Hero({ onPrimary, onSecondary }: HeroProps) {
  const theme = useTheme();
  const { wide, narrow } = useLandingLayout();
  return (
    <View
      style={{
        backgroundColor: theme.colors.frame,
        overflow: 'hidden',
        borderBottomWidth: theme.line.border,
        borderBottomColor: theme.colors.frameDivider,
      }}
    >
      <HeroPitch sweep={wide} paused={false} />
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
            <PulseDot />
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

        <View
          style={{
            flex: wide ? 0.95 : undefined,
            alignItems: 'center',
            minHeight: wide ? STAGE_MIN_HEIGHT : undefined,
            paddingTop: theme.space[10] + theme.space[2],
            paddingBottom: theme.space[8],
          }}
        >
          <Float style={styles.device}>
            <AttendanceDemo />
          </Float>
          <View style={styles.toastSpot}>
            <PixToast />
          </View>
          <Float
            delay={theme.motion.float / 3}
            style={[
              styles.streakSpot,
              { bottom: theme.space[16] + theme.space[1] + theme.space[1] / 2 },
              narrow ? { right: 0 } : { right: -theme.space[2] },
            ]}
          >
            <StreakCard />
          </Float>
          <Text
            variant="caption"
            color="onFrameSubtle"
            style={[styles.tryIt, { bottom: 0 }]}
            numberOfLines={1}
          >
            {DEMO_ATTENDANCE.tryIt}
          </Text>
        </View>
      </Wrap>
    </View>
  );
}

/** Aviso "Pix recebido" que entra, fica e sai em loop. Com "reduzir movimento", fica parado. */
function PixToast() {
  const theme = useTheme();
  const reducedMotion = useReducedMotion();
  const [shown] = useState(() => new Animated.Value(reducedMotion ? 1 : 0));

  useEffect(() => {
    if (reducedMotion) {
      shown.setValue(1);
      return;
    }
    // 9 s: entra aos 8%, fica até 62%, sai até 70% (como o desenho).
    const total = theme.motion.toast;
    const native = Platform.OS !== 'web';
    const ease = Easing.out(Easing.cubic);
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
    return () => loop.stop();
  }, [reducedMotion, shown, theme.motion.toast]);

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
          boxShadow: theme.shadow.popover,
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
        boxShadow: theme.shadow.popover,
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
  pill: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start' },
  row: { flexDirection: 'row', alignItems: 'center' },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap' },
  // No celular, as chamadas ocupam a largura toda (alvo grande para o polegar).
  column: { flexDirection: 'column', alignItems: 'stretch' },
  center: { alignItems: 'center', justifyContent: 'center' },
  device: { zIndex: 2, maxWidth: DEVICE.width },
  toastSpot: { position: 'absolute', top: 0, left: 0, zIndex: 3 },
  streakSpot: { position: 'absolute', zIndex: 3 },
  tryIt: { position: 'absolute', alignSelf: 'center' },
});
