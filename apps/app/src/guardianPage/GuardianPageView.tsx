import {
  GUARDIAN_PAGE_MESSAGES,
  guardianLinkExpiryLabel,
  isPageAccepted,
  joinPtBr,
  type GuardianPage,
} from '@futfuture/shared';
import Head from 'expo-router/head';
import { Hourglass, Link2Off, WifiOff, type LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Card, EmptyState, Skeleton, Text } from '../components';
import { SchoolThemeProvider, useTheme } from '../theme';
import { GuardianAnnouncementsSection } from './GuardianAnnouncements';
import { GuardianConsentGate, GuardianWhatsAppCard, type SendConsent } from './GuardianConsent';
import { GuardianAttendanceSection } from './GuardianAttendance';
import { OpenInvoicesSection, PaymentsSection } from './GuardianInvoices';
import { SchoolHeader } from './SchoolHeader';
import type { GuardianPageState } from './useGuardianPage';

interface GuardianPageViewProps {
  state: GuardianPageState;
  onRetry: () => void;
  /** Grava o aceite dos termos e a decisão do WhatsApp (com o token, quem monta a tela decide). */
  onSendConsent?: SendConsent;
}

const NO_CONSENT: SendConsent = async () => ({ status: 'error' });

/**
 * Página do responsável (tarefa 17): o cabeçalho na cor da escola, a saudação, as mensalidades
 * em aberto com o Pix, a presença do mês de cada filho, os comunicados, os pagamentos e o rodapé
 * "feito com FUTFuture". Link que não vale, muitas tentativas e sem conexão: uma frase do que
 * fazer, sem nada da escola (não revela se o link existiu).
 */
export function GuardianPageView({
  state,
  onRetry,
  onSendConsent = NO_CONSENT,
}: GuardianPageViewProps) {
  if (state.status === 'ready') {
    return (
      <SchoolThemeProvider schoolColor={state.page.school.brandColor}>
        <ReadyPage
          page={state.page}
          onRefresh={onRetry}
          refreshing={state.refreshing ?? false}
          onSendConsent={onSendConsent}
        />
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

function ReadyPage({
  page,
  onRefresh,
  refreshing,
  onSendConsent,
}: {
  page: GuardianPage;
  onRefresh: () => void;
  refreshing: boolean;
  onSendConsent: SendConsent;
}) {
  const theme = useTheme();
  const { school, guardian, children } = page;
  const names = children.map((child) => child.firstName);
  const greeting = (
    <Text variant="title" accessibilityRole="header">
      {guardian.firstName ? `Oi, ${guardian.firstName}!` : 'Oi!'}
    </Text>
  );
  const footer = (
    // A escola em primeiro plano: o FUTFuture só no rodapé, discreto.
    <Text variant="caption" color="inkMuted" style={styles.center}>
      feito com FUTFuture
    </Text>
  );

  // Primeiro acesso (ou termos novos): só o aceite, sem nenhum dado da criança.
  if (!isPageAccepted(page)) {
    return (
      <PageFrame top={<SchoolHeader name={school.name} logoUrl={school.logoUrl} />}>
        <Head>
          <title>{school.name}</title>
        </Head>
        {greeting}
        <GuardianConsentGate
          consent={page.consent}
          schoolName={school.name}
          onSend={onSendConsent}
          onDone={onRefresh}
        />
        {footer}
      </PageFrame>
    );
  }

  return (
    <PageFrame top={<SchoolHeader name={school.name} logoUrl={school.logoUrl} />}>
      <Head>
        <title>{school.name}</title>
      </Head>
      <View style={{ gap: theme.space[2] }}>
        {greeting}
        <Text color="inkMuted">
          {names.length > 0
            ? `Aqui você acompanha ${joinPtBr(names)} na ${school.name}.`
            : `Nenhum aluno ativo neste cadastro da ${school.name} no momento. Qualquer dúvida, fale com a escola.`}
        </Text>
      </View>
      <OpenInvoicesSection
        invoices={page.invoices}
        timeZone={school.timezone}
        onRefresh={onRefresh}
        refreshing={refreshing}
      />
      <GuardianAttendanceSection attendance={page.attendance} />
      <GuardianAnnouncementsSection
        announcements={page.announcements}
        timeZone={school.timezone}
        today={page.attendance.today}
      />
      <PaymentsSection invoices={page.invoices} timeZone={school.timezone} />
      <GuardianWhatsAppCard
        allowed={page.consent.whatsappAllowed}
        onSend={onSendConsent}
        onDone={onRefresh}
      />
      <Text variant="caption" color="inkMuted">
        Este link vale até {guardianLinkExpiryLabel(page.expiresAt, school.timezone)}. Depois disso,
        use o link da mensagem mais recente da escola.
      </Text>
      {footer}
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
  center: { textAlign: 'center' },
});
