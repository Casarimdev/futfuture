import { useRouter, type Href } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { focusRing, useTheme } from '../theme';
import { Text } from './Text';

export interface TopBarAction {
  /** Diz o que acontece ("Editar"). */
  label: string;
  onPress: () => void;
}

interface TopBarProps {
  /** Título da tela. */
  title: string;
  /** Para onde a seta leva quando não há tela anterior (link aberto direto na web). */
  fallbackHref?: Href;
  /** Ação opcional à direita, em texto. A ação principal da tela continua sendo um Button. */
  action?: TopBarAction;
}

/**
 * Barra das telas internas: seta "Voltar" (44×44) à esquerda, título e uma ação opcional à
 * direita. O início e as telas de login não usam.
 */
export function TopBar({ title, fallbackHref = '/inicio', action }: TopBarProps) {
  const theme = useTheme();
  const router = useRouter();
  const [backFocused, setBackFocused] = useState(false);
  const [actionFocused, setActionFocused] = useState(false);
  const touch = { minWidth: theme.size.touch, minHeight: theme.size.touch };

  function goBack() {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace(fallbackHref);
    }
  }

  return (
    <View style={[styles.bar, { gap: theme.space[2], minHeight: theme.size.touch }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Voltar"
        onPress={goBack}
        onFocus={() => setBackFocused(true)}
        onBlur={() => setBackFocused(false)}
        testID="top-bar-back"
        style={[
          styles.center,
          touch,
          {
            borderRadius: theme.radius.md,
            // A área de toque passa do ícone; a margem negativa põe a seta (o desenho) na mesma
            // linha da borda esquerda do conteúdo.
            marginLeft: -(theme.size.touch - theme.size.icon) / 2,
          },
          focusRing(theme, backFocused),
        ]}
      >
        <ArrowLeft color={theme.colors.ink} size={theme.size.icon} strokeWidth={theme.line.icon} />
      </Pressable>
      <Text variant="title" accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
      {action ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={action.label}
          onPress={action.onPress}
          onFocus={() => setActionFocused(true)}
          onBlur={() => setActionFocused(false)}
          style={[
            styles.center,
            touch,
            { paddingHorizontal: theme.space[2], borderRadius: theme.radius.md },
            focusRing(theme, actionFocused),
          ]}
        >
          <Text variant="label" bold color="brand">
            {action.label}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center' },
  center: { alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1 },
});
