import { Bell } from 'lucide-react-native';
import { useRef, useState, type ComponentRef } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useFocusVisible, useTheme, webTransition } from '../theme';
import { Popover } from './Popover';
import { Text } from './Text';

export const NO_NOTIFICATIONS =
  'Nenhum aviso por enquanto. Os avisos de pagamento e de chamada vão aparecer aqui.';

/** Sininho do topo escuro. Por enquanto não há avisos: o balão explica o que vai aparecer. */
export function NotificationsButton() {
  const theme = useTheme();
  const anchorRef = useRef<ComponentRef<typeof View>>(null);
  const [open, setOpen] = useState(false);
  const [hovered, setHovered] = useState(false);
  const { focusVisible, onFocus, onBlur } = useFocusVisible();
  return (
    <View ref={anchorRef} collapsable={false}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Avisos"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(true)}
        onHoverIn={() => setHovered(true)}
        onHoverOut={() => setHovered(false)}
        onFocus={onFocus}
        onBlur={onBlur}
        testID="notifications-button"
        style={[
          styles.center,
          {
            width: theme.size.touch,
            height: theme.size.touch,
            borderRadius: theme.radius.md,
            borderWidth: theme.line.border,
            borderColor: theme.colors.frameLine,
            backgroundColor: hovered ? theme.colors.frameLine : 'transparent',
          },
          webTransition('background-color', theme.motion.hover),
          focusVisible && {
            outlineColor: theme.colors.frameAccent,
            outlineWidth: theme.line.focus,
            outlineStyle: 'solid',
            outlineOffset: theme.line.focus,
          },
        ]}
      >
        <Bell color={theme.colors.onFrame} size={theme.size.icon} strokeWidth={theme.line.icon} />
      </Pressable>
      <Popover
        visible={open}
        onClose={() => setOpen(false)}
        anchorRef={anchorRef}
        accessibilityLabel="Avisos"
        testID="notifications-popover"
      >
        <Text variant="heading" accessibilityRole="header">
          Avisos
        </Text>
        <Text color="inkMuted">{NO_NOTIFICATIONS}</Text>
      </Popover>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
});
