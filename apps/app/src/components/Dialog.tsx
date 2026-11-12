import { X } from 'lucide-react-native';
import { useEffect, useRef, type ComponentRef, type ReactNode, type RefObject } from 'react';
import {
  AccessibilityInfo,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { useLayoutMode } from '../frame/useLayoutMode';
import { useTheme } from '../theme';
import { Button } from './Button';
import { useHasOverlayHost, useOverlayFrame, useOverlayLayer, useOverlayModal } from './Overlay';
import { Text } from './Text';
import { useDismiss } from './useDismiss';
import { useSafeInsets } from './safeArea';

/** Até 80% da altura da camada na web larga: o resto da tela continua aparecendo em volta. */
const MAX_HEIGHT_RATIO = 0.8;

export interface DialogProps {
  visible: boolean;
  onClose: () => void;
  /** Título no alto ("Sumidos dos treinos", "Começa"); também é o nome da janela. */
  title: string;
  /** Corpo: só ele rola. */
  children: ReactNode;
  /** Para quem precisa rolar o corpo até um ponto (ex.: a hora marcada no seletor). */
  scrollRef?: RefObject<ComponentRef<typeof ScrollView> | null>;
  /** `testID` da janela; o cabeçalho ganha `-header` e o fundo `-backdrop`. */
  testID?: string;
}

/**
 * Janela na camada de cima de tudo. Web larga: centralizada, até `size-dialog` de largura e 80%
 * da altura, sobre o `scrim`. Celular e janela estreita: tela cheia dentro da área segura. Nos
 * dois, título e "Fechar" fixos no alto e só o corpo rola. Fecha no "Fechar", no Esc (web), no
 * voltar (Android) e tocando fora (web larga). Ao abrir, o foco vai para o título; enquanto
 * aberta, o resto do app fica `inert` (o Tab não sai da janela); ao fechar (web), o foco volta
 * para quem abriu.
 */
export function Dialog(props: DialogProps) {
  const hasHost = useHasOverlayHost();
  useOverlayLayer(hasHost && props.visible ? <DialogLayer {...props} /> : null);
  if (hasHost) return null;
  // Fora do AppFrame (catálogo de componentes): o Modal faz o papel da camada.
  return (
    <Modal transparent visible={props.visible} onRequestClose={props.onClose} animationType="none">
      <DialogLayer {...props} />
    </Modal>
  );
}

function DialogLayer({ onClose, title, children, scrollRef, testID }: DialogProps) {
  const theme = useTheme();
  const wide = useLayoutMode() === 'wide';
  const window = useWindowDimensions();
  const frame = useOverlayFrame() ?? { x: 0, y: 0, width: window.width, height: window.height };
  const insets = useSafeInsets();
  const titleRef = useRef<ComponentRef<typeof View>>(null);
  useDismiss(onClose);
  useOverlayModal();
  useInitialFocus(titleRef);

  const header = (
    <View
      testID={testID ? `${testID}-header` : undefined}
      style={[
        styles.header,
        {
          paddingHorizontal: theme.space[4],
          paddingVertical: theme.space[2],
          gap: theme.space[3],
          borderBottomWidth: theme.line.border,
          borderBottomColor: theme.colors.border,
        },
      ]}
    >
      {/* tabIndex -1: recebe o foco ao abrir sem entrar na ordem do Tab. */}
      <View ref={titleRef} tabIndex={-1} style={[styles.fill, styles.noOutline]}>
        <Text variant="heading" accessibilityRole="header">
          {title}
        </Text>
      </View>
      <Button label="Fechar" Icon={X} variant="secondary" onPress={onClose} />
    </View>
  );

  const body = (
    <ScrollView
      ref={scrollRef}
      style={[wide ? styles.shrink : styles.fill, Platform.OS === 'web' && styles.containScroll]}
      contentContainerStyle={{ padding: theme.space[4], gap: theme.space[2] }}
    >
      {children}
    </ScrollView>
  );

  const dialogA11y = {
    role: 'dialog' as const,
    'aria-modal': true,
    accessibilityViewIsModal: true,
    accessibilityLabel: title,
    testID,
  };

  if (!wide) {
    return (
      <View
        {...dialogA11y}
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
        {header}
        {body}
      </View>
    );
  }

  return (
    <View style={[StyleSheet.absoluteFill, styles.center, { padding: theme.space[4] }]}>
      {/* Fora da árvore de acessibilidade: quem usa leitor de tela fecha pelo "Fechar" ou Esc. */}
      <Pressable
        onPress={onClose}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        aria-hidden
        tabIndex={-1}
        testID={testID ? `${testID}-backdrop` : undefined}
        style={[StyleSheet.absoluteFill, { backgroundColor: theme.colors.scrim }]}
      />
      <View
        {...dialogA11y}
        style={{
          width: Math.min(theme.size.dialog, frame.width - 2 * theme.space[4]),
          maxHeight: frame.height * MAX_HEIGHT_RATIO,
          backgroundColor: theme.colors.surfaceRaised,
          borderRadius: theme.radius.lg,
          boxShadow: theme.shadow.popover,
          overflow: 'hidden',
        }}
      >
        {header}
        {body}
      </View>
    </View>
  );
}

/**
 * Leva o foco para o título ao abrir. Web: foco de teclado no título e, ao fechar, de volta para
 * o que estava focado antes (o botão que abriu). Celular: o leitor de tela vai para o título.
 */
function useInitialFocus(titleRef: RefObject<ComponentRef<typeof View> | null>) {
  useEffect(() => {
    const node = titleRef.current;
    if (!node) return undefined;
    if (Platform.OS !== 'web' || typeof document === 'undefined') {
      if (typeof AccessibilityInfo.sendAccessibilityEvent === 'function') {
        AccessibilityInfo.sendAccessibilityEvent(node, 'focus');
      }
      return undefined;
    }
    const previous = document.activeElement;
    node.focus?.();
    return () => {
      // Depois que o app deixa de ser `inert` (a camada re-renderiza ao fechar): elemento
      // `inert` não recebe foco.
      setTimeout(() => {
        if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
      }, 0);
    };
  }, [titleRef]);
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  shrink: { flexGrow: 0, flexShrink: 1 },
  // Web: rolar até o fim da lista não arrasta a página de trás.
  containScroll: { overscrollBehavior: 'contain' } as object,
  center: { alignItems: 'center', justifyContent: 'center' },
  header: { flexDirection: 'row', alignItems: 'center' },
  // O título recebe foco só para o leitor de tela e o Tab seguinte; sem anel em volta do texto.
  noOutline: { outlineWidth: 0 },
});
