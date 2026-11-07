import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, View } from 'react-native';
import Svg, { G, Line } from 'react-native-svg';
import { useReducedMotion, useTheme } from '../theme';

// Medidas da ilustração, nas coordenadas do campo (1050 × 680): a arquibancada fica por fora das
// linhas, em cima e nos dois lados (embaixo é o "lado da câmera").
export const STANDS = { side: 140, top: 150 };
const FIELD = { width: 1050, height: 680 };
const ROW_GAP = 24; // distância entre fileiras
const SEAT_GAP = 22; // distância entre lugares numa fileira
const SEAT = 5; // tamanho do ponto
const FIRST_ROW = 30; // distância da primeira fileira até a linha lateral
const TOP_ROWS = 5;
const SIDE_ROWS = 4;
const TOP_BLOCKS = 6;
const SIDE_BLOCKS = 3;

export type CheerKind = 'mark' | 'save' | 'pix';
export interface Cheer {
  kind: CheerKind;
  /** Muda a cada evento: dois eventos iguais seguidos também disparam. */
  id: number;
}

interface Row {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/**
 * Blocos da arquibancada na ordem em que a "ola" passa: lado esquerdo de baixo para cima, a de cima
 * da esquerda para a direita, lado direito de cima para baixo. Cada fileira é uma linha tracejada
 * com pontas redondas (pontos), então são poucas linhas em vez de centenas de círculos.
 */
export function standBlocks(): { top: boolean; rows: Row[] }[] {
  const blocks: { top: boolean; rows: Row[] }[] = [];
  const sideSpan = FIELD.height / SIDE_BLOCKS;
  const topSpan = FIELD.width / TOP_BLOCKS;
  const side = (x: (r: number) => number, b: number) =>
    Array.from({ length: SIDE_ROWS }, (_, r) => ({
      x1: x(r),
      x2: x(r),
      y1: b * sideSpan + SEAT_GAP / 2,
      y2: (b + 1) * sideSpan - SEAT_GAP / 2,
    }));
  for (let b = SIDE_BLOCKS - 1; b >= 0; b--) {
    blocks.push({ top: false, rows: side((r) => -FIRST_ROW - r * ROW_GAP, b) });
  }
  for (let b = 0; b < TOP_BLOCKS; b++) {
    blocks.push({
      top: true,
      rows: Array.from({ length: TOP_ROWS }, (_, r) => ({
        x1: b * topSpan + SEAT_GAP / 2,
        x2: (b + 1) * topSpan - SEAT_GAP / 2,
        y1: -FIRST_ROW - r * ROW_GAP,
        y2: -FIRST_ROW - r * ROW_GAP,
      })),
    });
  }
  for (let b = 0; b < SIDE_BLOCKS; b++) {
    blocks.push({ top: false, rows: side((r) => FIELD.width + FIRST_ROW + r * ROW_GAP, b) });
  }
  return blocks;
}

const BLOCKS = standBlocks();
/** Opacidade do bloco parado e aceso. */
const REST = 0.2;
const LIT = 0.7;
/** Quantos blocos a ola acende ao mesmo tempo (largura da onda). */
const WAVE_SPAN = 2.5;

/** Opacidade de cada bloco num ponto da ola (0 a 1): uma onda que atravessa a arquibancada. */
export function waveOpacity(index: number, progress: number, count = BLOCKS.length): number {
  const center = progress * (count + WAVE_SPAN * 2) - WAVE_SPAN;
  const intensity = Math.max(0, 1 - Math.abs(index - center) / WAVE_SPAN);
  return REST + (LIT - REST) * intensity;
}

/** Na web o setNativeProps do react-native-svg lê os atributos de `style` (fora dos tipos). */
function setOpacity(group: unknown, opacity: number) {
  (group as { setNativeProps: (props: object) => void } | null)?.setNativeProps({
    style: { opacity },
  });
}

/**
 * Arquibancada em volta do campo do hero, parada por padrão. Reage ao que o visitante faz: uma
 * ola curta ao marcar presença ou falta, uma ola completa ao salvar a chamada e a de cima acende
 * quando entra o aviso do Pix. Só anima com `animate` (web larga, com mouse, sem pausa e sem
 * "reduzir movimento"). Decorativa: fora do leitor de tela.
 */
export function HeroStands({
  fieldWidth,
  cheer,
  animate,
}: {
  /** Largura do campo desenhado (a arquibancada usa a mesma escala). */
  fieldWidth: number;
  cheer: Cheer | null;
  animate: boolean;
}) {
  const theme = useTheme();
  const reducedMotion = useReducedMotion();
  // Só o setNativeProps dos grupos é usado (atualiza a opacidade sem re-render).
  const groups = useRef<unknown[]>([]);
  const [wave] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (!cheer || !animate || reducedMotion) return;
    const pix = cheer.kind === 'pix';
    const nodes = groups.current;
    const id = wave.addListener(({ value }) => {
      nodes.forEach((group, index) => {
        const block = BLOCKS[index];
        if (!block) return;
        // Pix: a arquibancada de cima acende e apaga junta; senão, a ola atravessa.
        const opacity = pix
          ? block.top
            ? REST + (LIT - REST) * Math.sin(value * Math.PI)
            : REST
          : waveOpacity(index, value);
        setOpacity(group, opacity);
      });
    });
    wave.setValue(0);
    const duration =
      cheer.kind === 'save'
        ? theme.motion.reveal * 1.4
        : cheer.kind === 'mark'
          ? theme.motion.reveal * 0.7
          : theme.motion.reveal * 0.6;
    const animation = Animated.timing(wave, {
      toValue: 1,
      duration,
      easing: Easing.inOut(Easing.quad),
      // Opacidade de grupos do SVG: atualizada pelo listener, fora do driver nativo.
      useNativeDriver: false,
    });
    animation.start(() => {
      nodes.forEach((group) => setOpacity(group, REST));
    });
    return () => {
      animation.stop();
      wave.removeListener(id);
      nodes.forEach((group) => setOpacity(group, REST));
    };
  }, [animate, cheer, reducedMotion, theme.motion.reveal, wave]);

  const scale = fieldWidth / FIELD.width;
  const width = (FIELD.width + STANDS.side * 2) * scale;
  const height = (FIELD.height + STANDS.top) * scale;
  return (
    <View
      pointerEvents="none"
      testID="hero-stands"
      style={{
        position: 'absolute',
        left: -STANDS.side * scale,
        top: -STANDS.top * scale,
        width,
        height,
      }}
    >
      <Svg
        width={width}
        height={height}
        viewBox={`${-STANDS.side} ${-STANDS.top} ${FIELD.width + STANDS.side * 2} ${FIELD.height + STANDS.top}`}
      >
        {BLOCKS.map((block, index) => (
          <G
            key={index}
            ref={(node) => {
              groups.current[index] = node;
            }}
            opacity={REST}
          >
            {block.rows.map((row, r) => (
              <Line
                key={r}
                {...row}
                stroke={theme.colors.frameAccent}
                strokeWidth={SEAT}
                strokeLinecap="round"
                strokeDasharray={`0 ${SEAT_GAP}`}
              />
            ))}
          </G>
        ))}
      </Svg>
    </View>
  );
}
