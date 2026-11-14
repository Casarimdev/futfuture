import {
  daysOverdue,
  daysOverdueLabel,
  effectiveStatus,
  formatBRL,
  formatPhoneInput,
  isOpenInvoice,
  monthName,
  paidOnError,
  paidOnRange,
  schoolToday,
  toDateInput,
  type FinanceInvoice,
} from '@futfuture/shared';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import type { SchoolSummary } from '../auth/AuthProvider';
import { FormMessage } from '../auth/FormMessage';
import type { Result } from '../classGroups/api';
import {
  Button,
  Card,
  ConfirmCard,
  DateField,
  FrameHeader,
  Money,
  Screen,
  StatusChip,
  Text,
} from '../components';
import { useTheme } from '../theme';
import {
  cancelInvoice,
  getInvoice,
  markPaidManual,
  undoManualPayment,
  type InvoiceDetail,
  type InvoiceRecord,
} from './api';

export interface InvoiceViewApi {
  getInvoice: (schoolId: string, invoiceId: string) => Promise<Result<InvoiceDetail>>;
  markPaidManual: (invoiceId: string, paidOn: string) => Promise<Result<InvoiceRecord>>;
  undoManualPayment: (invoiceId: string) => Promise<Result<InvoiceRecord>>;
  cancelInvoice: (invoiceId: string) => Promise<Result<InvoiceRecord>>;
}

const DEFAULT_API: InvoiceViewApi = {
  getInvoice,
  markPaidManual,
  undoManualPayment,
  cancelInvoice,
};

type Load =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; detail: InvoiceDetail };

/** O que está aberto: nada, o formulário da baixa, ou uma confirmação. */
type Panel = 'none' | 'pay' | 'cancel' | 'undo';

/** "Mensalidade de novembro de 2026". */
function monthText(invoice: FinanceInvoice): string {
  return `Mensalidade de ${monthName(invoice.referenceMonth)} de ${invoice.referenceMonth.slice(0, 4)}`;
}

function Line({ label, value }: { label: string; value: string }) {
  const theme = useTheme();
  return (
    <View style={[styles.line, { gap: theme.space[3] }]}>
      <Text variant="label" color="inkMuted" style={styles.lineLabel}>
        {label}
      </Text>
      <Text style={styles.lineValue}>{value}</Text>
    </View>
  );
}

interface InvoiceViewProps {
  school: SchoolSummary;
  invoiceId: string;
  api?: InvoiceViewApi;
}

/**
 * Uma cobrança: valor, situação (palavra e ícone), vencimento, responsável e o que dá para fazer.
 * Pendente ou atrasada: "Marcar como pago por fora" (o principal, no rodapé, com a data do
 * pagamento) e "Cancelar cobrança" (com confirmação). Paga por fora: "Desfazer pagamento por
 * fora" (com confirmação). Paga pelo app e cancelada não mudam mais.
 */
