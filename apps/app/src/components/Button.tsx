import type { LucideIcon } from 'lucide-react-native';
import { useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  type GestureResponderEvent,
  type ViewStyle,
} from 'react-native';
import {
  focusRing,
  useFocusVisible,
  useReducedMotion,
  useTheme,
  webTransition,
  type ColorName,
  type Theme,
} from '../theme';
import { Text } from './Text';

/**
 * - `primary`: um por tela, em `brand`.
 * - `secondary`: as outras ações, sobre `surface`.
 * - `primaryOnFrame`: a ação principal no topo escuro, em `brand-bright` com sombra.
 * - `ghostOnFrame`: as outras ações no topo escuro, com borda `frame-line`.
 * - `onBrand`: a ação sobre um bloco em `brand` (landing), branco com texto `frame`.
 */
export type ButtonVariant = 'primary' | 'secondary' | 'primaryOnFrame' | 'ghostOnFrame' | 'onBrand';

interface ButtonProps {
  /** Diz o que acontece: "Cobrar", "Salvar chamada". Nunca "OK". */
  label: string;
  onPress: (event?: GestureResponderEvent) => void;
  variant?: ButtonVariant;
  /** Ícone à esquerda do texto (ex.: o "+" de "Novo aluno"). */
  Icon?: LucideIcon;
  /** Ícone à direita do texto (ex.: a seta de "Quero ser escolinha piloto"). */
  IconEnd?: LucideIcon;
  /** `large`: 52px de altura e texto de 16px, para as chamadas da landing. Padrão: `regular`. */
  size?: 'regular' | 'large';
  /** `link` quando o botão leva a outro endereço (WhatsApp, e-mail, outra página). Padrão: `button`. */
  accessibilityRole?: 'button' | 'link';
  /**
   * Endereço do link (web): vira um <a> de verdade (Ctrl+clique, botão do meio). Quem trata o
   * clique no próprio app chama `event.preventDefault()` no `onPress`.
   */
  href?: string;
  /** Ex.: `{ target: '_blank', rel: 'noopener noreferrer' }` para sair do site. */
  hrefAttrs?: { target?: string; rel?: string };
  disabled?: boolean;
  loading?: boolean;
  /**
   * Nome para o leitor de tela quando o texto se repete na tela (ex.: "Tirar da turma Sub-9").
   * Padrão: `label`.
   */
  accessibilityLabel?: string;
  testID?: string;
}

/** O design system não define a cor do botão desabilitado; ele fica com metade da opacidade. */
const DISABLED_OPACITY = 0.5;
/** Toque em botão: encolhe para 97% (docs/design-direcao-a.md, Movimento). */
export const PRESSED_SCALE = 0.97;
/** Anel do hover no botão principal (web). */
const HOVER_RING_WIDTH = 4;

interface ButtonState {
  variant: ButtonVariant;
  pressed: boolean;
  disabled: boolean;
  focused: boolean;
  hovered?: boolean;
  size?: 'regular' | 'large';
}

const textColors: Record<ButtonVariant, ColorName> = {
  primary: 'onBrand',
  secondary: 'ink',
  primaryOnFrame: 'onBrand',
  ghostOnFrame: 'onFrame',
  onBrand: 'frame',
};

function isPrimary(variant: ButtonVariant) {
  return variant === 'primary' || variant === 'primaryOnFrame';
}

