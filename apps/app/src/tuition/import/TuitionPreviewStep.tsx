import {
  addMonths,
  formatBRL,
  monthStart,
  sortTuitionPreview,
  summarizeTuitionPreview,
  tuitionRowErrorMessage,
  type TuitionPreviewRow,
} from '@futfuture/shared';
import { ChevronDown, ChevronUp } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { Button, Card, ChoiceList, ListRow, Text, TextField } from '../../components';
import { FormMessage } from '../../auth/FormMessage';
import { useTheme } from '../../theme';
import { monthTitle } from '../labels';
import { TuitionStatusCount, TuitionStatusIcon, tuitionStatusLook } from './tuitionStatus';

/** Dia e mês de início para quem ainda não tem mensalidade. */
export interface NewPlanChoice {
  dueDay: number | null;
  startMonth: string | null;
}

interface TuitionPreviewStepProps {
  preview: readonly TuitionPreviewRow[];
  /** Quantas das linhas com valor novo são de alunos ainda sem mensalidade. */
  newPlans: number;
  /** Hoje no fuso da escola. */
  today: string;
  sending: boolean;
  message: string | null;
  onConfirm: (choice: NewPlanChoice) => void;
  onRestart: () => void;
  onSeeStudents: () => void;
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

function rowDetail(row: TuitionPreviewRow): string {
  if (row.status === 'error') return tuitionRowErrorMessage(row.errors[0] ?? 'unknown');
  const look = tuitionStatusLook(row.status).label;
  if (row.status === 'duplicate_in_file') return `${look}: igual à linha ${row.duplicateOfLine}.`;
  if (row.amountCents === null || row.status === 'template_example') return look;
  return `${look}: ${formatBRL(row.amountCents)}`;
}

function Rows({ rows }: { rows: readonly TuitionPreviewRow[] }) {
  return (
    <>
      {rows.map((row, index) => (
        <ListRow
          key={row.line}
          title={row.name ? `Linha ${row.line} · ${row.name}` : `Linha ${row.line}`}
          detail={rowDetail(row)}
          divider={index < rows.length - 1}
          right={<TuitionStatusIcon status={row.status} />}
        />
      ))}
    </>
  );
}

/**
 * Prévia da importação dos valores: com problema sempre à vista, o resto numa seção que abre com
 * um toque. A correção é na planilha (o dono escolhe de novo). Para quem ainda não tem
 * mensalidade, pede o dia do vencimento e o mês de início.
 */
export function TuitionPreviewStep({
  preview,
  newPlans,
  today,
  sending,
  message,
  onConfirm,
  onRestart,
  onSeeStudents,
}: TuitionPreviewStepProps) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const [dueDay, setDueDay] = useState('');
  const [dueDayError, setDueDayError] = useState<string | undefined>();
  const current = monthStart(today);
  const next = addMonths(current, 1);
  const [startMonth, setStartMonth] = useState<string>(current);
  const summary = summarizeTuitionPreview(preview);
  const sorted = sortTuitionPreview(preview);
  const attention = sorted.filter((row) => row.status === 'error');
  const rest = sorted.filter((row) => row.status !== 'error');
  const Chevron = open ? ChevronUp : ChevronDown;

  function confirm() {
    if (newPlans === 0) {
      onConfirm({ dueDay: null, startMonth: null });
      return;
    }
    const day = /^\d{1,2}$/.test(dueDay.trim()) ? Number(dueDay.trim()) : NaN;
    if (!(day >= 1 && day <= 31)) {
      setDueDayError('O dia do vencimento vai de 1 a 31.');
      return;
    }
    setDueDayError(undefined);
    onConfirm({ dueDay: day, startMonth });
  }

  return (
    <>
      <View style={{ gap: theme.space[2] }}>
        <Text variant="heading" accessibilityRole="header">
          Confira antes de salvar
        </Text>
        <TuitionStatusCount
          status="ok"
          text={plural(summary.ready, 'valor novo para salvar', 'valores novos para salvar')}
        />
        {summary.unchanged > 0 ? (
          <TuitionStatusCount
            status="unchanged"
            text={plural(summary.unchanged, 'aluno já com este valor', 'alunos já com este valor')}
          />
        ) : null}
        {summary.errors > 0 ? (
          <TuitionStatusCount
            status="error"
            text={plural(summary.errors, 'linha com problema', 'linhas com problema')}
          />
        ) : null}
        {summary.duplicates > 0 ? (
          <TuitionStatusCount
            status="duplicate_in_file"
            text={plural(summary.duplicates, 'linha repetida', 'linhas repetidas')}
          />
        ) : null}
      </View>

      {attention.length > 0 ? (
        <View style={{ gap: theme.space[2] }}>
          <Text variant="label">Ficam de fora</Text>
          <Card>
            <Rows rows={attention} />
          </Card>
          <Text color="inkMuted">Para incluir, corrija a planilha e escolha de novo.</Text>
        </View>
      ) : null}

      {rest.length > 0 ? (
        <Card>
          <ListRow
            title={`Ver as outras linhas (${rest.length})`}
            divider={open}
            onPress={() => setOpen((value) => !value)}
            accessibilityState={{ expanded: open }}
            right={
              <Chevron
                color={theme.colors.inkMuted}
                size={theme.size.icon}
                strokeWidth={theme.line.icon}
              />
            }
          />
          {open ? <Rows rows={rest} /> : null}
        </Card>
      ) : null}

      {summary.ready > 0 ? (
        <>
          {newPlans > 0 ? (
            <View style={{ gap: theme.space[3] }}>
              <Text variant="heading" accessibilityRole="header">
                {plural(newPlans, 'aluno ainda sem mensalidade', 'alunos ainda sem mensalidade')}
              </Text>
              <TextField
                label="Dia do vencimento"
                value={dueDay}
                onChangeText={setDueDay}
                placeholder="10"
                keyboardType="number-pad"
                inputMode="numeric"
                maxLength={2}
                hint="De 1 a 31. Em meses mais curtos, vence no último dia."
                error={dueDayError}
              />
              <ChoiceList
                label="Começar a cobrar em"
                options={[
                  { value: current, title: `${monthTitle(current)} (este mês)` },
                  { value: next, title: monthTitle(next) },
                ]}
                value={startMonth}
                onChange={setStartMonth}
              />
            </View>
          ) : null}
          <Text color="inkMuted">
            {`Quem já tem mensalidade mantém o dia do vencimento e o desconto. Se já recebeu a cobrança de ${monthTitle(current).toLowerCase()}, o valor novo vale a partir de ${monthTitle(next).toLowerCase()}.`}
          </Text>
        </>
      ) : (
        <Text color="inkMuted">
          {summary.unchanged > 0 && summary.errors === 0
            ? 'Não há valor novo para salvar: todos os alunos desta planilha já estão com estes valores.'
            : 'Não há valor novo para salvar. Corrija a planilha e escolha de novo.'}
        </Text>
      )}

      <FormMessage message={message} tone="error" />
      {summary.ready === 0 ? (
        <Button label="Ver os alunos" onPress={onSeeStudents} />
      ) : (
        <Button
          label={`Salvar ${plural(summary.ready, 'mensalidade', 'mensalidades')}`}
          loading={sending}
          onPress={confirm}
        />
      )}
      <Button label="Escolher outra planilha" variant="secondary" onPress={onRestart} />
    </>
  );
}
