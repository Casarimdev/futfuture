import { guardianLinkExpiryLabel, guardianLinkMessage, whatsAppLink } from '@futfuture/shared';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { FormMessage } from '../auth/FormMessage';
import { Button, Card, ConfirmCard, Text, TextLink } from '../components';
import { useTheme } from '../theme';
import {
  guardianLinkApi,
  type GuardianConsentStatus,
  type GuardianLinkApi,
} from './guardianLinkApi';

const OPEN_FAILED_MESSAGE =
  'Não deu para abrir o WhatsApp. Confira se ele está instalado e tente de novo.';

interface GuardianPageCardProps {
  guardian: { id: string; name: string; phone: string };
  /** O aluno da ficha e os irmãos: os nomes que vão no texto. */
  childrenNames: string[];
  school: { name: string; timezone: string };
  api?: GuardianLinkApi;
}

type Notice = { tone: 'info' | 'error'; text: string } | null;

/**
 * Cartão "Página do responsável" na ficha do aluno (só dono e admin; quem monta confere).
 * "Enviar link da página" cria um link novo (vale 30 dias) e abre o WhatsApp do dono com o
 * texto aprovado, para o responsável. "Desativar links da página" apaga todos os links já
 * mandados, com confirmação. O link nunca fica guardado na tela depois de usado.
 */
export function GuardianPageCard({
  guardian,
  childrenNames,
  school,
  api = guardianLinkApi,
}: GuardianPageCardProps) {
  const theme = useTheme();
  const [sending, setSending] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  // O último WhatsApp aberto, para "Abrir de novo" (o navegador pode bloquear a janela que abre
  // depois de esperar a resposta). Só na memória, e some ao desativar.
  const [reopenUrl, setReopenUrl] = useState<string | null>(null);
  const [consent, setConsent] = useState<GuardianConsentStatus | null>(null);

  // O que o responsável decidiu na página (termos e WhatsApp); erro só esconde as linhas.
  useEffect(() => {
    let active = true;
    void api.getConsentStatus?.(guardian.id).then((result) => {
      if (active) setConsent(result.error === null ? result.data : null);
    });
    return () => {
      active = false;
    };
  }, [api, guardian.id]);
  const day = (iso: string) => guardianLinkExpiryLabel(iso, school.timezone);

  async function open(url: string) {
    try {
      await api.openUrl(url);
    } catch {
      setNotice({ tone: 'error', text: OPEN_FAILED_MESSAGE });
    }
  }

  async function send() {
    if (sending) return;
    setNotice(null);
    setConfirm(false);
    setSending(true);
    const result = await api.issueGuardianLink(guardian.id);
    setSending(false);
    if (result.error !== null) {
      setNotice({ tone: 'error', text: result.error });
      return;
    }
    const message = guardianLinkMessage({
      guardianName: guardian.name,
      schoolName: school.name,
      childrenNames,
      link: result.data.url,
      expiresAt: result.data.expiresAt,
      timeZone: school.timezone,
    });
    const url = whatsAppLink(guardian.phone, message);
    setReopenUrl(url);
    setNotice({ tone: 'info', text: 'Link criado. Confira a mensagem no WhatsApp e envie.' });
    await open(url);
  }

  async function revoke() {
    if (revoking) return;
    setNotice(null);
    setRevoking(true);
    const result = await api.revokeGuardianLinks(guardian.id);
    setRevoking(false);
    if (result.error !== null) {
      setNotice({ tone: 'error', text: result.error });
      return;
    }
    setConfirm(false);
    setReopenUrl(null);
    setNotice({
      tone: 'info',
      text: 'Links desativados. Os links já mandados não abrem mais a página.',
    });
  }

  return (
    <Card hoverable={false} style={{ gap: theme.space[3] }}>
      <Text variant="heading" accessibilityRole="header">
        Página do responsável
      </Text>
      <Text color="inkMuted">
        Pelo link, o responsável acompanha o aluno sem instalar nada. Cada link vale 30 dias.
      </Text>
      {consent ? (
        <View style={{ gap: theme.space[1] }} testID="guardian-consent-status">
          <Text>
            {consent.termsAcceptedAt
              ? `Termos: aceitos em ${day(consent.termsAcceptedAt)}`
              : 'Termos: ainda não aceitos (o responsável aceita ao abrir a página)'}
          </Text>
          <Text>
            {consent.whatsapp?.allowed
              ? `WhatsApp automático: autorizado em ${day(consent.whatsapp.at)}`
              : consent.whatsapp
                ? `WhatsApp automático: não autorizado (parou em ${day(consent.whatsapp.at)})`
                : 'WhatsApp automático: não autorizado'}
          </Text>
        </View>
      ) : null}
      {notice ? (
        <View accessibilityLiveRegion="polite" testID="guardian-link-notice">
          <FormMessage message={notice.text} tone={notice.tone} />
        </View>
      ) : null}
      {reopenUrl ? (
        <TextLink
          label="Abrir o WhatsApp de novo"
          onPress={() => void open(reopenUrl)}
          testID="guardian-link-reopen"
        />
      ) : null}
      <Button
        label="Enviar link da página"
        accessibilityLabel={`Enviar link da página para ${guardian.name} pelo WhatsApp`}
        variant="secondary"
        loading={sending}
        onPress={() => void send()}
      />
      {confirm ? (
        <ConfirmCard
          title="Desativar os links da página?"
          message={`Os links já mandados para ${guardian.name} deixam de abrir a página. Para voltar a acessar, mande um link novo.`}
          actions={[
            { label: 'Desativar links', loading: revoking, onPress: () => void revoke() },
            { label: 'Cancelar', onPress: () => setConfirm(false) },
          ]}
        />
      ) : (
        <Button
          label="Desativar links da página"
          variant="secondary"
          onPress={() => {
            setNotice(null);
            setConfirm(true);
          }}
        />
      )}
    </Card>
  );
}
