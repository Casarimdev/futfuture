import { Check } from 'lucide-react-native';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Animated, Platform, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../components';
import { focusRing, useFocusVisible, useReducedMotion, useTheme, webTransition } from '../theme';
import { AUDIENCE, type AudienceKey } from './content';
import { Eyebrow, Heading, SectionTitle, Wrap, sectionSpace, useLandingLayout } from './layout';
import { RevealGroup } from './motion';
import { DEVICE } from './AttendanceDemo';
import { CallScreen, DashboardScreen, DemoPhone, ParentsScreen, SwapScreen } from './DemoScreens';

/** Próxima aba pelas setas (com volta nas pontas), Home e End, como pede o padrão de abas. */
export function nextTab(current: number, key: string, count: number): number | null {
  switch (key) {
    case 'ArrowRight':
    case 'ArrowDown':
      return (current + 1) % count;
    case 'ArrowLeft':
    case 'ArrowUp':
      return (current - 1 + count) % count;
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    default:
      return null;
  }
}

export function AudienceTabs() {
  const theme = useTheme();
  const { wide, narrow } = useLandingLayout();
  const reducedMotion = useReducedMotion();
  const [selected, setSelected] = useState<AudienceKey>('dono');
  const [minHeight, setMinHeight] = useState(0);
  const tabRefs = useRef<(ComponentRef<typeof View> | null)[]>([]);
  const [enter] = useState(() => new Animated.Value(1));
  const current = AUDIENCE.tabs[selected];

  useEffect(() => {
    if (reducedMotion) return;
    enter.setValue(0);
    const animation = Animated.timing(enter, {
      toValue: 1,
      duration: theme.motion.chipIn,
      useNativeDriver: Platform.OS !== 'web',
    });
    animation.start();
    return () => animation.stop();
  }, [enter, reducedMotion, selected, theme.motion.chipIn]);

  function select(index: number) {
    const key = AUDIENCE.order[index];
    if (!key) return;
    setSelected(key);
    tabRefs.current[index]?.focus();
  }

  return (
    <Wrap
      style={{
        paddingVertical: sectionSpace(theme, narrow),
        flexDirection: wide ? 'row' : 'column',
        alignItems: wide ? 'center' : 'stretch',
        gap: theme.space[10] + theme.space[2],
      }}
    >
      <View
        // Trava a altura na maior já vista: trocar de aba não empurra o resto da página.
        onLayout={(event) => {
          const height = event.nativeEvent.layout.height;
          setMinHeight((current) => Math.max(current, height));
        }}
        style={{ flex: wide ? 1 : undefined, gap: theme.space[8], minHeight }}
      >
        <RevealGroup style={{ gap: theme.space[5] }}>
          <Eyebrow>{AUDIENCE.eyebrow}</Eyebrow>
          <SectionTitle>{AUDIENCE.title}</SectionTitle>
          <View
            role="tablist"
            aria-label={AUDIENCE.tabsLabel}
            style={[styles.wrapRow, { gap: theme.space[2] + theme.space[1] / 2 }]}
          >
            {AUDIENCE.order.map((key, index) => (
              <AudienceTab
                key={key}
                tabKey={key}
                // No celular, o rótulo curto: as três abas cabem numa linha.
                label={narrow ? AUDIENCE.tabs[key].shortLabel : AUDIENCE.tabs[key].label}
                selected={key === selected}
                refCallback={(node) => {
                  tabRefs.current[index] = node;
                }}
                onPress={() => setSelected(key)}
                onKey={(keyName) => {
                  const next = nextTab(index, keyName, AUDIENCE.order.length);
                  if (next === null) return false;
                  select(next);
                  return true;
                }}
              />
            ))}
          </View>
        </RevealGroup>
        <View>
          <Animated.View
            nativeID={`painel-${selected}`}
            role="tabpanel"
            aria-labelledby={`aba-${selected}`}
            testID="audience-panel"
            style={{
              gap: theme.space[4] + theme.space[1] / 2,
              opacity: enter,
              transform: [
                {
                  translateY: enter.interpolate({
                    inputRange: [0, 1],
                    outputRange: [theme.space[2], 0],
                  }),
                },
              ],
            }}
          >
            <Heading level={3} variant="landingTitleLg">
              {current.title}
            </Heading>
            <View role="list" style={{ gap: theme.space[3] + theme.space[1] / 2 }}>
              {current.items.map((item) => (
                <View key={item} role="listitem" style={[styles.item, { gap: theme.space[3] }]}>
                  <View
                    style={[
                      styles.center,
                      {
                        marginTop: theme.space[1] / 2,
                        width: theme.space[5] + theme.space[1] / 2,
                        height: theme.space[5] + theme.space[1] / 2,
                        borderRadius: theme.radius.pill,
                        backgroundColor: theme.colors.brandTint,
                      },
                    ]}
                  >
                    <Check
                      aria-hidden
                      color={theme.colors.brand}
                      size={theme.space[3]}
                      strokeWidth={theme.line.icon + 1}
                    />
                  </View>
                  <Text variant="body" style={styles.shrink}>
                    {item}
                  </Text>
                </View>
              ))}
            </View>
          </Animated.View>
        </View>
      </View>
      {/* O celular mostra o que cada um vê: a tela muda com a aba. */}
      <View style={[styles.center, { flex: wide ? 0.85 : undefined }]}>
        <DemoPhone screenHeight={DEVICE.width * 1.6}>
          <SwapScreen swapKey={selected} testID={`audience-screen-${selected}`}>
            {selected === 'dono' ? <DashboardScreen /> : null}
            {selected === 'professor' ? <CallScreen /> : null}
            {selected === 'pais' ? <ParentsScreen /> : null}
          </SwapScreen>
        </DemoPhone>
      </View>
    </Wrap>
  );
}