/** Estilo do botão em cada estado. Separado do componente para os estados serem testáveis. */
export function buttonStyle(
  theme: Theme,
  { variant, pressed, disabled, focused, hovered = false, size = 'regular' }: ButtonState,
): ViewStyle {
  const { colors } = theme;
  const shadows: string[] = [];
  if (variant === 'primaryOnFrame') shadows.push(theme.shadow.buttonBrand);
  if (isPrimary(variant) && hovered && !disabled) {
    shadows.push(`0 0 0 ${HOVER_RING_WIDTH}px ${colors.brandRing}`);
  }

  let look: ViewStyle;
  switch (variant) {
    case 'primary':
      look = {
        backgroundColor: pressed ? colors.brandStrong : colors.brand,
        opacity: pressed ? theme.pressedOpacity : 1,
        // Cor de escola clara: borda para o botão não sumir no fundo branco (tarefa 17).
        ...(theme.schoolOutline
          ? { borderWidth: theme.line.border, borderColor: colors.borderStrong }
          : null),
      };
      break;
    case 'primaryOnFrame':
      look = { backgroundColor: pressed ? colors.brand : colors.brandBright };
      break;
    case 'onBrand':
      look = { backgroundColor: pressed || hovered ? colors.brandTint : colors.surfaceRaised };
      break;
    case 'ghostOnFrame':
      look = {
        backgroundColor: pressed || hovered ? colors.frameLine : 'transparent',
        borderWidth: theme.line.border,
        borderColor: colors.frameLine,
      };
      break;
    default:
      look = {
        backgroundColor: pressed || hovered ? colors.surface : colors.surfaceRaised,
        borderWidth: theme.line.border,
        borderColor: colors.borderStrong,
      };
  }

  const onFrame = variant === 'primaryOnFrame' || variant === 'ghostOnFrame';
  return {
    ...styles.base,
    minHeight: variant === 'primary' || size === 'large' ? theme.size.button : theme.size.touch,
    paddingHorizontal: size === 'large' ? theme.space[6] : theme.space[4],
    gap: theme.space[2],
    borderRadius: theme.radius.md,
    ...look,
    ...(shadows.length > 0 ? { boxShadow: shadows.join(', ') } : null),
    ...(disabled ? { opacity: DISABLED_OPACITY } : null),
    ...focusRing(theme, focused),
    // Sobre o frame, o anel de foco usa frame-accent (o focus azul some no escuro).
    ...(focused && onFrame ? { outlineColor: colors.frameAccent } : null),
    ...webTransition('background-color, box-shadow', theme.motion.hover),
  };
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  Icon,
  IconEnd,
  size = 'regular',
  accessibilityRole = 'button',
  href,
  hrefAttrs,
  disabled = false,
  loading = false,
  accessibilityLabel,
  testID,
}: ButtonProps) {
  const theme = useTheme();
  const reducedMotion = useReducedMotion();
  const { focusVisible, onFocus, onBlur } = useFocusVisible();
  const [hovered, setHovered] = useState(false);
  // Valor animado criado uma vez (useState em vez de useRef: é lido no render).
  const [scale] = useState(() => new Animated.Value(1));
  const inactive = disabled || loading;
  const textColor = textColors[variant];

  function animateScale(to: number) {
    if (reducedMotion) return;
    Animated.timing(scale, {
      toValue: to,
      duration: theme.motion.press,
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  }

  return (
    <Animated.View
      testID={testID ? `${testID}-scale` : undefined}
      style={[styles.wrapper, { transform: [{ scale }] }]}
    >
      <Pressable
        accessibilityRole={accessibilityRole}
        // `href` e `hrefAttrs` são do react-native-web (não estão nos tipos do RN).
        {...(href ? ({ href, hrefAttrs } as object) : null)}
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityState={{ disabled: inactive, busy: loading }}
        disabled={inactive}
        onPress={onPress}
        onPressIn={() => animateScale(PRESSED_SCALE)}
        onPressOut={() => animateScale(1)}
        onHoverIn={() => setHovered(true)}
        onHoverOut={() => setHovered(false)}
        onFocus={onFocus}
        onBlur={onBlur}
        testID={testID}
        style={({ pressed }) =>
          buttonStyle(theme, { variant, pressed, disabled, focused: focusVisible, hovered, size })
        }
      >
        {loading ? (
          <ActivityIndicator color={theme.colors[textColor]} testID="button-loading" />
        ) : (
          <>
            {Icon ? (
              <Icon
                aria-hidden
                color={theme.colors[textColor]}
                size={theme.typography.heading.style.lineHeight}
                strokeWidth={theme.line.icon}
              />
            ) : null}
            <Text variant={size === 'large' ? 'bodyStrong' : 'label'} bold color={textColor}>
              {label}
            </Text>
            {IconEnd ? (
              <IconEnd
                aria-hidden
                color={theme.colors[textColor]}
                size={theme.typography.label.style.lineHeight}
                strokeWidth={theme.line.icon}
              />
            ) : null}
          </>
        )}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrapper: { alignSelf: 'stretch' },
  base: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
});
