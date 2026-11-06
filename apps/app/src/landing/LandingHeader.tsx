import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button, Text } from '../components';
import { Logo } from '../frame/Logo';
import { focusRing, useFocusVisible, useTheme, webTransition } from '../theme';
import { NAV_LINKS, type SectionId } from './content';
import { Wrap, useLandingLayout } from './layout';

/** Altura do cabeçalho fixo (72 no desenho). Usada também para descontar ao rolar até a seção. */
export function headerHeight(touch: number, gap: number) {
  return touch + gap * 7;
}

interface LandingHeaderProps {
  active: SectionId | null;
  onNavigate: (id: SectionId) => void;
  onEnter: () => void;
  /** Logo: volta ao topo. */
  onTop: () => void;
}

/**
 * Cabeçalho fixo: logo, links das seções (só a partir de 960px), "Entrar" e "Quero ser piloto"
 * (este some abaixo de 640px, como no desenho).
 */
export function LandingHeader({ active, onNavigate, onEnter, onTop }: LandingHeaderProps) {
  const theme = useTheme();
  const { wide, narrow } = useLandingLayout();
  // Desfoque do que passa por trás (web). Não está nos tipos do RN.
  const blur = { backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)' } as object;
  return (
    <View
      role="banner"
      style={[
        {
          backgroundColor: theme.colors.frameTranslucent,
          borderBottomWidth: theme.line.border,
          borderBottomColor: theme.colors.frameDivider,
        },
        blur,
      ]}
    >
      <Wrap
        style={[
          styles.row,
          {
            height: headerHeight(theme.size.touch, theme.space[1]),
            justifyContent: 'space-between',
            gap: theme.space[6],
          },
        ]}
      >
        <Pressable
          accessibilityRole="link"
          accessibilityLabel="FUTFuture, início"
          onPress={onTop}
          style={styles.logo}
        >
          {/* O link já diz o nome: o logo fica fora da leitura de tela. */}
          <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
            <Logo heading={false} />
          </View>
        </Pressable>
        {wide ? (
          <View
            role="navigation"
            aria-label="Seções"
            style={[styles.row, { gap: theme.space[6] + theme.space[1] }]}
          >
            {NAV_LINKS.map((link) => (
              <NavLink
                key={link.id}
                label={link.label}
                current={active === link.id}
                onPress={() => onNavigate(link.id)}
              />
            ))}
          </View>
        ) : null}
        <View style={[styles.row, { gap: theme.space[3] }]}>
          <Button label="Entrar" variant="ghostOnFrame" onPress={onEnter} />
          {narrow ? null : (
            <Button
              label="Quero ser piloto"
              variant="primaryOnFrame"
              onPress={() => onNavigate('piloto')}
            />
          )}
        </View>
      </Wrap>
    </View>
  );
}

function NavLink({
  label,
  current,
  onPress,
}: {
  label: string;
  current: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const { focusVisible, onFocus, onBlur } = useFocusVisible();
  const [hovered, setHovered] = useState(false);
  const lit = hovered || current;
  return (
    <Pressable
      accessibilityRole="link"
      aria-current={current ? 'location' : undefined}
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      onFocus={onFocus}
      onBlur={onBlur}
      style={[
        styles.navLink,
        { minHeight: theme.size.touch, borderRadius: theme.radius.sm, gap: theme.space[1] / 2 },
        focusRing(theme, focusVisible),
        focusVisible && { outlineColor: theme.colors.frameAccent },
      ]}
    >
      <Text
        variant="landingNav"
        color={lit ? 'onFrame' : 'onFrameMuted'}
        style={webTransition('color', theme.motion.hover)}
      >
        {label}
      </Text>
      {/* Traço embaixo da seção em que a pessoa está: além da cor, para não depender só dela. */}
      <View
        style={{
          height: theme.line.focus,
          borderRadius: theme.radius.pill,
          backgroundColor: theme.colors.frameAccent,
          opacity: current ? 1 : 0,
          transform: [{ scaleX: current ? 1 : 0.4 }],
          ...webTransition('opacity, transform', theme.motion.hover),
        }}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  logo: { flexShrink: 0 },
  navLink: { justifyContent: 'center' },
});