export function InvoiceView({ school, invoiceId, api = DEFAULT_API }: InvoiceViewProps) {
  const theme = useTheme();
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [panel, setPanel] = useState<Panel>('none');
  const [paidOn, setPaidOn] = useState('');
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const fetchInvoice = useCallback(async () => {
    const result = await api.getInvoice(school.id, invoiceId);
    setLoad(
      result.error === null
        ? { status: 'ready', detail: result.data }
        : { status: 'error', message: result.error },
    );
  }, [api, school.id, invoiceId]);

  useFocusEffect(
    useCallback(() => {
      void fetchInvoice();
    }, [fetchInvoice]),
  );

  function openPanel(next: Panel, today: string) {
    setActionError(null);
    setDone(null);
    setFieldError(undefined);
    if (next === 'pay') setPaidOn(today);
    setPanel(next);
  }

  async function run(action: () => Promise<Result<InvoiceRecord>>, message: string) {
    if (busy) return;
    setBusy(true);
    setActionError(null);
    try {
      const result = await action();
      if (result.error !== null) {
        setActionError(result.error);
        return;
      }
      setPanel('none');
      setDone(message);
      await fetchInvoice();
    } finally {
      setBusy(false);
    }
  }

  const back = <FrameHeader eyebrow="Financeiro" title="Cobrança" fallbackHref="/financeiro" />;

  if (load.status === 'loading') {
    return (
      <Screen top={back}>
        <ActivityIndicator color={theme.colors.brand} accessibilityLabel="Carregando a cobrança" />
      </Screen>
    );
  }
  if (load.status === 'error') {
    return (
      <Screen top={back}>
        <FormMessage message={load.message} tone="error" />
        <Button
          label="Tentar de novo"
          variant="secondary"
          onPress={() => {
            setLoad({ status: 'loading' });
            void fetchInvoice();
          }}
        />
      </Screen>
    );
  }

  const { invoice, today } = load.detail;
  const status = effectiveStatus(invoice, today);
  const open = isOpenInvoice(status);
  const name = invoice.studentName ?? 'Aluno';
  const amount = formatBRL(invoice.amountCents);
  const range = paidOnRange(today);
  const reopensAs = invoice.dueDate < today ? 'atrasada' : 'pendente';

  function confirmPayment() {
    const error = paidOnError(paidOn || null, today);
    setFieldError(error ?? undefined);
    if (error) return;
    void run(() => api.markPaidManual(invoice.id, paidOn), 'Pagamento por fora registrado.');
  }

  // Um principal por tela, no rodapé: a baixa (abre o formulário, depois confirma).
  const footer = open ? (
    panel === 'pay' ? (
      <Button
        label="Confirmar pagamento"
        loading={busy}
        onPress={confirmPayment}
        testID="confirm-payment"
      />
    ) : (
      <Button
        label="Marcar como pago por fora"
        onPress={() => openPanel('pay', today)}
        testID="mark-paid"
      />
    )
  ) : undefined;

  return (
    <Screen
      top={
        <FrameHeader
          eyebrow="Financeiro"
          title={name}
          subtitle={monthText(invoice)}
          fallbackHref="/financeiro"
        />
      }
      footer={footer}
    >
      {done ? (
        // Região viva: o leitor de tela anuncia que a baixa, o desfazer ou o cancelamento deu certo.
        <Text accessibilityLiveRegion="polite" accessibilityRole="alert" testID="action-done">
          {done}
        </Text>
      ) : null}
      <Card testID="invoice-card">
        <View style={[styles.head, { gap: theme.space[3] }]}>
          <Money cents={invoice.amountCents} variant="title" singleLine />
          <StatusChip status={status} />
        </View>
        <View style={{ gap: theme.space[2] }}>
          <Line label="Vencimento" value={toDateInput(invoice.dueDate)} />
          {status === 'overdue' ? (
            <Line label="Atraso" value={daysOverdueLabel(daysOverdue(invoice.dueDate, today))} />
          ) : null}
          {invoice.guardianName ? <Line label="Responsável" value={invoice.guardianName} /> : null}
          {invoice.guardianPhone ? (
            <Line label="Telefone" value={formatPhoneInput(invoice.guardianPhone)} />
          ) : null}
          {invoice.paidAt ? (
            <Line
              label="Pago em"
              value={toDateInput(schoolToday(school.timezone, new Date(invoice.paidAt)))}
            />
          ) : null}
          {invoice.status === 'paid_manual' ? <Line label="Forma" value="Pago por fora" /> : null}
          {invoice.status === 'paid' ? <Line label="Forma" value="Pago pelo app" /> : null}
          {invoice.cancelledAt ? (
            <Line
              label="Cancelada em"
              value={toDateInput(schoolToday(school.timezone, new Date(invoice.cancelledAt)))}
            />
          ) : null}
          {invoice.studentActive === false ? <Line label="Aluno" value="Inativo" /> : null}
        </View>
      </Card>

      {actionError ? <FormMessage message={actionError} tone="error" /> : null}

      {open && panel === 'pay' ? (
        <Card testID="pay-panel">
          <Text variant="heading" accessibilityRole="header">
            Pago por fora
          </Text>
          <Text color="inkMuted">
            {`Dinheiro ou Pix direto para a escola. A cobrança de ${amount} fica paga, sem taxa.`}
          </Text>
          <DateField
            label="Data do pagamento"
            value={paidOn}
            onChange={(next) => {
              setPaidOn(next);
              setFieldError(undefined);
            }}
            min={range.min}
            max={range.max}
            error={fieldError}
            hint="Ex.: 13/11/2026. Até 60 dias atrás."
            testID="paid-on"
          />
          <Button label="Desistir da baixa" variant="secondary" onPress={() => setPanel('none')} />
        </Card>
      ) : null}

      {open && panel === 'cancel' ? (
        <ConfirmCard
          title="Cancelar esta cobrança?"
          message={`A mensalidade de ${monthName(invoice.referenceMonth)} de ${name} (${amount}) fica cancelada e não pode ser reaberta.`}
          actions={[
            {
              label: 'Cancelar cobrança',
              loading: busy,
              onPress: () => void run(() => api.cancelInvoice(invoice.id), 'Cobrança cancelada.'),
            },
            { label: 'Manter cobrança', onPress: () => setPanel('none') },
          ]}
        />
      ) : null}
      {open && panel === 'none' ? (
        <Button
          label="Cancelar cobrança"
          variant="secondary"
          onPress={() => openPanel('cancel', today)}
          testID="cancel-invoice"
        />
      ) : null}

      {invoice.status === 'paid_manual' ? (
        panel === 'undo' ? (
          <ConfirmCard
            title="Desfazer o pagamento por fora?"
            message={`A cobrança volta a ficar ${reopensAs} e sai do recebido do mês. Use se a baixa foi marcada por engano.`}
            actions={[
              {
                label: 'Desfazer pagamento',
                loading: busy,
                onPress: () =>
                  void run(() => api.undoManualPayment(invoice.id), 'Pagamento por fora desfeito.'),
              },
              { label: 'Manter pago por fora', onPress: () => setPanel('none') },
            ]}
          />
        ) : (
          <Button
            label="Desfazer pagamento por fora"
            variant="secondary"
            onPress={() => openPanel('undo', today)}
            testID="undo-payment"
          />
        )
      ) : null}

      {invoice.status === 'paid' ? (
        <Text color="inkMuted">Paga pelo app. Esta cobrança não muda mais.</Text>
      ) : null}
      {/* Logo depois de cancelar, a mensagem de sucesso já diz isso. */}
      {invoice.status === 'cancelled' && !done ? (
        <Text color="inkMuted">Cobrança cancelada. Ela não muda mais.</Text>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
  line: { flexDirection: 'row' },
  lineLabel: { flex: 2 },
  lineValue: { flex: 3 },
});
