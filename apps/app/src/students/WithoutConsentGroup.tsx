import {
  firstName,
  guardianLinkMessage,
  guidedLinkStartLabel,
  whatsAppLink,
  withoutConsentLabel,
} from '@futfuture/shared';
import { Check, MessageCircleOff } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { FormMessage } from '../auth/FormMessage';
import { Button, Tag, Text } from '../components';
import { guidedStep } from '../announcements/format';
import { useTheme } from '../theme';
import type { GuardianLinkApi } from './guardianLinkApi';

export interface WithoutConsentItem {
  guardianId: string;
  name: string;
  /** E.164. */
  phone: string;
  /** Os alunos do responsável, para o texto do link (vazio: "da escola"). */
  childrenNames: readonly string[];
}

const OPEN_FAILED_MESSAGE =
  'Não deu para abrir o WhatsApp. Confira se ele está instalado e tente de novo.';

interface WithoutConsentGroupProps {
  items: readonly WithoutConsentItem[];
  school: { name: string; timezone: string };
  api: Pick<GuardianLinkApi, 'issueGuardianLink' | 'openUrl'>;
  /** O botão de cada linha (a mesma mensagem que não saiu pelo WhatsApp automático). */
  onSendMessage: (item: WithoutConsentItem) => void;
  /** Texto do botão de cada linha. */
  messageLabel?: string;
}

/**
 * "Ainda não autorizaram o WhatsApp" (tarefa 17, decisão do Lucas): separado das falhas de envio.
 * A contagem, o envio guiado do link da página (onde o responsável autoriza), um `wa.me` por
 * vez com "Próximo" e "Parar", e o "Mandar pelo WhatsApp" de cada um. Quem foi aberto fica
 * "Link aberto no WhatsApp" só nesta tela.
 */
export function WithoutConsentGroup({
  items,
  school,
  api,
  onSendMessage,
  messageLabel = 'Mandar pelo WhatsApp',
}: WithoutConsentGroupProps) {
  const theme = useTheme();
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const [guiding, setGuiding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listWidth, setListWidth] = useState<number | null>(null);
  const stacked = listWidth !== null && listWidth < theme.size.contentMax;

  if (items.length === 0) return null;
  const step = guidedStep(items, opened);

  async function sendLink(item: WithoutConsentItem) {
    if (busy) return;
    setError(null);
    setBusy(true);
    const issued = await api.issueGuardianLink(item.guardianId);
    setBusy(false);
    if (issued.error !== null) {
      setError(issued.error);
      return;
    }
    const text = guardianLinkMessage({
      guardianName: item.name,
      schoolName: school.name,
      childrenNames: item.childrenNames,
      link: issued.data.url,
      expiresAt: issued.data.expiresAt,
      timeZone: school.timezone,
    });
    try {
      await api.openUrl(whatsAppLink(item.phone, text));
      setOpened((previous) => new Set(previous).add(item.guardianId));
      setGuiding(true);
    } catch {
      setError(OPEN_FAILED_MESSAGE);
    }
  }

  let guided;
  if (!step) {
    guided = (
      <Text accessibilityLiveRegion="polite" testID="link-guided-done">
        {items.length === 1
          ? 'O link foi aberto no WhatsApp.'
          : `Os ${items.length} links foram abertos no WhatsApp.`}
      </Text>
    );
  } else if (guiding && opened.size > 0) {
    const who = `${firstName(step.next.name)} (${step.position} de ${step.total})`;
    guided = (
      <View style={{ gap: theme.space[2] }} testID="link-guided-next">
        <Text variant="bodyStrong" accessibilityLiveRegion="polite">
          Próximo: {who}
        </Text>
        <Button
          label="Abrir o próximo"
          accessibilityLabel={`Mandar o link da página para ${step.next.name}`}
          variant="secondary"
          loading={busy}
          onPress={() => void sendLink(step.next)}
        />
        <Button label="Parar" variant="secondary" onPress={() => setGuiding(false)} />
      </View>
    );
  } else {
    guided = (
      <Button
        label={
          opened.size > 0
            ? `Continuar com ${firstName(step.next.name)} (${step.position} de ${step.total})`
            : guidedLinkStartLabel(items.length)
        }
        variant="secondary"
        loading={busy}
        onPress={() => void sendLink(step.next)}
        testID="link-guided-start"
      />
    );
  }

  return (
    <View style={{ gap: theme.space[3] }} testID="without-consent">
      <View style={{ gap: theme.space[1] }}>
        <Text variant="bodyStrong" accessibilityRole="header">
          {withoutConsentLabel(items.length)}
        </Text>
        <Text color="inkMuted">
          Eles não recebem mensagens automáticas. Mande o link da página, onde eles autorizam.
        </Text>
      </View>
      <FormMessage message={error} tone="error" />
      {guided}
      <View onLayout={(event) => setListWidth(event.nativeEvent.layout.width)}>
        {items.map((item, index) => {
          const isOpened = opened.has(item.guardianId);
          return (
            <View
              key={item.guardianId}
              testID={`without-consent-${item.guardianId}`}
              style={[
                stacked ? styles.stacked : styles.row,
                {
                  gap: stacked ? theme.space[2] : theme.space[3],
                  paddingVertical: theme.space[3],
                },
                index < items.length - 1 && {
                  borderBottomWidth: theme.line.border,
                  borderBottomColor: theme.colors.border,
                },
              ]}
            >
              <View
                accessible
                accessibilityLabel={`${item.name}, ${isOpened ? 'link aberto no WhatsApp' : 'ainda não autorizou o WhatsApp'}`}
                accessibilityLiveRegion="polite"
                style={[!stacked && styles.fill, { gap: theme.space[1] }]}
              >
                <Text variant="bodyStrong">{item.name}</Text>
                <View style={styles.tags}>
                  {isOpened ? (
                    <Tag label="Link aberto no WhatsApp" Icon={Check} />
                  ) : (
                    <Tag label="Sem autorização" Icon={MessageCircleOff} />
                  )}
                </View>
              </View>
              <Button
                label={messageLabel}
                accessibilityLabel={`${messageLabel} para ${item.name}`}
                variant="secondary"
                onPress={() => onSendMessage(item)}
              />
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  stacked: { flexDirection: 'column' },
  tags: { flexDirection: 'row' },
});