function AudienceTab({
  tabKey,
  label,
  selected,
  refCallback,
  onPress,
  onKey,
}: {
  tabKey: AudienceKey;
  label: string;
  selected: boolean;
  refCallback: (node: ComponentRef<typeof View> | null) => void;
  onPress: () => void;
  /** Tecla na aba; devolve true se tratou (setas, Home, End). */
  onKey: (key: string) => boolean;
}) {
  const theme = useTheme();
  const { focusVisible, onFocus, onBlur } = useFocusVisible();
  const [hovered, setHovered] = useState(false);
  // Teclado da web (react-native-web repassa ao DOM); não está nos tipos do Pressable.
  const keyboard = {
    onKeyDown: (event: { key: string; preventDefault: () => void }) => {
      if (onKey(event.key)) event.preventDefault();
    },
  } as object;
  return (
    <Pressable
      ref={refCallback}
      nativeID={`aba-${tabKey}`}
      role="tab"
      aria-selected={selected}
      aria-controls={`painel-${tabKey}`}
      // Só a aba escolhida entra no Tab; as outras, pelas setas.
      tabIndex={selected ? 0 : -1}
      {...keyboard}
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      onFocus={onFocus}
      onBlur={onBlur}
      testID={`audience-tab-${tabKey}`}
      style={[
        styles.center,
        {
          minHeight: theme.size.touch + theme.space[1],
          paddingHorizontal: theme.space[5],
          borderRadius: theme.radius.pill,
          borderWidth: theme.line.border,
          borderColor: selected ? theme.colors.frame : theme.colors.borderStrong,
          backgroundColor: selected
            ? theme.colors.frame
            : hovered
              ? theme.colors.surface
              : theme.colors.surfaceRaised,
        },
        focusRing(theme, focusVisible),
        webTransition('background-color, border-color', theme.motion.rowHover),
      ]}
    >
      <Text variant="landingNav" bold color={selected ? 'onFrame' : 'ink'}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap' },
  item: { flexDirection: 'row', alignItems: 'flex-start' },
  center: { alignItems: 'center', justifyContent: 'center' },
  shrink: { flexShrink: 1 },
});
