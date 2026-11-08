import { createContext, useContext, useState, type ReactNode } from 'react';
import {
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Text, type TextProps } from '../components';
import { useTheme, type ColorName, type Theme, type TypographyVariant } from '../theme';

export interface LandingLayout {
  width: number;
  /** 960px ou mais: hero e abas em duas colunas, menu de seções no cabeçalho. */
  wide: boolean;
  /** Abaixo de 640px: uma coluna, títulos menores, margem 16. */
  narrow: boolean;
  /** Margem lateral do conteúdo. */
  gutter: number;
}

export function landingLayout(theme: Theme, width: number): LandingLayout {
  const narrow = width < theme.size.landingNarrow;
  return {
    width,
    wide: width >= theme.size.landingWide,
    narrow,
    gutter: narrow ? theme.space[4] : theme.space[8],
  };
}

export function useLandingLayout(): LandingLayout {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  return landingLayout(theme, width);
}

/** Respiro vertical das seções: 80 no computador, 64 no celular (como o desenho). */
export function sectionSpace(theme: Theme, narrow: boolean) {
  return narrow ? theme.space[16] : theme.space[16] + theme.space[4];
}

/** Distância entre o título da seção e o conteúdo (48 no desenho). */
export function sectionGap(theme: Theme) {
  return theme.space[8] + theme.space[4];
}

/** Padding dos cartões da landing (28 no desenho). */
export function cardPadding(theme: Theme) {
  return theme.space[6] + theme.space[1];
}

/** Coluna central com a largura máxima e as margens iguais dos dois lados. */
export function Wrap({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  const { gutter } = useLandingLayout();
  return (
    <View
      style={[
        {
          width: '100%',
          maxWidth: theme.size.landingMax,
          alignSelf: 'center',
          paddingHorizontal: gutter,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

interface HeadingProps extends TextProps {
  /** Nível do título para o leitor de tela e para a web (h1, h2, h3). */
  level: 1 | 2 | 3;
}

/** Título com nível: na web vira h1/h2/h3, no leitor de tela é anunciado como título. */
export function Heading({ level, ...props }: HeadingProps) {
  // `aria-level` é lido pelo react-native-web (vira h1/h2/h3); não está nos tipos do RN.
  const ariaLevel = { 'aria-level': level } as object;
  return <Text role="heading" {...ariaLevel} {...props} />;
}

type SectionTitleSize = 'lg' | 'md' | 'sm';

const sectionTitleVariants: Record<SectionTitleSize, TypographyVariant> = {
  lg: 'landingSection',
  md: 'landingSectionMd',
  sm: 'landingSectionSm',
};

/** Título de seção (h2). No celular, todos ficam em `landing-section-xs`. */
export function SectionTitle({
  children,
  size = 'lg',
  color = 'ink',
  align,
}: {
  children: ReactNode;
  size?: SectionTitleSize;
  color?: ColorName;
  align?: 'center';
}) {
  const { narrow } = useLandingLayout();
  return (
    <Heading
      level={2}
      variant={narrow ? 'landingSectionXs' : sectionTitleVariants[size]}
      color={color}
      style={align ? { textAlign: align } : undefined}
    >
      {children}
    </Heading>
  );
}

/** Rótulo em maiúsculas acima do título da seção. */
export function Eyebrow({ children, color = 'brand' }: { children: string; color?: ColorName }) {
  return (
    <Text variant="landingEyebrow" color={color}>
      {children}
    </Text>
  );
}

export interface GridItem {
  key: string;
  /** Quantas colunas ocupa (limitado ao número de colunas). */
  span?: number;
  node: ReactNode;
}

/** Arruma os itens em linhas, na ordem, como uma grade de CSS sem preenchimento de buracos. */
export function packRows(items: GridItem[], columns: number): GridItem[][] {
  const rows: GridItem[][] = [];
  let row: GridItem[] = [];
  let used = 0;
  for (const item of items) {
    const span = Math.min(item.span ?? 1, columns);
    if (used + span > columns && row.length > 0) {
      rows.push(row);
      row = [];
      used = 0;
    }
    row.push(item);
    used += span;
  }
  if (row.length > 0) rows.push(row);
  return rows;
}

/**
 * Grade de colunas iguais (como `grid-template-columns: repeat(n, 1fr)`): mede a largura e dá a
 * cada item `span` colunas mais os vãos entre elas, para as colunas ficarem alinhadas entre linhas.
 */
export function Grid({
  items,
  columns,
  gap,
  stretch = true,
}: {
  items: GridItem[];
  columns: number;
  gap: number;
  /** Itens da mesma linha com a mesma altura. Padrão: sim. */
  stretch?: boolean;
}) {
  const [width, setWidth] = useState(0);
  const column = width > 0 ? (width - gap * (columns - 1)) / columns : 0;
  const rows = packRows(items, columns);
  return (
    <View
      style={{ gap }}
      onLayout={(event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width)}
    >
      {rows.map((row) => (
        <View
          key={row.map((item) => item.key).join('|')}
          style={{
            flexDirection: columns > 1 ? 'row' : 'column',
            gap,
            alignItems: stretch ? 'stretch' : 'flex-start',
          }}
        >
          {row.map((item) => {
            const span = Math.min(item.span ?? 1, columns);
            const itemWidth = column > 0 ? column * span + gap * (span - 1) : undefined;
            return (
              <View
                key={item.key}
                style={
                  columns > 1
                    ? itemWidth !== undefined
                      ? { width: itemWidth }
                      : { flex: span }
                    : null
                }
              >
                {item.node}
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

/** Seção da landing: avisa a posição para o menu rolar até ela. */
const SectionRegistry = createContext<(id: string, y: number, height: number) => void>(
  () => undefined,
);
export const SectionRegistryProvider = SectionRegistry.Provider;

export function Section({
  id,
  children,
  style,
  label,
}: {
  id?: string;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Nome da região para o leitor de tela (quando a seção não tem título visível). */
  label?: string;
}) {
  const register = useContext(SectionRegistry);
  return (
    <View
      nativeID={id}
      role={label ? 'region' : undefined}
      aria-label={label}
      style={style}
      onLayout={
        id
          ? (event) => register(id, event.nativeEvent.layout.y, event.nativeEvent.layout.height)
          : undefined
      }
    >
      {children}
    </View>
  );
}
