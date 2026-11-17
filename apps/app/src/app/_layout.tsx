import { useFonts } from 'expo-font';
import { Stack, useGlobalSearchParams, usePathname, useSegments } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { useEffect } from 'react';
import { AuthProvider, useAuth } from '../auth/AuthProvider';
import { SchoolCheckError } from '../auth/SchoolCheckError';
import { Opening } from '../frame/Opening';
import { ThemeProvider, useTheme } from '../theme';
import { fontAssets } from '../theme/fontAssets';
import { clearPendingHref, setPendingHref } from '../lib/pendingHref';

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
        <OpeningGate />
      </AuthProvider>
    </ThemeProvider>
  );
}

/** Página do responsável (tarefa 17): a escola em primeiro plano, sem nada do app do dono. */
function useGuardianPageRoute(): boolean {
  return useSegments()[0] === 'responsavel';
}

/** Abertura animada por cima de tudo, enquanto o app carrega a sessão e a escola (tarefa 29). */
function OpeningGate() {
  const { initializing, session, schoolPending } = useAuth();
  const guardianPage = useGuardianPageRoute();
  if (guardianPage) return null;
  return <Opening loading={initializing || (session !== null && schoolPending)} />;
}

/**
 * Quem vê o quê ("/" decide o destino; ver src/app/index.tsx):
 * - sem sessão → entrar, criar conta, esqueci a senha;
 * - logado sem escola → onboarding;
 * - logado com escola → início (/inicio), ou a tela pedida (link direto, recarregar a página);
 * - logado, mas a checagem da escola falhou → "Sem conexão" por cima de tudo (nem onboarding
 *   nem início montam até a checagem dar certo).
 * O link do convite (/convite/{token}) também fica fora: a própria tela trata cada caso.
 * A página do responsável (/responsavel#<token>) também, sem a abertura nem a capa de carregando.
 * O catálogo /dev/componentes e a /dev/telas (telas com dados fictícios) ficam fora dos guardas
 * (só existem em desenvolvimento).
 */
export function RootNavigator() {
  const { initializing, session, schoolPending, schoolCheckFailed, hasSchool, recoveringPassword } =
    useAuth();

  const theme = useTheme();
  const guardianPage = useGuardianPageRoute();
  // O Stack precisa existir desde o primeiro render (senão a rota vira "não encontrada").
  // Enquanto abre, vale como "sem sessão": nenhuma tela protegida monta antes da hora (as da
  // escola ficam reconhecidas, mas o layout delas não desenha nada).
  const signedIn = !initializing && session !== null && !schoolPending;
  useRememberRequestedHref(initializing, signedIn && hasSchool);

  return (
    <>
      <View
        style={styles.fill}
        // Com a tela "Sem conexão" por cima, o que está embaixo sai da leitura de tela.
        importantForAccessibility={schoolCheckFailed ? 'no-hide-descendants' : 'auto'}
        aria-hidden={schoolCheckFailed}
      >
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Screen name="index" />
          <Stack.Protected guard={!signedIn || recoveringPassword}>
            <Stack.Screen name="(auth)" />
          </Stack.Protected>
          <Stack.Protected guard={signedIn && !hasSchool}>
            <Stack.Screen name="onboarding" />
          </Stack.Protected>
          {/* Abrindo, as telas da escola ficam liberadas só para o endereço pedido ser reconhecido
              (o layout delas não monta nada antes da hora); sem isso, ele vira "/" e se perde. */}
          <Stack.Protected guard={initializing || (signedIn && hasSchool)}>
            <Stack.Screen name="(app)" />
          </Stack.Protected>
          {/* O link do convite abre com ou sem login, com ou sem escola: a tela decide. */}
          <Stack.Screen name="convite/[token]" />
          {/* A página do responsável abre sem login: o token do link é a única chave. */}
          <Stack.Screen name="responsavel" />
          <Stack.Screen name="dev/componentes" />
          <Stack.Screen name="dev/telas" />
          <Stack.Screen name="+not-found" />
        </Stack>
      </View>
      {schoolCheckFailed ? (
        <View style={StyleSheet.absoluteFill}>
          <SchoolCheckError />
        </View>
      ) : null}
      {initializing && !guardianPage ? (
        // Cobre a tela enquanto lê a sessão guardada, para não piscar a tela de entrar.
        <View
          testID="auth-loading"
          style={[StyleSheet.absoluteFill, { backgroundColor: theme.colors.surface }]}
        />
      ) : null}
    </>
  );
}

/**
 * Enquanto o app abre, anota a tela da escola que foi pedida (ex.: recarregar em /turmas); a porta
 * de entrada leva para ela quando a pessoa tiver acesso. Endereço que não existe nem é anotado:
 * cai na tela "não encontrada", que segue a regra de sempre.
 */
function useRememberRequestedHref(initializing: boolean, canSeeSchool: boolean) {
  const segments = useSegments();
  const pathname = usePathname();
  const params = useGlobalSearchParams();
  const inSchool = segments[0] === '(app)';
  if (initializing && inSchool) {
    setPendingHref(pathname + toQuery(params, segments));
  }
  // Já aberta numa tela da escola (ficou nela, ou a porta de entrada levou): o anotado foi usado.
  const arrived = canSeeSchool && inSchool;
  useEffect(() => {
    if (arrived) clearPendingHref();
  }, [arrived]);
}

/** A query do endereço, sem os parâmetros que já estão no caminho (ex.: o `id` de /turmas/[id]). */
function toQuery(params: Record<string, string | string[] | undefined>, segments: string[]) {
  const inPath = new Set(
    segments.filter((s) => s.startsWith('[')).map((s) => s.replace(/^\[(\.\.\.)?|\]$/g, '')),
  );
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || inPath.has(key)) continue;
    for (const item of Array.isArray(value) ? value : [value]) search.append(key, item);
  }
  const query = search.toString();
  return query ? `?${query}` : '';
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
