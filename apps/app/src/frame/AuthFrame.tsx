import type { ReactNode } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Card, FieldLines, Text } from '../components';
import { useTheme } from '../theme';
import { Logo } from './Logo';
import { useLayoutMode } from './useLayoutMode';

export const AUTH_TAGLINE = 'Turmas, chamada e mensalidades da sua escolinha num lugar só.';

/**
 * Moldura das telas sem escola (entrar, criar conta, esqueci a senha, confirmar e-mail,
 * onboarding): faixa `frame` com o logo e as linhas de campo; o formulário num cartão que sobe por
 * cima da faixa. Na web larga a faixa é mais alta e traz a frase do produto; no celular, só o logo.
 */
export function AuthFrame({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const wide = useLayoutMode() === 'wide';
  const overlap = wide ? theme.space[16] : theme.space[8];

  return (
    <SafeAreaView
      edges={['bottom', 'left', 'right']}
      style={[styles.fill, { backgroundColor: theme.colors.surface }]}
    >
      <ScrollView testID="auth-frame" keyboardShouldPersistTaps="handled">
        <View style={{ backgroundColor: theme.colors.frame, overflow: 'hidden' }}>
          {wide ? <FieldLines animate={Platform.OS === 'web'} /> : null}
          <SafeAreaView edges={['top']}>
            <View
              style={{
                width: '100%',
                maxWidth: theme.size.contentMax,
                alignSelf: 'center',
                paddingHorizontal: theme.space[4],
                paddingTop: wide ? theme.space[16] : theme.space[6],
                paddingBottom: overlap + (wide ? theme.space[10] : theme.space[6]),
                gap: theme.space[3],
              }}
            >
              <Logo />
              {wide ? (
                <Text variant="title" color="onFrameMuted">
                  {AUTH_TAGLINE}
                </Text>
              ) : null}
            </View>
          </SafeAreaView>
        </View>
        <View
          style={{
            width: '100%',
            maxWidth: theme.size.contentMax,
            alignSelf: 'center',
            paddingHorizontal: theme.space[4],
            paddingBottom: theme.space[8],
            marginTop: -overlap,
          }}
        >
          <Card hoverable={false} style={{ gap: theme.space[6], padding: theme.space[5] }}>
            {children}
          </Card>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
