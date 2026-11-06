import { useEffect, useState, type ComponentRef, type ReactNode, type RefObject } from 'react';
import {
  BackHandler,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeInsets } from './safeArea';
import { useTheme } from '../theme';
import { useHasOverlayHost, useOverlayFrame, useOverlayLayer } from './Overlay';

interface Anchor {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type PopoverPlacement = 'below-start' | 'below-end' | 'above-start';

interface PopoverProps {
  visible: boolean;
  onClose: () => void;
  /** O que abre o balão; o balão aparece colado nele. Sem uso com `fullScreen`. */
  anchorRef?: RefObject<ComponentRef<typeof View> | null>;
  /**
   * `below-end`: embaixo, alinhado pela direita (o sininho no canto do topo).
   * `below-start`: embaixo, alinhado pela esquerda (resultados da busca).
   * `above-start`: em cima, alinhado pela esquerda (o cartão da escola no rodapé do menu).
   */
  placement?: PopoverPlacement;
  /** Mesma largura do que abriu (resultados embaixo do campo de busca). */
  matchAnchorWidth?: boolean;
  /**
   * Tela cheia (painéis no celular): ocupa tudo, respeitando a área segura (barra de status,
   * relógio, barra de gestos). Quem usa põe o título e o "Fechar".
   */
  fullScreen?: boolean;
  /** Nome do balão para o leitor de tela ("Avisos"). */
  accessibilityLabel: string;
  children: ReactNode;
  testID?: string;
}

/**
 * Balão ancorado (`shadow-popover`) ou painel em tela cheia, na camada de sobreposição acima de
 * toda a tela. Fecha ao tocar fora, no Esc (web) e no voltar (Android).
 */
export function Popover(props: PopoverProps) {
  const hasHost = useHasOverlayHost();
  useOverlayLayer(hasHost && props.visible ? <PopoverLayer {...props} /> : null);
  if (hasHost) return null;
  // Fora do AppFrame (catálogo de componentes): o Modal faz o papel da camada.
  return (
    <Modal transparent visible={props.visible} onRequestClose={props.onClose} animationType="none">
      <PopoverLayer {...props} />
    </Modal>
  );
}

function PopoverLayer({
  onClose,
  anchorRef,
  placement = 'below-end',
  matchAnchorWidth = false,
  fullScreen = false,
  accessibilityLabel,
  children,
  testID,
}: PopoverProps) {
  const theme = useTheme();
  const window = useWindowDimensions();
  // Dentro do AppFrame, as contas são na camada (que pode não começar no canto da janela).
  const frame = useOverlayFrame() ?? { x: 0, y: 0, width: window.width, height: window.height };
  const [anchor, setAnchor] = useState<Anchor | null>(null);

  // Mede de novo quando a janela muda de tamanho.
  useEffect(() => {
    if (fullScreen) return;
    anchorRef?.current?.measureInWindow((x, y, width, height) => {
      setAnchor({ x: x - frame.x, y: y - frame.y, width, height });
    });
  }, [anchorRef, fullScreen, frame.x, frame.y, window.width, window.height]);

  useEffect(() => {
    // Celular: o voltar do Android fecha. Web: o Esc fecha (o BackHandler não existe na web).
    if (Platform.OS !== 'web') {
      const back = BackHandler.addEventListener('hardwareBackPress', () => {
        onClose();
        return true;
      });
      return () => back.remove();
    }
    if (typeof document === 'undefined') return undefined;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  if (fullScreen) {
    return (
      <FullScreenLayer accessibilityLabel={accessibilityLabel} testID={testID}>
        {children}
      </FullScreenLayer>
    );
  }

  const gap = theme.space[2];
  const maxWidth = Math.min(theme.size.popover, frame.width - 2 * theme.space[4]);
  let position;
  if (!anchor) {
    position = { top: gap, right: gap };
  } else if (placement === 'below-start') {
    position = { top: anchor.y + anchor.height + gap, left: anchor.x };
  } else if (placement === 'below-end') {
    position = {
      top: anchor.y + anchor.height + gap,
      right: frame.width - (anchor.x + anchor.width),
    };
  } else {
    position = { bottom: frame.height - anchor.y + gap, left: anchor.x };
  }

  return (
    <>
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
            maxWidth: matchAnchorWidth && anchor ? anchor.width : maxWidth,
            width: matchAnchorWidth && anchor ? anchor.width : undefined,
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
    </>
  );
}

/** Painel em tela cheia, dentro da área segura (abaixo do relógio, acima da barra de gestos). */
function FullScreenLayer({
  accessibilityLabel,
  testID,
  children,
}: {
  accessibilityLabel: string;
  testID?: string;
  children: ReactNode;
}) {
  const theme = useTheme();
  const insets = useSafeInsets();
  return (
    <View
      accessibilityViewIsModal
      accessibilityLabel={accessibilityLabel}
      testID={testID}
      style={[
        StyleSheet.absoluteFill,
        {
          backgroundColor: theme.colors.surfaceRaised,
          paddingTop: insets.top,
          paddingBottom: insets.bottom,
          paddingLeft: insets.left,
          paddingRight: insets.right,
        },
      ]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  popover: { position: 'absolute' },
});
