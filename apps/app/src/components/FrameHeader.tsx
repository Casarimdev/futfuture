import { useRouter, type Href } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaTop } from './safeArea';
import { useLayoutMode } from '../frame/useLayoutMode';
import { useFocusVisible, useTheme } from '../theme';
import { FieldLines } from './FieldLines';
import { NotificationsButton } from './NotificationsButton';
import { ProgressBar } from './ProgressBar';
import { SearchField } from './SearchField';
import { Text } from './Text';

export interface FrameScore {
  value: number;
  total: number;
  /** Para o leitor de tela ("11 de 12 presentes"). */
  accessibilityLabel: string;
}

interface FrameHeaderProps {
  /** Linha pequena em `frame-accent` acima do título ("Chamada · Ter, 4 nov"). */
  eyebrow?: string;
  /** Para o leitor de tela, quando o `eyebrow` abrevia ("Chamada, terça-feira, 4 de novembro"). */
  eyebrowAccessibilityLabel?: string;
  /**
   * Linha pequena em caixa alta e `label` nos dois layouts (a data do início: igual na web e no
   * celular). Sem isso, no celular ela fica em `body-strong` sem caixa alta ("Chamada · Ter").
   */
  eyebrowCaps?: boolean;
  /** Título da tela ("Alunos"), em Inter 700: `title-xl` na web larga, `title` no celular. */
  title: string;
  /** Celular: título em Barlow `display-lg` (só o nome da turma no topo da chamada). */
  displayTitle?: boolean;
  /** Abaixo do título ("8h às 9h"). */
  subtitle?: string;
  /** Placar à direita ("11/12") e a barra de progresso embaixo. */
  score?: FrameScore;
  /** Texto de apoio no rodapé do topo. */
  note?: string;
  /** Mostra o voltar. Desligue nas telas raiz (Início, Chamada, Turmas, Alunos). */
  back?: boolean;
  /** Para onde o voltar leva quando não há tela anterior (link aberto direto na web). */
  fallbackHref?: Href;
  /** Ações da tela sobre o frame (`Button` `primaryOnFrame` e `ghostOnFrame`). */
  actions?: ReactNode;
  /** No celular, mostra a busca e o sininho no alto (início). Na web larga, aparecem sempre. */
  search?: boolean;
  /** Web larga: espaço embaixo para os primeiros cartões subirem por cima do topo. */
  overlap?: boolean;
  children?: ReactNode;
}

/**
 * Topo da direção A (fundo `frame`). Na web larga: linhas de campo no fundo, busca e sininho em
 * cima, título em Inter `title-xl` e as ações à direita. No celular: voltar 44×44, título em
 * `title` (Barlow só no nome da turma da chamada), placar, e as ações embaixo do título.
 */
