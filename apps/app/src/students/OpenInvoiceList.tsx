import { effectiveStatus, formatBRL, INVOICE_STATUS_LABELS, monthName } from '@futfuture/shared';
import { StyleSheet, View } from 'react-native';
import { Money, StatusChip, Text } from '../components';
import { shortDate } from '../finance/InvoiceRows';
import { useTheme } from '../theme';
import type { OpenInvoice } from './api';

/** "Mensalidade de novembro de 2026". */
function invoiceTitle(invoice: OpenInvoice): string {
  return `Mensalidade de ${monthName(invoice.reference_month)} de ${invoice.reference_month.slice(0, 4)}`;
}

/** O que a confirmação diz quando o aluno tem cobrança em aberto. */
export function openInvoicesMessage(invoices: readonly OpenInvoice[]): string {
  const total = formatBRL(invoices.reduce((sum, invoice) => sum + invoice.amount_cents, 0));
  const count =
    invoices.length === 1
      ? `uma cobrança em aberto (${total})`
      : `${invoices.length} cobranças em aberto (${total} no total)`;
  return `O aluno sai de todas as turmas e tem ${count}. Cancele se a escola não vai mais cobrar; mantenha se ainda há valor a receber.`;
}

interface OpenInvoiceListProps {
  invoices: readonly OpenInvoice[];
  /** Hoje no fuso da escola: pendente com vencimento passado aparece como Atrasada. */
  today: string;
}

/** As cobranças em aberto do aluno, na confirmação de inativar: mês, vencimento, valor e situação. */
export function OpenInvoiceList({ invoices, today }: OpenInvoiceListProps) {
  const theme = useTheme();
  return (
    <View style={{ gap: theme.space[3] }} testID="open-invoices">
      {invoices.map((invoice) => {
        const status = effectiveStatus(
          { status: invoice.status, dueDate: invoice.due_date },
          today,
        );
        const title = invoiceTitle(invoice);
        const due = `Vence ${shortDate(invoice.due_date)}`;
        return (
          <View
            key={invoice.id}
            accessible
            accessibilityLabel={`${title}, ${due}, ${formatBRL(invoice.amount_cents)}, ${INVOICE_STATUS_LABELS[status]}`}
            style={[styles.row, { gap: theme.space[3] }]}
          >
            <View style={styles.text}>
              <Text variant="bodyStrong">{title}</Text>
              <Text variant="caption" color="inkMuted">
                {due}
              </Text>
            </View>
            <View style={[styles.right, { gap: theme.space[1] }]}>
              <Money cents={invoice.amount_cents} singleLine />
              <StatusChip status={status} />
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  text: { flex: 1 },
  right: { alignItems: 'flex-end' },
});
