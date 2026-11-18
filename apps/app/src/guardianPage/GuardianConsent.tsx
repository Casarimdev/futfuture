import {
  GUARDIAN_CONSENT_MESSAGES,
  GUARDIAN_PAGE_MESSAGES,
  GUARDIAN_PRIVACY_POLICY,
  GUARDIAN_TERMS_DRAFT,
  GUARDIAN_TERMS_OF_USE,
  GUARDIAN_WHATSAPP_CONSENT_TEXT,
  fillSchoolName,
  type GuardianConsent,
  type TermsSection,
} from '@futfuture/shared';
import { FileText } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { FormMessage } from '../auth/FormMessage';
import { Button, Card, CheckboxRow, ConfirmCard, Tag, Text, TextLink } from '../components';
import { useTheme } from '../theme';
import type { GuardianConsentOutcome } from './api';

export type SendConsent = (input: {
  termsVersion?: string;
  whatsapp?: boolean;
}) => Promise<GuardianConsentOutcome>;

/** A frase de cada resultado que não deu certo. */
function outcomeMessage(outcome: Exclude<GuardianConsentOutcome, { status: 'ok' }>): string {
  switch (outcome.status) {
    case 'outdated':
      return GUARDIAN_CONSENT_MESSAGES.termsOutdated;
    case 'invalid':
      return GUARDIAN_PAGE_MESSAGES.invalid;
    case 'limited':
      return GUARDIAN_PAGE_MESSAGES.tooManyAttempts;
    case 'network':
      return GUARDIAN_CONSENT_MESSAGES.network;
    default:
      return GUARDIAN_CONSENT_MESSAGES.unknown;
  }
}

