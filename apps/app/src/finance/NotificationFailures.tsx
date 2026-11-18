import {
  NOTIFICATION_CHANNEL_LABELS,
  NOTIFICATION_KIND_LABELS,
  joinPtBr,
  renderNotification,
  withoutConsentLabel,
  schoolToday,
  whatsAppLink,
} from '@futfuture/shared';
import { useFocusEffect } from 'expo-router';
import { Check, MessageCircleWarning } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { guardianLinkApi, type GuardianLinkApi } from '../students/guardianLinkApi';
import { WithoutConsentGroup, type WithoutConsentItem } from '../students/WithoutConsentGroup';
import type { SchoolSummary } from '../auth/AuthProvider';
import { FormMessage } from '../auth/FormMessage';
import type { Result } from '../classGroups/api';
import {
  Button,
  Card,
  EmptyState,
  FrameHeader,
  Screen,
  Skeleton,
  Tag,
  Text,
  TextLink,
} from '../components';
import { useTheme } from '../theme';
import { getNotificationFailures, type NotificationFailure } from './api';
import { shortDate } from './InvoiceRows';

// Painel "quem não recebeu" (tarefa 14, só dono e admin): responsáveis cuja última mensagem
// automática não chegou. O dono manda a mesma mensagem pelo próprio WhatsApp (link wa.me),
// sem provedor. Nada é gravado ao abrir o WhatsApp.

/** "1 responsável não recebeu…", "3 responsáveis não receberam…". */
export function failuresCountLabel(count: number): string {
  return count === 1
    ? '1 responsável não recebeu a última mensagem.'
    : `${count} responsáveis não receberam a última mensagem.`;
}

/** "Ana · Vencimento hoje · WhatsApp e E-mail · 16/11". A data é a da tentativa, no fuso da escola. */
export function failureDetail(failure: NotificationFailure, timeZone: string): string {
  const channels = joinPtBr(
    failure.channels.map((channel) => NOTIFICATION_CHANNEL_LABELS[channel]),
  );
  return [
    failure.studentName ?? 'Aluno',
    NOTIFICATION_KIND_LABELS[failure.kind],
    channels,
    shortDate(schoolToday(timeZone, new Date(failure.at))),
  ].join(' · ');
}

/**
 * A mesma mensagem que não chegou. `link`: o link da página do responsável (tarefa 17); o aviso
 * de pago sai sempre sem link, como no automático.
 */
export function failureMessage(
  failure: NotificationFailure,
  schoolName: string,
  link: string | null = null,
): string {
  return renderNotification(
    failure.kind,
    {
      guardianName: failure.guardianName ?? '',
      schoolName,
      studentName: failure.studentName ?? '',
      dueDate: failure.dueDate,
      amountCents: failure.amountCents,
    },
    failure.kind === 'paid' ? null : link,
  ).text;
}

interface FailuresCardProps {
  /** Falhas de envio. */
  count: number;
  /** Quem ainda não autorizou o WhatsApp (tarefa 17), contado à parte. */
  withoutConsent?: number;
  onOpen: () => void;
}

/** Cartão do Financeiro: só aparece quando alguém não recebeu. */
export function NotificationFailuresCard({ count, withoutConsent = 0, onOpen }: FailuresCardProps) {
  const theme = useTheme();
  return (
    <Card testID="notification-failures-card" hoverable={false}>
      <View style={[styles.cardHead, { gap: theme.space[2] }]}>
        <Text variant="heading" accessibilityRole="header" style={styles.shrink}>
          Mensagens que não chegaram
        </Text>
        {count > 0 ? <Tag label="Não chegou" tone="danger" Icon={MessageCircleWarning} /> : null}
      </View>
      {count > 0 ? <Text color="inkMuted">{failuresCountLabel(count)}</Text> : null}
      {withoutConsent > 0 ? (
        <Text color="inkMuted">{withoutConsentLabel(withoutConsent)}</Text>
      ) : null}
      <TextLink
        label="Ver quem não recebeu"
        chevron
        onPress={onOpen}
        testID="open-notification-failures"
      />
    </Card>
  );
}

export interface NotificationFailuresApi {
  getNotificationFailures: (schoolId: string) => Promise<Result<NotificationFailure[]>>;
  /** Link novo da página do responsável (tarefa 17), para ir na mensagem. */
  issueGuardianLink: GuardianLinkApi['issueGuardianLink'];
  /** Abre o WhatsApp do próprio dono com a mensagem pronta. */
  openUrl: (url: string) => Promise<void>;
}

const DEFAULT_API: NotificationFailuresApi = {
  getNotificationFailures,
  issueGuardianLink: guardianLinkApi.issueGuardianLink,
  openUrl: async (url) => {
    await Linking.openURL(url);
  },
};

const OPEN_FAILED_MESSAGE =
  'Não deu para abrir o WhatsApp. Confira se ele está instalado e tente de novo.';

type Load =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; items: NotificationFailure[] };

interface NotificationFailuresViewProps {
  school: SchoolSummary;
  api?: NotificationFailuresApi;
}

/**
 * Lista de quem não recebeu: responsável, aluno, o que não chegou (tipo, canais e data) e
 * "Mandar pelo WhatsApp". Quando nome e botão não cabem lado a lado, o botão vai para baixo.
 */
