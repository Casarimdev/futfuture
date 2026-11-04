import { renderRouter } from 'expo-router/testing-library';
import { AuthProvider } from '../src/auth/AuthProvider';
import { RootNavigator } from '../src/app/_layout';
import AuthLayout from '../src/app/(auth)/_layout';
import SignInScreen from '../src/app/(auth)/entrar';
import SignUpScreen from '../src/app/(auth)/criar-conta';
import VerifyEmailScreen from '../src/app/(auth)/confirmar-email';
import ForgotPasswordScreen from '../src/app/(auth)/esqueci-a-senha';
import OnboardingScreen from '../src/app/onboarding';
import SignedInLayout from '../src/app/(app)/_layout';
import HomeScreen from '../src/app/(app)/inicio';
import ClassGroupsScreen from '../src/app/(app)/turmas/index';
import NewClassGroupScreen from '../src/app/(app)/turmas/nova';
import EditClassGroupScreen from '../src/app/(app)/turmas/[id]';
import EntryRoute from '../src/app/index';
import NotFoundRoute from '../src/app/+not-found';
import ComponentCatalogRoute from '../src/app/dev/componentes';
import { ThemeProvider } from '../src/theme';

// Layout raiz sem as fontes (o RootLayout real espera o expo-font).
function TestRootLayout() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <RootNavigator />
      </AuthProvider>
    </ThemeProvider>
  );
}

/** Renderiza o app inteiro com as rotas reais. Use com jest.mock('../src/lib/supabase'). */
export function renderApp(initialUrl = '/') {
  return renderRouter(
    {
      _layout: TestRootLayout,
      index: EntryRoute,
      '+not-found': NotFoundRoute,
      '(auth)/_layout': AuthLayout,
      '(auth)/entrar': SignInScreen,
      '(auth)/criar-conta': SignUpScreen,
      '(auth)/confirmar-email': VerifyEmailScreen,
      '(auth)/esqueci-a-senha': ForgotPasswordScreen,
      onboarding: OnboardingScreen,
      '(app)/_layout': SignedInLayout,
      '(app)/inicio': HomeScreen,
      '(app)/turmas/index': ClassGroupsScreen,
      '(app)/turmas/nova': NewClassGroupScreen,
      '(app)/turmas/[id]': EditClassGroupScreen,
      'dev/componentes': ComponentCatalogRoute,
    },
    { initialUrl },
  );
}
