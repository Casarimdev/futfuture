import { announcementCopyText, firstName, whatsAppLink } from '@futfuture/shared';
import { useFocusEffect } from 'expo-router';
import { Check, MessageCircleWarning } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import type { SchoolSummary } from '../auth/AuthProvider';
import { FormMessage } from '../auth/FormMessage';
import type { Result } from '../classGroups/api';
import { Button, Card, ConfirmCard, FrameHeader, Screen, Skeleton, Tag, Text } from '../components';
import { guardianLinkApi, type GuardianLinkApi } from '../students/guardianLinkApi';
import { WithoutConsentGroup } from '../students/WithoutConsentGroup';
import { useTheme } from '../theme';
import {
  cancelAnnouncement,
  getAnnouncement,
  getDeliveries,
  type Announcement,
  type Deliveries,
} from './api';
import { listClassGroupNamesDefault } from './classGroupNames';
import { COPIED_MESSAGE, COPY_FAILED_MESSAGE, COPY_LABEL, copyOrShareText } from './copyText';
import {
  STATUS_TAG,
  audienceLabel,
  deliveriesLabel,
  guidedDoneLabel,
  guidedStartLabel,
  guidedStep,
  sendingLabel,
  whenLabel,
  type GuidedStep,
} from './format';

// Um comunicado (tarefa 16). Todos leem título, turmas, data e o texto, com "Copiar texto" para
// colar no grupo da turma enquanto o WhatsApp automático não existe. Dono e admin veem também os
// envios (quem não recebeu, com "Mandar pelo WhatsApp") e cancelam o agendado. O treinador não
// vê responsáveis, telefones nem a situação dos envios.

export interface AnnouncementDetailApi {
  getAnnouncement: (id: string) => Promise<Result<Announcement>>;
  /** Link da página do responsável, para quem ainda não autorizou o WhatsApp (tarefa 17). */
  issueGuardianLink: GuardianLinkApi['issueGuardianLink'];
  getDeliveries: (id: string) => Promise<Result<Deliveries>>;
  listClassGroupNames: (schoolId: string) => Promise<Result<ReadonlyMap<string, string>>>;
  cancelAnnouncement: (id: string) => Promise<Result<{ id: string }>>;
  copyText: (text: string) => Promise<boolean>;
  openUrl: (url: string) => Promise<void>;
}

const DEFAULT_API: AnnouncementDetailApi = {
  getAnnouncement,
  issueGuardianLink: guardianLinkApi.issueGuardianLink,
  getDeliveries,
  listClassGroupNames: listClassGroupNamesDefault,
  cancelAnnouncement,
  copyText: copyOrShareText,
  openUrl: async (url) => {
    await Linking.openURL(url);
  },
};

type NotReceived = Deliveries['notReceived'][number];

const OPEN_FAILED_MESSAGE =
  'Não deu para abrir o WhatsApp. Confira se ele está instalado e tente de novo.';

type Load =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | {
      status: 'ready';
      announcement: Announcement;
      names: ReadonlyMap<string, string>;
      deliveries: Deliveries | null;
    };

interface AnnouncementDetailViewProps {
  school: SchoolSummary;
  announcementId: string;
  /** Dono e admin: envios e cancelar. */
  canWrite: boolean;
  api?: AnnouncementDetailApi;
  now?: () => Date;
}