export function NotificationFailuresView({
  school,
  api = DEFAULT_API,
}: NotificationFailuresViewProps) {
  const theme = useTheme();
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const [openError, setOpenError] = useState<string | null>(null);
  const [listWidth, setListWidth] = useState<number | null>(null);
  const stacked = listWidth !== null && listWidth < theme.size.contentMax;

  const fetchAll = useCallback(async () => {
    const result = await api.getNotificationFailures(school.id);
    setLoad(
      result.error === null
        ? { status: 'ready', items: result.data }
        : { status: 'error', message: result.error },
    );
  }, [api, school.id]);

  useFocusEffect(
    useCallback(() => {
      void fetchAll();
    }, [fetchAll]),
  );

  async function send(failure: NotificationFailure, phone: string) {
    setOpenError(null);
    let link: string | null = null;
    // O aviso de pago não leva link; os outros, um link novo da página do responsável.
    if (failure.kind !== 'paid') {
      const issued = await api.issueGuardianLink(failure.guardianId);
      if (issued.error !== null) {
        setOpenError(issued.error);
        return;
      }
      link = issued.data.url;
    }
    try {
      await api.openUrl(whatsAppLink(phone, failureMessage(failure, school.name, link)));
      setOpened((previous) => new Set(previous).add(failure.guardianId));
    } catch {
      setOpenError(OPEN_FAILED_MESSAGE);
    }
  }

  let content;
  if (load.status === 'loading') {
    content = (
      <Card>
        <Skeleton accessibilityLabel="Carregando quem não recebeu" />
      </Card>
    );
  } else if (load.status === 'error') {
    content = (
      <>
        <FormMessage message={load.message} tone="error" />
        <Button
          label="Tentar de novo"
          variant="secondary"
          onPress={() => {
            setLoad({ status: 'loading' });
            void fetchAll();
          }}
        />
      </>
    );
  } else if (load.items.length === 0) {
    content = (
      <EmptyState Icon={Check} message="Todos os responsáveis receberam as últimas mensagens." />
    );
  } else {
    const failed = load.items.filter((item) => item.reason === 'failed');
    // Ainda não autorizaram o WhatsApp (tarefa 17): grupo à parte, com o link da página.
    const withoutConsent: (WithoutConsentItem & { failure: NotificationFailure })[] = load.items
      .filter((item) => item.reason === 'without_consent' && item.guardianPhone)
      .map((item) => ({
        guardianId: item.guardianId,
        name: item.guardianName ?? 'Responsável',
        phone: item.guardianPhone!,
        childrenNames: item.studentName ? [item.studentName] : [],
        failure: item,
      }));
    content = (
      <>
        <FormMessage message={openError} tone="error" />
        {failed.length > 0 ? (
          <Text color="inkMuted">
            Quando a última mensagem automática não chega, mande a mesma mensagem pelo seu WhatsApp.
          </Text>
        ) : null}
        {failed.length > 0 ? (
          <Card testID="notification-failures" hoverable={false}>
            <View onLayout={(event) => setListWidth(event.nativeEvent.layout.width)}>
              {failed.map((failure, index) => {
                const name = failure.guardianName ?? 'Responsável';
                const detail = failureDetail(failure, school.timezone);
                const isOpened = opened.has(failure.guardianId);
                let action = null;
                if (!isOpened && failure.guardianPhone) {
                  const phone = failure.guardianPhone;
                  action = (
                    <Button
                      label="Mandar pelo WhatsApp"
                      accessibilityLabel={`Mandar pelo WhatsApp para ${name}`}
                      variant="secondary"
                      onPress={() => void send(failure, phone)}
                    />
                  );
                } else if (!isOpened) {
                  action = (
                    <Text variant="caption" color="inkMuted">
                      Sem telefone cadastrado
                    </Text>
                  );
                }
                return (
                  <View
                    key={failure.guardianId}
                    testID={`failure-${failure.guardianId}`}
                    style={[
                      stacked ? styles.stacked : styles.row,
                      {
                        gap: stacked ? theme.space[2] : theme.space[3],
                        paddingVertical: theme.space[3],
                      },
                      index < failed.length - 1 && {
                        borderBottomWidth: theme.line.border,
                        borderBottomColor: theme.colors.border,
                      },
                    ]}
                  >
                    <View
                      accessible
                      // Depois de abrir o WhatsApp, o rótulo muda e é anunciado ao leitor de tela.
                      accessibilityLabel={`${name}, ${isOpened ? 'aberto no WhatsApp' : 'não chegou'}: ${detail}`}
                      accessibilityLiveRegion="polite"
                      style={[!stacked && styles.fill, { gap: theme.space[1] }]}
                    >
                      <Text variant="bodyStrong">{name}</Text>
                      <Text variant="caption" color="inkMuted">
                        {detail}
                      </Text>
                      <View style={styles.tags}>
                        {isOpened ? (
                          <Tag label="Aberto no WhatsApp" Icon={Check} />
                        ) : (
                          <Tag label="Não chegou" tone="danger" Icon={MessageCircleWarning} />
                        )}
                      </View>
                    </View>
                    {action}
                  </View>
                );
              })}
            </View>
          </Card>
        ) : null}
        {withoutConsent.length > 0 ? (
          <Card hoverable={false}>
            <WithoutConsentGroup
              items={withoutConsent}
              school={school}
              api={api}
              onSendMessage={(item) => {
                const failure = withoutConsent.find(
                  (entry) => entry.guardianId === item.guardianId,
                )!.failure;
                void send(failure, item.phone);
              }}
            />
          </Card>
        ) : null}
      </>
    );
  }

  return (
    <Screen width="page" top={<FrameHeader title="Quem não recebeu" fallbackHref="/financeiro" />}>
      {content}
    </Screen>
  );
}

const styles = StyleSheet.create({
  cardHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  shrink: { flexShrink: 1 },
  fill: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  stacked: { flexDirection: 'column' },
  tags: { flexDirection: 'row' },
});
