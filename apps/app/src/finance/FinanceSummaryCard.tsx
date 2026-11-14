import type { FinanceTotals, MonthSummary } from '@futfuture/shared';
import { StyleSheet, View } from 'react-native';
import { Card, Money, Text, TextLink } from '../components';
import { useLayoutMode } from '../frame/useLayoutMode';
import { useTheme } from '../theme';

/** "1 cobrança", "12 cobranças". */
export function invoiceCountLabel(count: number): string {
  return count === 1 ? '1 cobrança' : `${count} cobranças`;
}

interface MetricProps {
  label: string;
  totals: FinanceTotals;
  testID: string;
}

function Metric({ label, totals, testID }: MetricProps) {
  const theme = useTheme();
  return (
    <View
      testID={testID}
      accessible
      accessibilityLabel={`${label}: ${invoiceCountLabel(totals.count)}`}
      style={[styles.metric, { gap: theme.space[1] }]}
    >
      <Text variant="label" color="inkMuted">
        {label}
      </Text>
      <Money cents={totals.cents} variant="title" singleLine />
      <Text variant="caption" color="inkMuted">
        {invoiceCountLabel(totals.count)}
      </Text>
    </View>
  );
}

interface FinanceSummaryCardProps {
  /** "Novembro de 2026". */
  title: string;
  summary: MonthSummary;
  /** Mostra as atrasadas de todos os meses (o filtro "Atrasadas"). */
  onShowOverdue: () => void;
}

/**
 * Os quatro números do mês: esperado, recebido, pendente e atrasado, com valor e quantidade.
 * Web larga: lado a lado; celular: dois por linha. As atrasadas de outros meses ficam numa
 * linha à parte (não entram nos números do mês).
 */
export function FinanceSummaryCard({ title, summary, onShowOverdue }: FinanceSummaryCardProps) {
  const theme = useTheme();
  const wide = useLayoutMode() === 'wide';
  const basis = wide ? '25%' : '50%';
  const metrics = [
    { label: 'Esperado', totals: summary.expected, testID: 'metric-expected' },
    { label: 'Recebido', totals: summary.received, testID: 'metric-received' },
    { label: 'Pendente', totals: summary.pending, testID: 'metric-pending' },
    { label: 'Atrasado', totals: summary.overdue, testID: 'metric-overdue' },
  ];
  const other = summary.otherMonthsOverdue;
  return (
    <Card testID="finance-summary">
      <Text variant="heading" accessibilityRole="header">
        {title}
      </Text>
      <View style={[styles.grid, { rowGap: theme.space[4] }]}>
        {metrics.map((metric) => (
          <View key={metric.testID} style={{ flexBasis: basis, paddingRight: theme.space[3] }}>
            <Metric {...metric} />
          </View>
        ))}
      </View>
      {other.count > 0 ? (
        <View style={[styles.other, { gap: theme.space[2] }]} testID="other-months-overdue">
          <Text variant="caption" color="inkMuted" style={styles.shrink}>
            {`Além disso, ${invoiceCountLabel(other.count)} atrasada${other.count === 1 ? '' : 's'} de meses anteriores.`}
          </Text>
          <TextLink label="Ver atrasadas" onPress={onShowOverdue} />
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  metric: { minWidth: 0 },
  other: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  shrink: { flexShrink: 1 },
});