export function AnnouncementDetailView({
  school,
  announcementId,
  canWrite,
  api = DEFAULT_API,
  now = () => new Date(),
}: AnnouncementDetailViewProps) {
  const theme = useTheme();
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [message, setMessage] = useState<{ text: string; tone: 'error' | 'info' } | null>(null);
  // Envio guiado: quem já foi aberto no WhatsApp (só nesta tela; reabrir recomeça).
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const [guiding, setGuiding] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  // Nome e botão lado a lado só quando cabem; no celular, o botão vai para baixo.
  const [listWidth, setListWidth] = useState<number | null>(null);
  const stacked = listWidth !== null && listWidth < theme.size.contentMax;

  const fetchAll = useCallback(async () => {
    const [announcement, names] = await Promise.all([
      api.getAnnouncement(announcementId),
      api.listClassGroupNames(school.id),
    ]);
    if (announcement.error !== null) {
      setLoad({ status: 'error', message: announcement.error });
      return;
    }
    let deliveries: Deliveries | null = null;
    if (canWrite && announcement.data.status === 'sent') {
      const result = await api.getDeliveries(announcementId);
      deliveries = result.error === null ? result.data : null;
    }
    setLoad({
      status: 'ready',
      announcement: announcement.data,
      names: names.data ?? new Map(),
      deliveries,
    });
  }, [api, announcementId, canWrite, school.id]);

  useFocusEffect(
    useCallback(() => {
      void fetchAll();
    }, [fetchAll]),
  );

  if (load.status !== 'ready') {
    return (
      <Screen top={<FrameHeader title="Comunicado" fallbackHref="/comunicados" />}>
        {load.status === 'loading' ? (
          <Card>
            <Skeleton accessibilityLabel="Carregando o comunicado" />
          </Card>
        ) : (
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
        )}
      </Screen>
    );
  }

  const { announcement, names, deliveries } = load;
  const tag = STATUS_TAG[announcement.status];
  const copyText = announcementCopyText(announcement.title, announcement.body);

  async function copy() {
    setMessage(null);
    const ok = await api.copyText(copyText);
    if (ok && COPY_LABEL === 'Copiar texto') setMessage({ text: COPIED_MESSAGE, tone: 'info' });
    else if (!ok) setMessage({ text: COPY_FAILED_MESSAGE, tone: 'error' });
  }

  async function cancel() {
    if (cancelling) return;
    setCancelling(true);
    try {
      const result = await api.cancelAnnouncement(announcement.id);
      setConfirmCancel(false);
      if (result.error !== null) setMessage({ text: result.error, tone: 'error' });
      else setMessage({ text: 'Envio cancelado. O comunicado não vai sair.', tone: 'info' });
      await fetchAll();
    } finally {
      setCancelling(false);
    }
  }

  /** Abre o WhatsApp do próprio dono com o texto; deu certo, a linha fica "Aberto no WhatsApp". */
  async function openWhatsApp(guardian: NotReceived) {
    setMessage(null);
    try {
      await api.openUrl(whatsAppLink(guardian.phone, copyText));
      setOpened((previous) => new Set(previous).add(guardian.guardianId));
    } catch {
      setMessage({ text: OPEN_FAILED_MESSAGE, tone: 'error' });
    }
  }

  return (
    <Screen
      top={
        <FrameHeader eyebrow="Comunicado" title={announcement.title} fallbackHref="/comunicados" />
      }
    >
      <Card hoverable={false} testID="announcement">
        <View style={[styles.head, { gap: theme.space[2] }]}>
          <Tag label={tag.label} tone={tag.tone} Icon={tag.Icon} />
          <Text color="inkMuted" style={styles.shrink}>
            {whenLabel(announcement, school.timezone, now())}
          </Text>
        </View>
        <Text variant="label">Para: {audienceLabel(announcement.classGroupIds, names)}</Text>
        <Text selectable testID="announcement-body">
          {announcement.body}
        </Text>
      </Card>
      {/* Região viva: "Texto copiado" e "Envio cancelado" também são anunciados. */}
      <View accessibilityLiveRegion="polite">
        <FormMessage message={message?.text ?? null} tone={message?.tone ?? 'info'} />
      </View>
      <Button label={COPY_LABEL} onPress={() => void copy()} testID="copy-text" />
      {canWrite && announcement.status === 'scheduled' ? (
        confirmCancel ? (
          <ConfirmCard
            title="Cancelar o envio?"
            message="O comunicado não vai sair para os responsáveis. Dá para escrever outro depois."
            actions={[
              { label: 'Cancelar envio', onPress: () => void cancel(), loading: cancelling },
              { label: 'Manter agendado', onPress: () => setConfirmCancel(false) },
            ]}
          />
        ) : (
          <Button
            label="Cancelar envio"
            variant="secondary"
            onPress={() => setConfirmCancel(true)}
            testID="cancel-announcement"
          />
        )
      ) : null}
      {canWrite && deliveries ? (
        <Card hoverable={false} testID="deliveries">
          <Text variant="heading" accessibilityRole="header">
            Envios
          </Text>
          {/* Com envio a caminho, só o "Enviando" (o "Enviado para…" diria o contrário). */}
          {deliveries.inFlight > 0 ? (
            <Text testID="sending" accessibilityLiveRegion="polite">
              {sendingLabel(deliveries.total)}
            </Text>
          ) : (
            <Text>{deliveriesLabel(deliveries)}</Text>
          )}
          {deliveries.notReceived.length > 0 ? (
            <>
              <Text color="inkMuted">
                Mande o texto pelo seu WhatsApp para quem não recebeu o aviso.
              </Text>
              {deliveries.notReceived.length >= 2 ? (
                <GuidedSend
                  step={guidedStep(deliveries.notReceived, opened)}
                  total={deliveries.notReceived.length}
                  started={opened.size > 0}
                  guiding={guiding}
                  onOpen={(guardian) => {
                    setGuiding(true);
                    void openWhatsApp(guardian);
                  }}
                  onStop={() => setGuiding(false)}
                />
              ) : null}
              <View onLayout={(event) => setListWidth(event.nativeEvent.layout.width)}>
                {deliveries.notReceived.map((guardian, index) => {
                  const isOpened = opened.has(guardian.guardianId);
                  return (
                    <View
                      key={guardian.guardianId}
                      testID={`not-received-${guardian.guardianId}`}
                      style={[
                        stacked ? styles.stacked : styles.row,
                        {
                          gap: stacked ? theme.space[2] : theme.space[3],
                          paddingVertical: theme.space[3],
                        },
                        index < deliveries.notReceived.length - 1 && {
                          borderBottomWidth: theme.line.border,
                          borderBottomColor: theme.colors.border,
                        },
                      ]}
                    >
                      <View
                        accessible
                        // Depois de abrir o WhatsApp, o rótulo muda e é anunciado.
                        accessibilityLabel={`${guardian.name}, ${isOpened ? 'aberto no WhatsApp' : 'não recebeu o aviso'}`}
                        accessibilityLiveRegion="polite"
                        style={[!stacked && styles.fill, { gap: theme.space[1] }]}
                      >
                        <Text variant="bodyStrong">{guardian.name}</Text>
                        <View style={styles.tags}>
                          {isOpened ? (
                            <Tag label="Aberto no WhatsApp" Icon={Check} />
                          ) : (
                            <Tag label="Não chegou" tone="danger" Icon={MessageCircleWarning} />
                          )}
                        </View>
                      </View>
                      <Button
                        label="Mandar pelo WhatsApp"
                        accessibilityLabel={`Mandar pelo WhatsApp para ${guardian.name}`}
                        variant="secondary"
                        onPress={() => void openWhatsApp(guardian)}
                      />
                    </View>
                  );
                })}
              </View>
            </>
          ) : null}
          {deliveries.withoutConsent.length > 0 ? (
            <WithoutConsentGroup
              items={deliveries.withoutConsent.map((guardian) => ({
                ...guardian,
                childrenNames: [],
              }))}
              school={school}
              api={api}
              onSendMessage={(item) => void openWhatsApp(item)}
            />
          ) : null}
        </Card>
      ) : null}
    </Screen>
  );
}

