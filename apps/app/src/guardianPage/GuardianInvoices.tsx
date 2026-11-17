import {
  GUARDIAN_PAGE_MESSAGES,
  effectiveStatus,
  formatBRL,
  guardianDueLabel,
  guardianInvoiceMonth,
  guardianPaidLabel,
  monthName,
  pixPayable,
  type GuardianInvoices,
  type GuardianOpenInvoice,
} from '@futfuture/shared';
import { CircleCheck } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { FormMessage } from '../auth/FormMessage';
import { Button, Card, EmptyState, Money, StatusChip, Text, TextLink } from '../components';
import { useLayoutMode } from '../frame/useLayoutMode';
import { now as clockNow } from '../lib/clock';
import { useTheme } from '../theme';
import { copyPix as defaultCopyPix } from './copyPix';
import { PixQrCode } from './PixQrCode';

interface GuardianInvoicesProps {
  invoices: GuardianInvoices;
  timeZone: string;
  /** Busca a página de novo ("Já pagou? Atualizar"). */
  onRefresh: () => void;
  refreshing?: boolean;
  copyPix?: (text: string) => Promise<boolean>;
}

/**
 * Cobranças da página do responsável (tarefa 17, bloco 2): as em aberto, cada uma com o Pix
 * copia e cola e o QR Code, e os últimos pagamentos. O botão principal é o "Copiar código Pix"
 * da cobrança mais antiga; nas outras, secundário (um principal por tela).
 */
export function GuardianInvoicesSection(props: GuardianInvoicesProps) {
  return (
    <>
      <OpenInvoicesSection {...props} />
      <PaymentsSection invoices={props.invoices} timeZone={props.timeZone} />
    </>
  );
}

/** As cobranças em aberto e o "Já pagou? Atualizar". */
export function OpenInvoicesSection({
  invoices,
  onRefresh,
  refreshing = false,
  copyPix = defaultCopyPix,
}: GuardianInvoicesProps) {
  const theme = useTheme();
  const { today, open } = invoices;
  return (
    <View style={{ gap: theme.space[3] }}>
      <Text variant="heading" accessibilityRole="header">
        Mensalidades em aberto
      </Text>
      {open.length === 0 ? (
        <Card hoverable={false}>
          <EmptyState Icon={CircleCheck} message={GUARDIAN_PAGE_MESSAGES.noOpenInvoices} />
        </Card>
      ) : (
        open.map((invoice, index) => (
          <OpenInvoiceCard
            key={invoice.id}
            invoice={invoice}
            today={today}
            primary={index === 0}
            copyPix={copyPix}
          />
        ))
      )}
      <TextLink
        label={refreshing ? 'Atualizando…' : 'Já pagou? Atualizar'}
        onPress={onRefresh}
        testID="guardian-page-refresh"
      />
    </View>
  );
}

/** Os últimos pagamentos. */
export function PaymentsSection({
  invoices,
  timeZone,
}: Pick<GuardianInvoicesProps, 'invoices' | 'timeZone'>) {
  const theme = useTheme();
  const { paid } = invoices;
  return (
    <Card hoverable={false} style={{ gap: theme.space[3] }}>
      <Text variant="heading" accessibilityRole="header">
        Pagamentos
      </Text>
      {paid.length === 0 ? (
        <Text color="inkMuted">{GUARDIAN_PAGE_MESSAGES.noPayments}</Text>
      ) : (
        paid.map((item, index) => (
          <View
            key={item.id}
            style={[
              styles.row,
              {
                gap: theme.space[3],
                paddingTop: index === 0 ? 0 : theme.space[3],
                borderTopWidth: index === 0 ? 0 : theme.line.border,
                borderColor: theme.colors.border,
              },
            ]}
          >
            <View style={styles.grow}>
              <Text variant="bodyStrong">
                {item.studentFirstName} · {monthName(item.referenceMonth)}
              </Text>
              <Text variant="caption" color="inkMuted">
                {guardianPaidLabel(item.paidAt, timeZone)}
              </Text>
            </View>
            <View style={[styles.end, { gap: theme.space[1] }]}>
              <Money cents={item.amountCents} />
              <StatusChip status="paid" />
            </View>
          </View>
        ))
      )}
    </Card>
  );
}

