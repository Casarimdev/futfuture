import { useEffect, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '../components';
import { useReducedMotion, useTheme } from '../theme';

/**
 * Pelo scroll: no celular, depois de passar o hero e antes de a seção do piloto aparecer.
 * `heroEnd` e `pilotTop` em coordenadas do conteúdo rolável.
 */
export function showMobileCta(
  narrow: boolean,
  scrollY: number,
  viewportHeight: number,
  heroEnd: number,
  pilotTop: number | undefined,
): boolean {
  if (!narrow || heroEnd <= 0 || scrollY < heroEnd) return false;
  return pilotTop === undefined || scrollY + viewportHeight < pilotTop;
}

/**
 * Barra fixa no rodapé do celular com "Quero ser piloto" (com a área segura do aparelho). Entra
 * subindo; com "reduzir movimento", aparece e some sem deslizar.
 */
export function MobileCta({ visible, onPress }: { visible: boolean; onPress: () => void }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const [shown] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (reducedMotion) {
      shown.setValue(visible ? 1 : 0);
      return;
    }
    const animation = Animated.timing(shown, {
      toValue: visible ? 1 : 0,
      duration: theme.motion.chipIn,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== 'web',
    });
    animation.start();
    return () => animation.stop();
  }, [reducedMotion, shown, theme.motion.chipIn, visible]);

  // Escondida, fica fora da tela, sem toque e fora do leitor de tela.
  return (
    <Animated.View
      testID="mobile-cta"
      pointerEvents={visible ? 'auto' : 'none'}
      aria-hidden={!visible}
      style={[
        styles.bar,
        {
          paddingHorizontal: theme.space[4],
          paddingTop: theme.space[3],
          paddingBottom: theme.space[3] + insets.bottom,
          backgroundColor: theme.colors.surfaceRaised,
          boxShadow: theme.shadow.sheet,
          transform: [
            {
              translateY: shown.interpolate({
                inputRange: [0, 1],
                outputRange: [theme.space[16] + insets.bottom, 0],
              }),
            },
          ],
        },
      ]}
    >
      <Button label="Quero ser piloto" onPress={onPress} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  bar: { position: 'absolute', left: 0, right: 0, bottom: 0 },
});
