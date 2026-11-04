import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { AuthProvider, useAuth } from '../auth/AuthProvider';
import { ThemeProvider, useTheme } from '../theme';
import { fontAssets } from '../theme/fontAssets';

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts(fontAssets);

  // Espera as fontes para não piscar a fonte do sistema. Se falharem, segue com a do sistema.
  if (!fontsLoaded && !fontError) {
    return null;
  }

  return (
    <ThemeProvider>
      <AuthProvider>
        <RootNavigator />
      </AuthProvider>
    </ThemeProvider>
  );
}

/**
 * Quem vê o quê ("/" decide o destino; ver src/app/index.tsx):
 * - sem sessão → entrar, criar conta, esqueci a senha;
 * - logado sem escola → onboarding (tarefa 5);
 * - logado com escola → início (/inicio).
 * O catálogo /dev/componentes fica fora dos guardas (só existe em desenvolvimento).
 */
export function RootNavigator() {
  const { initializing, session, schoolPending, hasSchool, recoveringPassword } = useAuth();

  const theme = useTheme();
  // O Stack precisa existir desde o primeiro render (senão a rota vira "não encontrada").
  // Enquanto abre, vale como "sem sessão": nenhuma tela protegida monta antes da hora.
  const signedIn = !initializing && session !== null && !schoolPending;

  return (
    <>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="index" />
        <Stack.Protected guard={!signedIn || recoveringPassword}>
          <Stack.Screen name="(auth)" />
        </Stack.Protected>
        <Stack.Protected guard={signedIn && !hasSchool}>
          <Stack.Screen name="onboarding" />
        </Stack.Protected>
        <Stack.Protected guard={signedIn && hasSchool}>
          <Stack.Screen name="(app)" />
        </Stack.Protected>
        <Stack.Screen name="dev/componentes" />
        <Stack.Screen name="+not-found" />
      </Stack>
      {initializing ? (
        // Cobre a tela enquanto lê a sessão guardada, para não piscar a tela de entrar.
        <View
          testID="auth-loading"
          style={[StyleSheet.absoluteFill, { backgroundColor: theme.colors.surface }]}
        />
      ) : null}
    </>
  );
}
