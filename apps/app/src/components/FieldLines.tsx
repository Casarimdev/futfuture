import { useEffect, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import Svg, { Circle, Line, Rect } from 'react-native-svg';
import { useReducedMotion, useTheme } from '../theme';

// Desenho de um campo visto de cima, repetido na horizontal. São coordenadas da ilustração
// (não tamanhos da interface): um campo por bloco de 640 × 260.
const TILE_WIDTH = 640;
const TILE_HEIGHT = 260;
const PITCH = { x: 20, y: 20, width: 600, height: 220 };
const BOX = { width: 84, height: 120 };
const CIRCLE_RADIUS = 56;

interface FieldLinesProps {
  /** Linhas andando devagar para a esquerda. Só na web larga; no celular ficam paradas. */
  animate?: boolean;
}

/**
 * Linhas de campo no fundo do topo escuro (traço `frame-pattern`). Decorativo: fora da leitura de
 * tela e do toque. Com "reduzir movimento", sempre paradas.
 */
export function FieldLines({ animate = false }: FieldLinesProps) {
  const theme = useTheme();
  const reducedMotion = useReducedMotion();
  const [width, setWidth] = useState(0);
  // Valor animado criado uma vez (useState em vez de useRef: é lido no render).
  const [offset] = useState(() => new Animated.Value(0));
  const moving = animate && !reducedMotion;

  useEffect(() => {
    if (!moving) {
      offset.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.timing(offset, {
        toValue: -TILE_WIDTH,
        duration: theme.motion.fieldLines,
        easing: Easing.linear,
        useNativeDriver: Platform.OS !== 'web',
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [moving, offset, theme.motion.fieldLines]);

  // Um bloco a mais para cobrir o espaço que abre enquanto as linhas andam.
  const tiles = Math.ceil(width / TILE_WIDTH) + 1;
  const stroke = theme.colors.framePattern;
  const strokeWidth = theme.line.border;
  const midX = PITCH.x + PITCH.width / 2;
  const midY = PITCH.y + PITCH.height / 2;

  return (
    <View
      testID="field-lines"
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      aria-hidden
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={[StyleSheet.absoluteFill, styles.clip]}
    >
      <Animated.View
        testID={moving ? 'field-lines-moving' : 'field-lines-still'}
        style={[styles.row, { transform: [{ translateX: offset }] }]}
      >
        {Array.from({ length: tiles }, (_, index) => (
          <Svg key={index} width={TILE_WIDTH} height={TILE_HEIGHT}>
            <Rect {...PITCH} stroke={stroke} strokeWidth={strokeWidth} fill="none" />
            <Line
              x1={midX}
              y1={PITCH.y}
              x2={midX}
              y2={PITCH.y + PITCH.height}
              stroke={stroke}
              strokeWidth={strokeWidth}
            />
            <Circle
              cx={midX}
              cy={midY}
              r={CIRCLE_RADIUS}
              stroke={stroke}
              strokeWidth={strokeWidth}
              fill="none"
            />
            <Rect
              x={PITCH.x}
              y={midY - BOX.height / 2}
              width={BOX.width}
              height={BOX.height}
              stroke={stroke}
              strokeWidth={strokeWidth}
              fill="none"
            />
            <Rect
              x={PITCH.x + PITCH.width - BOX.width}
              y={midY - BOX.height / 2}
              width={BOX.width}
              height={BOX.height}
              stroke={stroke}
              strokeWidth={strokeWidth}
              fill="none"
            />
          </Svg>
        ))}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  row: { flexDirection: 'row' },
});
