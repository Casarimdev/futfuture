import {
  GUARDIAN_PAGE_MESSAGES,
  guardianLinkExpiryLabel,
  joinPtBr,
  type GuardianPage,
} from '@futfuture/shared';
import Head from 'expo-router/head';
import { Hourglass, Link2Off, WifiOff, type LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Avatar, Button, Card, EmptyState, Skeleton, Text } from '../components';
import { SchoolThemeProvider, useTheme } from '../theme';
import { GuardianInvoicesSection } from './GuardianInvoices';
import type { GuardianPageState } from './useGuardianPage';

interface GuardianPageViewProps {
  state: GuardianPageState;
  onRetry: () => void;
}

/**
 * Página do responsável (tarefa 17): o cabeçalho na cor da escola, a saudação, as cobranças com
 * o Pix (bloco 2) e os filhos. Presença e comunicados entram no bloco 3. Link que não vale,
 * muitas tentativas e sem conexão: uma frase do que fazer, sem nada da escola (não revela se o
 * link existiu).
 */
export function GuardianPageView({ state, onRetry }: GuardianPageViewProps) {
  if (state.status === 'ready') {
    return (
      <SchoolThemeProvider schoolColor={state.page.school.brandColor}>
        <ReadyPage page={state.page} onRefresh={onRetry} refreshing={state.refreshing ?? false} />
      </SchoolThemeProvider>
    );
  }
  return <StatusPage state={state} onRetry={onRetry} />;
}

/** Fundo da página e a coluna central (até `size-content-max`, como as telas de entrada). */
function PageFrame({ top, children }: { top?: ReactNode; children: ReactNode }) {
  const theme = useTheme();
  return (
    <SafeAreaView
      edges={['bottom', 'left', 'right']}
      style={[styles.fill, { backgroundColor: theme.colors.surface }]}
    >
      <Head>
        <meta name="robots" content="noindex" />
      </Head>
      <ScrollView testID="guardian-page" contentContainerStyle={{ paddingBottom: theme.space[8] }}>
        {top}
        <View
          style={{
            width: '100%',
            maxWidth: theme.size.contentMax,
            alignSelf: 'center',
            paddingHorizontal: theme.space[4],
            paddingTop: theme.space[6],
            gap: theme.space[6],
          }}
        >
          {children}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function SchoolHeader({ name }: { name: string }) {
  const theme = useTheme();
  return (
    <View style={{ backgroundColor: theme.colors.school }}>
      <SafeAreaView edges={['top']}>
        <View
          style={[
            styles.row,
            {
              width: '100%',
              maxWidth: theme.size.contentMax,
              alignSelf: 'center',
              paddingHorizontal: theme.space[4],
              paddingVertical: theme.space[6],
              gap: theme.space[3],
            },
          ]}
        >
          {/* O escudo da escola entra no bloco 4; até lá, as iniciais. */}
          <SchoolBadge name={name} />
          <Text variant="title" color="onSchool" accessibilityRole="header" style={styles.shrink}>
            {name}
          </Text>
        </View>
      </SafeAreaView>
    </View>
  );
}

/** Iniciais da escola sobre o cabeçalho: o contrário do cabeçalho (fundo `onSchool`). */
function SchoolBadge({ name }: { name: string }) {
  const theme = useTheme();
  return (
    <View
      style={{
        borderRadius: theme.radius.pill,
        borderWidth: theme.line.focus,
        borderColor: theme.colors.onSchool,
      }}
    >
      <Avatar name={name} tone="solid" />
    </View>
  );
}

function ReadyPage({
  page,
  onRefresh,
  refreshing,
}: {
  page: GuardianPage;
  onRefresh: () => void;
  refreshing: boolean;
}) {
  const theme = useTheme();
  const { school, guardian, children } = page;
  const names = children.map((child) => child.firstName);
  return (
    <PageFrame top={<SchoolHeader name={school.name} />}>
      <Head>
        <title>{school.name}</title>
      </Head>
      <View style={{ gap: theme.space[2] }}>
        <Text variant="title" accessibilityRole="header">
          {guardian.firstName ? `Oi, ${guardian.firstName}!` : 'Oi!'}
        </Text>
        <Text color="inkMuted">
          {names.length > 0
            ? `Aqui você acompanha ${joinPtBr(names)} na ${school.name}.`
            : `Nenhum aluno ativo neste cadastro da ${school.name} no momento. Qualquer dúvida, fale com a escola.`}
        </Text>
      </View>
      <GuardianInvoicesSection
        invoices={page.invoices}
        timeZone={school.timezone}
        onRefresh={onRefresh}
        refreshing={refreshing}
      />
      {children.length > 0 ? (
        <Card hoverable={false} style={{ gap: theme.space[3] }}>
          <Text variant="heading" accessibilityRole="header">
            {children.length === 1 ? 'Aluno' : 'Alunos'}
          </Text>
          {children.map((child) => (
            <View key={child.id} style={[styles.row, { gap: theme.space[3] }]}>
              <Avatar name={child.firstName} />
              <Text variant="bodyStrong" style={styles.shrink}>
                {child.firstName}
              </Text>
            </View>
          ))}
        </Card>
      ) : null}
      <Text variant="caption" color="inkMuted">
        Este link vale até {guardianLinkExpiryLabel(page.expiresAt, school.timezone)}. Depois disso,
        use o link da mensagem mais recente da escola.
      </Text>
    </PageFrame>
  );
}

const STATUS: Record<
  Exclude<GuardianPageState['status'], 'ready' | 'loading'>,
  { Icon: LucideIcon; message: string; retry: boolean }
> = {
  invalid: { Icon: Link2Off, message: GUARDIAN_PAGE_MESSAGES.invalid, retry: false },
  limited: { Icon: Hourglass, message: GUARDIAN_PAGE_MESSAGES.tooManyAttempts, retry: false },
  network: { Icon: WifiOff, message: GUARDIAN_PAGE_MESSAGES.network, retry: true },
  error: { Icon: WifiOff, message: GUARDIAN_PAGE_MESSAGES.unknown, retry: true },
};

function StatusPage({
  state,
  onRetry,
}: {
  state: Exclude<GuardianPageState, { status: 'ready' }>;
  onRetry: () => void;
}) {
  const theme = useTheme();
  if (state.status === 'loading') {
    return (
      <PageFrame>
        <Skeleton accessibilityLabel="Carregando a página" rows={3} />
      </PageFrame>
    );
  }
  const { Icon, message, retry } = STATUS[state.status];
  return (
    <PageFrame>
      <Head>
        <title>Página do responsável</title>
      </Head>
      <Card hoverable={false} style={{ gap: theme.space[4] }}>
        <View accessibilityLiveRegion="polite" accessibilityRole="alert">
          <EmptyState Icon={Icon} message={message} testID={`guardian-page-${state.status}`} />
        </View>
        {retry ? <Button label="Tentar de novo" onPress={onRetry} /> : null}
      </Card>
    </PageFrame>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  shrink: { flexShrink: 1 },
});
