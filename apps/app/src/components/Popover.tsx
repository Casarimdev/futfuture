import { useEffect, useState, type ComponentRef, type ReactNode, type RefObject } from 'react';
import { Modal, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useTheme } from '../theme';

interface Anchor {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface PopoverProps {
  visible: boolean;
  onClose: () => void;
  /** O botão que abre o balão; o balão aparece colado nele. */
  anchorRef: RefObject<ComponentRef<typeof View> | null>;
  /**
   * `below-end`: embaixo, alinhado pela direita (o sininho no canto do topo).
   * `above-start`: em cima, alinhado pela esquerda (o cartão da escola no rodapé do menu).
   */
  placement?: 'below-end' | 'above-start';
  /** Nome do balão para o leitor de tela ("Avisos"). */
  accessibilityLabel: string;
  children: ReactNode;
  testID?: string;
}

/**
 * Balão ancorado (`shadow-popover`). Fecha ao tocar fora, no Esc (web) e no voltar (Android).
 */
export function Popover({
  visible,
  onClose,
  anchorRef,
  placement = 'below-end',
  accessibilityLabel,
  children,
  testID,
}: PopoverProps) {
  const theme = useTheme();
  const window = useWindowDimensions();
  const [anchor, setAnchor] = useState<Anchor | null>(null);

  useEffect(() => {
    if (!visible) return;
    anchorRef.current?.measureInWindow((x, y, width, height) => {
      setAnchor({ x, y, width, height });
    });
  }, [visible, anchorRef]);

  const gap = theme.space[2];
  const position = anchor
    ? placement === 'below-end'
      ? { top: anchor.y + anchor.height + gap, right: window.width - (anchor.x + anchor.width) }
      : { bottom: window.height - anchor.y + gap, left: anchor.x }
    : { top: gap, right: gap };

  return (
    <Modal transparent visible={visible} onRequestClose={onClose} animationType="none">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Fechar"
        onPress={onClose}
        style={StyleSheet.absoluteFill}
        testID={testID ? `${testID}-backdrop` : undefined}
      />
      <View
        accessibilityViewIsModal
        accessibilityLabel={accessibilityLabel}
        testID={testID}
        style={[
          styles.popover,
          position,
          {
            maxWidth: Math.min(theme.size.popover, window.width - 2 * theme.space[4]),
            backgroundColor: theme.colors.surfaceRaised,
            borderRadius: theme.radius.lg,
            padding: theme.space[4],
            gap: theme.space[3],
            boxShadow: theme.shadow.popover,
          },
        ]}
      >
        {children}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  popover: { position: 'absolute' },
});