type CopyState = 'idle' | 'copied' | 'failed';

function OpenInvoiceCard({
  invoice,
  today,
  primary,
  copyPix,
}: {
  invoice: GuardianOpenInvoice;
  today: string;
  primary: boolean;
  copyPix: (text: string) => Promise<boolean>;
}) {
  const theme = useTheme();
  const wide = useLayoutMode() === 'wide';
  const [copy, setCopy] = useState<CopyState>('idle');
  const [showQr, setShowQr] = useState(false);
  const status = effectiveStatus(invoice, today);
  const title = `${invoice.studentFirstName} · ${guardianInvoiceMonth(invoice.referenceMonth, today)}`;
  const payable = pixPayable(invoice, clockNow());
  const amount = formatBRL(invoice.amountCents);

  async function onCopy(code: string) {
    setCopy((await copyPix(code)) ? 'copied' : 'failed');
  }

  return (
    <Card hoverable={false} style={{ gap: theme.space[3] }} testID={`open-invoice-${invoice.id}`}>
      <View style={[styles.row, { gap: theme.space[3] }]}>
        <Text variant="bodyStrong" style={styles.grow}>
          {title}
        </Text>
        <StatusChip status={status} />
      </View>
      <View>
        <Money cents={invoice.amountCents} variant="displayLg" singleLine />
        <Text variant="caption" color={status === 'overdue' ? 'danger' : 'inkMuted'}>
          {guardianDueLabel(invoice.dueDate, today)}
        </Text>
      </View>
      {payable ? (
        <>
          <Button
            label="Copiar código Pix"
            accessibilityLabel={`Copiar código Pix de ${amount}, ${title}`}
            variant={primary ? 'primary' : 'secondary'}
            onPress={() => void onCopy(invoice.pixCopyPaste)}
          />
          {copy !== 'idle' ? (
            <View accessibilityLiveRegion="polite" testID="pix-copy-message">
              <FormMessage
                message={
                  copy === 'copied'
                    ? GUARDIAN_PAGE_MESSAGES.pixCopied
                    : GUARDIAN_PAGE_MESSAGES.pixCopyFailed
                }
                tone={copy === 'copied' ? 'info' : 'error'}
              />
            </View>
          ) : null}
          {copy === 'failed' ? (
            <Text
              selectable
              variant="caption"
              testID="pix-code"
              style={{
                padding: theme.space[3],
                borderRadius: theme.radius.sm,
                borderWidth: theme.line.border,
                borderColor: theme.colors.borderStrong,
                backgroundColor: theme.colors.surface,
              }}
            >
              {invoice.pixCopyPaste}
            </Text>
          ) : null}
          {wide || showQr ? (
            <View style={{ gap: theme.space[2], alignItems: 'center' }}>
              <PixQrCode
                copyPaste={invoice.pixCopyPaste}
                accessibilityLabel={`QR Code do Pix de ${amount}, ${title}`}
              />
              <Text variant="caption" color="inkMuted">
                Ou leia o QR Code com o app do banco em outro aparelho.
              </Text>
            </View>
          ) : (
            <TextLink
              label="Mostrar QR Code"
              accessibilityLabel={`Mostrar QR Code do Pix de ${amount}, ${title}`}
              onPress={() => setShowQr(true)}
            />
          )}
        </>
      ) : (
        <Text color="inkMuted">{GUARDIAN_PAGE_MESSAGES.pixNotReady}</Text>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  grow: { flex: 1, flexShrink: 1 },
  end: { alignItems: 'flex-end' },
});