interface GuidedSendProps {
  step: GuidedStep<NotReceived> | null;
  total: number;
  /** Já abriu alguém (o botão vira "Continuar com…"). */
  started: boolean;
  /** Mostra o "Próximo" (depois de abrir, até parar). */
  guiding: boolean;
  onOpen: (guardian: NotReceived) => void;
  onStop: () => void;
}

/**
 * Envio guiado: abre o WhatsApp de um por vez. Ao voltar para o app, mostra quem é o próximo,
 * com "Abrir o próximo" e "Parar"; parado, "Continuar com…". Fim: todos abertos.
 */
function GuidedSend({ step, total, started, guiding, onOpen, onStop }: GuidedSendProps) {
  const theme = useTheme();
  if (!step) {
    return (
      <Text testID="guided-done" accessibilityLiveRegion="polite">
        {guidedDoneLabel(total)}
      </Text>
    );
  }
  const who = `${firstName(step.next.name)} (${step.position} de ${step.total})`;
  if (guiding && started) {
    return (
      <View style={{ gap: theme.space[2] }} testID="guided-next">
        <Text variant="bodyStrong" accessibilityLiveRegion="polite">
          Próximo: {who}
        </Text>
        <Button
          label="Abrir o próximo"
          accessibilityLabel={`Abrir o próximo no WhatsApp: ${step.next.name}`}
          variant="secondary"
          onPress={() => onOpen(step.next)}
        />
        <Button label="Parar" variant="secondary" onPress={onStop} />
      </View>
    );
  }
  return (
    <Button
      label={started ? `Continuar com ${who}` : guidedStartLabel(step.total)}
      variant="secondary"
      onPress={() => onOpen(step.next)}
      testID="guided-start"
    />
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
  shrink: { flexShrink: 1 },
  fill: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  stacked: { flexDirection: 'column' },
  tags: { flexDirection: 'row' },
});
