import {
  DISCOUNT_REASON_LABELS,
  discountedAmountCents,
  dueDayLabel,
  formatBRL,
  planForMonth,
  type TuitionPlanVersion,
} from '@futfuture/shared';
import { View } from 'react-native';
import { Button, Card, Money, Text } from '../components';
import { useTheme } from '../theme';
import { monthTitle } from './labels';

interface TuitionSummaryProps {
  versions: readonly TuitionPlanVersion[];
  /** Mês de hoje no fuso da escola ("YYYY-MM-01"). */
  month: string;
  studentActive: boolean;
  onEdit: () => void;
}

/** Valor que a cobrança vai ter e de que é feito: vencimento e desconto. */
function PlanLines({ plan }: { plan: TuitionPlanVersion }) {
  const charged = discountedAmountCents(plan.amountCents, plan.discountPercent);
  if (charged === 0) {
    return <Text>Bolsa integral: não gera cobrança.</Text>;
  }
  return (
    <View>
      <Money cents={charged} variant="displayMd" />
      <Text color="inkMuted">{dueDayLabel(plan.dueDay)}</Text>
      {plan.discountPercent > 0 && plan.discountReason ? (
        <Text color="inkMuted">
          {`${plan.discountPercent}% de desconto (${DISCOUNT_REASON_LABELS[plan.discountReason]}) sobre ${formatBRL(plan.amountCents)}`}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * A mensalidade na ficha do aluno: a que vale neste mês e, se houver, a que começa no mês que
 * vem. Só o dono e o admin veem (o treinador nem carrega).
 */
export function TuitionSummary({ versions, month, studentActive, onEdit }: TuitionSummaryProps) {
  const theme = useTheme();
  const current = planForMonth(versions, month);
  const future = versions.find((version) => version.startMonth > month) ?? null;
  const hasPlan = current !== null || future !== null;

  return (
    <Card>
      <Text variant="heading" accessibilityRole="header">
        Mensalidade
      </Text>
      {current ? <PlanLines plan={current} /> : null}
      {future ? (
        <View style={{ gap: theme.space[1] }}>
          <Text variant="label">
            {current
              ? `A partir de ${monthTitle(future.startMonth).toLowerCase()}`
              : `Começa a cobrar em ${monthTitle(future.startMonth).toLowerCase()}`}
          </Text>
          <PlanLines plan={future} />
        </View>
      ) : null}
      {!hasPlan ? (
        <Text color="inkMuted">Sem mensalidade: este aluno não recebe cobrança.</Text>
      ) : null}
      {studentActive ? (
        <Button
          label={hasPlan ? 'Mudar mensalidade' : 'Definir mensalidade'}
          variant="secondary"
          onPress={onEdit}
        />
      ) : (
        <Text color="inkMuted">Aluno inativo: não recebe cobrança.</Text>
      )}
    </Card>
  );
}
