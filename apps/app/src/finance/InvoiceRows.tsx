import {
  daysOverdue,
  daysOverdueLabel,
  effectiveStatus,
  formatBRL,
  formatPhoneInput,
  INVOICE_STATUS_LABELS,
  monthName,
  sortByName,
  type FinanceInvoice,
} from '@futfuture/shared';
import { StyleSheet, View } from 'react-native';
import {
  DataHeader,
  DataRow,
  ListRow,
  Money,
  StatusChip,
  visibleColumns,
  type DataColumn,
} from '../components';
import { useLayoutMode } from '../frame/useLayoutMode';
import { useTheme } from '../theme';

/** "10/11". */
export function shortDate(date: string): string {
  return `${date.slice(8, 10)}/${date.slice(5, 7)}`;
}

/** Turmas abertas do aluno, em ordem alfabética, ou "Sem turma". */
function classGroupText(invoice: FinanceInvoice, names: ReadonlyMap<string, string>): string {
  const list = sortByName(
    invoice.classGroupIds.map((id) => ({ name: names.get(id) ?? 'Turma' })),
  ).map((group) => group.name);
  return list.length > 0 ? list.join(', ') : 'Sem turma';
}

/**
 * Quando venceu ou vence. Atrasada: os dias de atraso e o telefone do responsável (para cobrar),
 * e o mês quando não é o da tela. Cancelada e paga: só o vencimento.
 */
export function dueText(
  invoice: FinanceInvoice,
  today: string,
  month: string,
  { visible = false }: { visible?: boolean } = {},
): string {
  const status = effectiveStatus(invoice, today);
  const parts: string[] = [];
  if (invoice.referenceMonth !== month)
    parts.push(`Mensalidade de ${monthName(invoice.referenceMonth)}`);
  if (status === 'overdue') {
    parts.push(daysOverdueLabel(daysOverdue(invoice.dueDate, today)));
    if (invoice.guardianPhone) {
      const phone = formatPhoneInput(invoice.guardianPhone);
      // Na tela, o telefone não quebra no meio ("(12) 99000-" numa linha e "0003" na outra):
      // espaço e hífen que não quebram. O leitor de tela recebe o texto comum.
      parts.push(visible ? phone.replace(' ', ' ').replace('-', '‑') : phone);
    }
  } else {
    parts.push(`Vence ${shortDate(invoice.dueDate)}`);
  }
  return parts.join(' · ');
}

const COLUMNS: DataColumn[] = [
  { key: 'name', label: 'Aluno', flex: 3 },
  { key: 'groups', label: 'Turma', flex: 2 },
  { key: 'due', label: 'Vencimento', flex: 3 },
  { key: 'amount', label: 'Valor', flex: 2 },
  { key: 'status', label: 'Situação', flex: 2 },
];

interface InvoiceRowsProps {
  /** Já filtradas e na ordem da tela. */
  invoices: readonly FinanceInvoice[];
  classGroupNames: ReadonlyMap<string, string>;
  today: string;
  /** Mês da tela ("YYYY-MM-01"). */
  month: string;
  onOpen: (invoice: FinanceInvoice) => void;
}

/**
 * Linhas de cobrança. Web larga: colunas (aluno, turma, vencimento, valor, situação). Celular:
 * nome e detalhe à esquerda, valor e situação à direita. A situação é sempre palavra e ícone.
 */
export function InvoiceRows({ invoices, classGroupNames, today, month, onOpen }: InvoiceRowsProps) {
  const theme = useTheme();
  const wide = useLayoutMode() === 'wide';

  if (!wide) {
    return (
      <>
        {invoices.map((invoice, index) => {
          const status = effectiveStatus(invoice, today);
          const name = invoice.studentName ?? 'Aluno';
          const detail = dueText(invoice, today, month);
          return (
            <ListRow
              key={invoice.id}
              title={name}
              detail={dueText(invoice, today, month, { visible: true })}
              divider={index < invoices.length - 1}
              onPress={() => onOpen(invoice)}
              accessibilityLabel={`${name}, ${formatBRL(invoice.amountCents)}, ${INVOICE_STATUS_LABELS[status]}, ${detail}`}
              right={
                <View style={[styles.right, { gap: theme.space[1] }]}>
                  <Money cents={invoice.amountCents} singleLine />
                  <StatusChip status={status} />
                </View>
              }
            />
          );
        })}
      </>
    );
  }

  const rows = invoices.map((invoice) => {
    const status = effectiveStatus(invoice, today);
    return {
      invoice,
      status,
      label: dueText(invoice, today, month),
      cells: {
        name: invoice.studentName ?? 'Aluno',
        groups: classGroupText(invoice, classGroupNames),
        due: dueText(invoice, today, month, { visible: true }),
        amount: <Money cents={invoice.amountCents} singleLine />,
        status: <StatusChip status={status} />,
      },
    };
  });
  const columns = visibleColumns(
    COLUMNS,
    rows.map((row) => row.cells),
  );
  return (
    <>
      <DataHeader columns={columns} />
      {rows.map(({ invoice, status, label, cells }, index) => (
        <DataRow
          key={invoice.id}
          columns={columns}
          title={cells.name}
          cells={cells}
          divider={index < rows.length - 1}
          onPress={() => onOpen(invoice)}
          accessibilityLabel={`${cells.name}, ${formatBRL(invoice.amountCents)}, ${INVOICE_STATUS_LABELS[status]}, ${label}`}
        />
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  right: { alignItems: 'flex-end' },
});
