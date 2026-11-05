import { useRouter, type Href } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { Text } from './Text';

export interface FrameScore {
  value: number;
  total: number;
  /** Para o leitor de tela ("11 de 12 presentes"). */
  accessibilityLabel: string;
}

interface FrameHeaderProps {
  /** Linha pequena ao lado do voltar, em `frame-accent` ("Chamada · Ter, 4 nov"). */
  eyebrow: string;
  /** Para o leitor de tela, quando o `eyebrow` abrevia ("Chamada, terça-feira, 4 de novembro"). */
  eyebrowAccessibilityLabel?: string;
  /** Título grande (o nome da turma). */
  title: string;
  /** Abaixo do título ("8h às 9h"). */
  subtitle?: string;
  /** Placar à direita ("11/12") e a barra de progresso embaixo. */
  score?: FrameScore;
  /** Texto de apoio no rodapé do topo. */
  note?: string;
  /** Para onde o voltar leva quando não há tela anterior (link aberto direto na web). */
  fallbackHref?: Href;
  children?: ReactNode;
}

/**
 * Topo da direção A no celular: fundo `frame` até a borda de cima (área segura incluída),
 * voltar 44×44, data, título em Barlow Condensed e o placar da tela.
 */
export function FrameHeader({
  eyebrow,
  eyebrowAccessibilityLabel,
  title,
  subtitle,
  score,
  note,
  fallbackHref = '/inicio',
  children,
}: FrameHeaderProps) {
  const theme = useTheme();
  const router = useRouter();
  const [backFocused, setBackFocused] = useState(false);
  const progress = score && score.total > 0 ? score.value / score.total : 0;

  function goBack() {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace(fallbackHref);
    }
  }

  return (
    <SafeAreaView edges={['top']} style={{ backgroundColor: theme.colors.frame }}>
      <View
        testID="frame-header"
        style={{
          paddingHorizontal: theme.space[4],
          paddingTop: theme.space[2],
          paddingBottom: theme.space[5],
          gap: theme.space[3],
          width: '100%',
          maxWidth: theme.size.contentMax,
          alignSelf: 'center',
        }}
      >
        <View style={[styles.row, { gap: theme.space[2] }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Voltar"
            onPress={goBack}
            onFocus={() => setBackFocused(true)}
            onBlur={() => setBackFocused(false)}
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
              backFocused && {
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
          <Text
            variant="bodyStrong"
            color="frameAccent"
            accessibilityLabel={eyebrowAccessibilityLabel}
            style={styles.fill}
          >
            {eyebrow}
          </Text>
        </View>

        <View style={[styles.row, { gap: theme.space[3] }]}>
          <View style={styles.fill}>
            <Text variant="displayLg" color="onFrame" accessibilityRole="header">
              {title}
            </Text>
            {subtitle ? <Text color="onFrameMuted">{subtitle}</Text> : null}
          </View>
          {score ? (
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
          ) : null}
        </View>

        {score ? (
          <View
            importantForAccessibility="no-hide-descendants"
            accessibilityElementsHidden
            style={{
              height: theme.space[2],
              borderRadius: theme.radius.pill,
              backgroundColor: theme.colors.frameLine,
              overflow: 'hidden',
            }}
          >
            <View
              testID="frame-header-progress"
              style={{
                width: `${Math.round(progress * 100)}%`,
                height: '100%',
                borderRadius: theme.radius.pill,
                backgroundColor: theme.colors.frameSuccess,
              }}
            />
          </View>
        ) : null}

        {note ? <Text color="onFrameMuted">{note}</Text> : null}
        {children}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  center: { alignItems: 'center', justifyContent: 'center' },
  fill: { flex: 1 },
  score: { flexDirection: 'row', alignItems: 'baseline' },
});
