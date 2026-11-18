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
import SearchScreen from '../src/app/(app)/busca';
import ClassGroupsScreen from '../src/app/(app)/turmas/index';
import NewClassGroupScreen from '../src/app/(app)/turmas/nova';
import ClassGroupScreen from '../src/app/(app)/turmas/[id]/index';
import EditClassGroupScreen from '../src/app/(app)/turmas/[id]/editar';
import StudentsScreen from '../src/app/(app)/alunos/index';
import NewStudentScreen from '../src/app/(app)/alunos/novo';
import ImportStudentsScreen from '../src/app/(app)/alunos/importar';
import StudentScreen from '../src/app/(app)/alunos/[id]/index';
import StudentClassGroupScreen from '../src/app/(app)/alunos/[id]/turma';
import StudentTuitionScreen from '../src/app/(app)/alunos/[id]/mensalidade';
import ImportTuitionScreen from '../src/app/(app)/alunos/importar-mensalidades';
import ClassGroupTuitionScreen from '../src/app/(app)/turmas/[id]/mensalidade';
import TeamScreen from '../src/app/(app)/equipe';
import SettingsScreen from '../src/app/(app)/configuracoes';
import FinanceScreen from '../src/app/(app)/financeiro/index';
import InvoiceScreen from '../src/app/(app)/financeiro/[id]';
import NotificationFailuresScreen from '../src/app/(app)/financeiro/nao-receberam';
import MyDataScreen from '../src/app/(app)/meus-dados';
import AnnouncementsScreen from '../src/app/(app)/comunicados/index';
import NewAnnouncementScreen from '../src/app/(app)/comunicados/novo';
import AnnouncementScreen from '../src/app/(app)/comunicados/[id]';
import AttendanceHomeScreen from '../src/app/(app)/chamada/index';
import AttendanceScreen from '../src/app/(app)/chamada/[classGroupId]/[date]';
import EntryRoute from '../src/app/index';
import NotFoundRoute from '../src/app/+not-found';
import InviteRoute from '../src/app/convite/[token]';
import GuardianPageRoute from '../src/app/responsavel';
import ComponentCatalogRoute from '../src/app/dev/componentes';
import DevScreensRoute from '../src/app/dev/telas';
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
      'convite/[token]': InviteRoute,
      responsavel: GuardianPageRoute,
      '(app)/_layout': SignedInLayout,
      '(app)/inicio': HomeScreen,
      '(app)/busca': SearchScreen,
      '(app)/turmas/index': ClassGroupsScreen,
      '(app)/turmas/nova': NewClassGroupScreen,
      '(app)/turmas/[id]/index': ClassGroupScreen,
      '(app)/turmas/[id]/editar': EditClassGroupScreen,
      '(app)/alunos/index': StudentsScreen,
      '(app)/alunos/novo': NewStudentScreen,
      '(app)/alunos/importar': ImportStudentsScreen,
      '(app)/alunos/[id]/index': StudentScreen,
      '(app)/alunos/[id]/turma': StudentClassGroupScreen,
      '(app)/alunos/[id]/mensalidade': StudentTuitionScreen,
      '(app)/alunos/importar-mensalidades': ImportTuitionScreen,
      '(app)/turmas/[id]/mensalidade': ClassGroupTuitionScreen,
      '(app)/equipe': TeamScreen,
      '(app)/configuracoes': SettingsScreen,
      '(app)/financeiro/index': FinanceScreen,
      '(app)/financeiro/[id]': InvoiceScreen,
      '(app)/financeiro/nao-receberam': NotificationFailuresScreen,
      '(app)/meus-dados': MyDataScreen,
      '(app)/comunicados/index': AnnouncementsScreen,
      '(app)/comunicados/novo': NewAnnouncementScreen,
      '(app)/comunicados/[id]': AnnouncementScreen,
      '(app)/chamada/index': AttendanceHomeScreen,
      '(app)/chamada/[classGroupId]/[date]': AttendanceScreen,
      'dev/componentes': ComponentCatalogRoute,
      'dev/telas': DevScreensRoute,
    },
    { initialUrl },
  );
}
