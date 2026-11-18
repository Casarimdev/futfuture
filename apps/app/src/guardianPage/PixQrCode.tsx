import qrcode from 'qrcode-generator';
import { useMemo } from 'react';
import Svg, { Path, Rect } from 'react-native-svg';
import { useTheme } from '../theme';

/** Margem branca em volta do QR Code, em módulos (o mínimo que os leitores pedem). */
const QUIET_ZONE = 4;

/**
 * Matriz do QR Code (verdadeiro = módulo escuro) com correção de erro M. O conteúdo é o próprio
 * Pix copia e cola (ASCII), então o modo byte padrão da biblioteca serve.
 */
export function qrMatrix(text: string): boolean[][] {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const size = qr.getModuleCount();
  return Array.from({ length: size }, (_, row) =>
    Array.from({ length: size }, (_, col) => qr.isDark(row, col)),
  );
}

/** Um caminho SVG só: cada sequência de módulos escuros numa linha vira um retângulo. */
export function qrPath(matrix: readonly (readonly boolean[])[], margin = QUIET_ZONE): string {
  const parts: string[] = [];
  matrix.forEach((cells, row) => {
    let col = 0;
    while (col < cells.length) {
      if (!cells[col]) {
        col += 1;
        continue;
      }
      const start = col;
      while (col < cells.length && cells[col]) col += 1;
      parts.push(`M${start + margin} ${row + margin}h${col - start}v1h${start - col}z`);
    }
  });
  return parts.join('');
}

interface PixQrCodeProps {
  copyPaste: string;
  /** Para o leitor de tela ("QR Code do Pix de R$ 150,00"). */
  accessibilityLabel: string;
}

/**
 * QR Code do Pix, desenhado com o react-native-svg a partir da matriz (`qrcode-generator`).
 * Escuro sobre o fundo do cartão, com a margem que os leitores pedem; ocupa a largura disponível
 * até a metade da coluna da página.
 */
export function PixQrCode({ copyPaste, accessibilityLabel }: PixQrCodeProps) {
  const theme = useTheme();
  const matrix = useMemo(() => qrMatrix(copyPaste), [copyPaste]);
  const side = matrix.length + QUIET_ZONE * 2;
  return (
    <Svg
      testID="pix-qr-code"
      viewBox={`0 0 ${side} ${side}`}
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
      aria-label={accessibilityLabel}
      role="img"
      style={{ width: '100%', maxWidth: theme.size.contentMax / 2, aspectRatio: 1 }}
    >
      <Rect x={0} y={0} width={side} height={side} fill={theme.colors.surfaceRaised} />
      <Path d={qrPath(matrix)} fill={theme.colors.ink} />
    </Svg>
  );
}