export function FrameHeader({
  eyebrow,
  eyebrowAccessibilityLabel,
  eyebrowCaps = false,
  title,
  displayTitle = false,
  subtitle,
  score,
  note,
  back = true,
  fallbackHref = '/inicio',
  actions,
  search = false,
  overlap = false,
  children,
}: FrameHeaderProps) {
  const theme = useTheme();
  const wide = useLayoutMode() === 'wide';
  const safeTop = useSafeAreaTop();
  const progress = score && score.total > 0 ? score.value / score.total : 0;

  const eyebrowRow =
    back || eyebrow ? (
      <View style={[styles.row, { gap: theme.space[2] }]}>
        {back ? <BackButton fallbackHref={fallbackHref} /> : null}
        {eyebrow ? (
          <Text
            variant={wide || eyebrowCaps ? 'label' : 'bodyStrong'}
            color="frameAccent"
            accessibilityLabel={eyebrowAccessibilityLabel}
            style={[styles.fill, (wide || eyebrowCaps) && styles.upper]}
          >
            {eyebrow}
          </Text>
        ) : null}
      </View>
    ) : null;

  const scoreView = score ? (
    <View
      accessible
      accessibilityLabel={score.accessibilityLabel}
      testID="frame-header-score"
      style={styles.score}
    >
      <Text variant="displayXl" color="onFrame" tabular>
        {score.value}
      </Text>
      <Text variant="displayMd" color="onFrameMuted" tabular>
        /{score.total}
      </Text>
    </View>
  ) : null;

  const actionsView = actions ? (
    <View testID="frame-header-actions" style={[styles.actions, { gap: theme.space[3] }]}>
      {actions}
    </View>
  ) : null;

  const searchRow = (
    <View style={[styles.row, { gap: theme.space[3] }]}>
      <View style={styles.fill}>
        <SearchField
          mode={wide ? 'inline' : 'launcher'}
          shortcutHint={wide && Platform.OS === 'web'}
        />
      </View>
      <NotificationsButton />
    </View>
  );

  return (
    // As linhas de campo se recortam sozinhas; balões (busca, avisos) saem na camada de cima.
    <View testID="frame-header" style={{ backgroundColor: theme.colors.frame }}>
      {/* Só na web larga; no celular o topo fica liso. */}
      {wide ? <FieldLines animate={Platform.OS === 'web'} /> : null}
      {/* Abaixo da barra de status e do relógio (área segura de cima). */}
      <View testID="frame-header-safe" style={{ paddingTop: safeTop }}>
        <View
          testID="frame-header-body"
          style={{
            paddingHorizontal: wide ? theme.space[10] : theme.space[4],
            paddingTop: wide ? theme.space[6] : theme.space[2],
            paddingBottom:
              (wide ? theme.space[8] : theme.space[5]) + (wide && overlap ? theme.space[16] : 0),
            gap: wide ? theme.space[5] : theme.space[3],
            width: '100%',
            maxWidth: wide ? theme.size.pageMax + 2 * theme.space[10] : undefined,
            alignSelf: 'center',
          }}
        >
          {wide || search ? searchRow : null}
          {wide ? (
            // Título e ações dividem a linha; sem `size-column-min` para o título (ex.: 768 px com
            // menu lateral), as ações descem para baixo dele, em vez de espremer o texto.
            <View style={[styles.row, styles.bottom, styles.wrapRow, { gap: theme.space[6] }]}>
              <View
                style={[
                  styles.titleColumn,
                  { flexBasis: theme.size.columnMin, gap: theme.space[1] },
                ]}
              >
                {eyebrowRow}
                <Text variant="titleXl" color="onFrame" accessibilityRole="header">
                  {title}
                </Text>
                {subtitle ? <Text color="onFrameMuted">{subtitle}</Text> : null}
              </View>
              {scoreView}
              {actionsView}
            </View>
          ) : (
            <>
              {eyebrowRow}
              <View style={[styles.row, { gap: theme.space[3] }]}>
                <View style={styles.fill}>
                  <Text
                    variant={displayTitle ? 'displayLg' : 'title'}
                    color="onFrame"
                    accessibilityRole="header"
                  >
                    {title}
                  </Text>
                  {subtitle ? <Text color="onFrameMuted">{subtitle}</Text> : null}
                </View>
                {scoreView}
              </View>
              {actionsView}
            </>
          )}

          {score ? (
            <ProgressBar value={progress} tone="frame" testID="frame-header-progress" />
          ) : null}
          {note ? <Text color="onFrameMuted">{note}</Text> : null}
          {children}
        </View>
      </View>
    </View>
  );
}

function BackButton({ fallbackHref }: { fallbackHref: Href }) {
  const theme = useTheme();
  const router = useRouter();
  const { focusVisible, onFocus, onBlur } = useFocusVisible();

  function goBack() {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace(fallbackHref);
    }
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Voltar"
      onPress={goBack}
      onFocus={onFocus}
      onBlur={onBlur}
      testID="frame-header-back"
      style={[
        styles.center,
        {
          minWidth: theme.size.touch,
          minHeight: theme.size.touch,
          borderRadius: theme.radius.md,
          marginLeft: -(theme.size.touch - theme.size.icon) / 2,
        },
        // Sobre o frame, o anel de foco usa frame-accent (o focus azul some no escuro).
        focusVisible && {
          outlineColor: theme.colors.frameAccent,
          outlineWidth: theme.line.focus,
          outlineStyle: 'solid',
        },
      ]}
    >
      <ChevronLeft
        color={theme.colors.onFrame}
        size={theme.size.icon}
        strokeWidth={theme.line.icon}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  bottom: { alignItems: 'flex-end' },
  center: { alignItems: 'center', justifyContent: 'center' },
  fill: { flex: 1 },
  wrapRow: { flexWrap: 'wrap' },
  titleColumn: { flexGrow: 1, flexShrink: 1 },
  upper: { textTransform: 'uppercase' },
  score: { flexDirection: 'row', alignItems: 'baseline' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
});