/** Um texto dos termos, aberto na própria página. */
function TermsText({ section, schoolName }: { section: TermsSection; schoolName: string }) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: theme.space[2] }}>
      <TextLink
        label={
          open ? `Fechar ${section.title.toLowerCase()}` : `Ler ${section.title.toLowerCase()}`
        }
        onPress={() => setOpen((value) => !value)}
      />
      {open ? (
        <View
          testID={`terms-${section.title}`}
          style={{
            gap: theme.space[2],
            padding: theme.space[3],
            borderRadius: theme.radius.md,
            backgroundColor: theme.colors.surface,
          }}
        >
          <Text variant="bodyStrong" accessibilityRole="header">
            {section.title}
          </Text>
          {section.paragraphs.map((paragraph) => (
            <Text key={paragraph}>{fillSchoolName(paragraph, schoolName)}</Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/**
 * Primeiro acesso (tarefa 17, bloco 5): antes de mostrar qualquer dado da criança, o aceite dos
 * termos de uso e da política de privacidade (obrigatório) e, separado e desmarcado, o
 * consentimento para receber mensagens da escola pelo WhatsApp. Textos em rascunho para
 * revisão de advogado, com o selo "Texto provisório".
 */
export function GuardianConsentGate({
  consent,
  schoolName,
  onSend,
  onDone,
}: {
  consent: GuardianConsent;
  schoolName: string;
  onSend: SendConsent;
  /** Depois de gravar: busca a página de novo (agora com tudo). */
  onDone: () => void;
}) {
  const theme = useTheme();
  const [accepted, setAccepted] = useState(false);
  const [whatsapp, setWhatsapp] = useState(false);
  const [acceptError, setAcceptError] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [outdated, setOutdated] = useState(false);
  const [sending, setSending] = useState(false);

  async function onContinue() {
    if (sending) return;
    setFailure(null);
    if (!accepted) {
      setAcceptError(GUARDIAN_CONSENT_MESSAGES.acceptRequired);
      return;
    }
    setSending(true);
    const outcome = await onSend({
      termsVersion: consent.termsVersion,
      ...(whatsapp ? { whatsapp: true } : {}),
    });
    setSending(false);
    if (outcome.status === 'ok') {
      onDone();
      return;
    }
    setOutdated(outcome.status === 'outdated');
    setFailure(outcomeMessage(outcome));
  }

  return (
    <Card hoverable={false} style={{ gap: theme.space[4] }} testID="consent-gate">
      <View style={{ gap: theme.space[2] }}>
        <Text variant="heading" accessibilityRole="header">
          {GUARDIAN_CONSENT_MESSAGES.title}
        </Text>
        {GUARDIAN_TERMS_DRAFT ? (
          <View style={{ alignSelf: 'flex-start' }}>
            <Tag label={GUARDIAN_CONSENT_MESSAGES.draft} Icon={FileText} testID="terms-draft" />
          </View>
        ) : null}
        <Text color="inkMuted">{GUARDIAN_CONSENT_MESSAGES.intro}</Text>
      </View>
      <TermsText section={GUARDIAN_TERMS_OF_USE} schoolName={schoolName} />
      <TermsText section={GUARDIAN_PRIVACY_POLICY} schoolName={schoolName} />
      <CheckboxRow
        label={GUARDIAN_CONSENT_MESSAGES.acceptLabel}
        checked={accepted}
        onChange={(value) => {
          setAccepted(value);
          if (value) setAcceptError(null);
        }}
        error={acceptError}
        testID="accept-terms"
      />
      <CheckboxRow
        label={fillSchoolName(GUARDIAN_WHATSAPP_CONSENT_TEXT, schoolName)}
        checked={whatsapp}
        onChange={setWhatsapp}
        testID="accept-whatsapp"
      />
      {failure ? (
        <View accessibilityLiveRegion="polite">
          <FormMessage message={failure} tone="error" />
        </View>
      ) : null}
      {outdated ? <Button label="Atualizar a página" variant="secondary" onPress={onDone} /> : null}
      <Button
        label={GUARDIAN_CONSENT_MESSAGES.continue}
        loading={sending}
        onPress={() => void onContinue()}
      />
    </Card>
  );
}

/**
 * Depois do aceite: a escolha das mensagens pelo WhatsApp, que o responsável muda quando quiser
 * (parar pede confirmação).
 */
export function GuardianWhatsAppCard({
  allowed,
  onSend,
  onDone,
}: {
  allowed: boolean;
  onSend: SendConsent;
  onDone: () => void;
}) {
  const theme = useTheme();
  const [confirmStop, setConfirmStop] = useState(false);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'info' | 'error'; text: string } | null>(null);

  async function send(value: boolean) {
    if (sending) return;
    setNotice(null);
    setSending(true);
    const outcome = await onSend({ whatsapp: value });
    setSending(false);
    if (outcome.status !== 'ok') {
      setNotice({ tone: 'error', text: outcomeMessage(outcome) });
      return;
    }
    setConfirmStop(false);
    setNotice({
      tone: 'info',
      text: value
        ? GUARDIAN_CONSENT_MESSAGES.whatsappAllowed
        : GUARDIAN_CONSENT_MESSAGES.whatsappStopped,
    });
    onDone();
  }

  return (
    <Card hoverable={false} style={{ gap: theme.space[3] }} testID="whatsapp-card">
      <Text variant="heading" accessibilityRole="header">
        {GUARDIAN_CONSENT_MESSAGES.whatsappTitle}
      </Text>
      <Text color="inkMuted">
        {allowed ? GUARDIAN_CONSENT_MESSAGES.whatsappOn : GUARDIAN_CONSENT_MESSAGES.whatsappOff}
      </Text>
      {notice ? (
        <View accessibilityLiveRegion="polite">
          <FormMessage message={notice.text} tone={notice.tone} />
        </View>
      ) : null}
      {allowed ? (
        confirmStop ? (
          <ConfirmCard
            title={GUARDIAN_CONSENT_MESSAGES.whatsappStopConfirmTitle}
            message={GUARDIAN_CONSENT_MESSAGES.whatsappStopConfirmText}
            actions={[
              {
                label: GUARDIAN_CONSENT_MESSAGES.whatsappStop,
                loading: sending,
                onPress: () => void send(false),
              },
              { label: 'Continuar recebendo', onPress: () => setConfirmStop(false) },
            ]}
          />
        ) : (
          <Button
            label={GUARDIAN_CONSENT_MESSAGES.whatsappStop}
            variant="secondary"
            onPress={() => {
              setNotice(null);
              setConfirmStop(true);
            }}
          />
        )
      ) : (
        <Button
          label={GUARDIAN_CONSENT_MESSAGES.whatsappAllow}
          variant="secondary"
          loading={sending}
          onPress={() => void send(true)}
        />
      )}
    </Card>
  );
}
