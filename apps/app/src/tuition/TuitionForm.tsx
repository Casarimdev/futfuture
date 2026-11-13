import {
  DISCOUNT_REASON_LABELS,
  DISCOUNT_REASONS,
  centsToInput,
  dueDateFor,
  fieldErrors,
  formatBRL,
  discountedAmountCents,
  isTuitionAmount,
  monthStart,
  parseMoneyToCents,
  tuitionPlanFormSchema,
  type DiscountReason,
  type TuitionPlanFormData,
  type TuitionPlanFormInput,
  type TuitionPlanVersion,
  type TuitionStartRule,
} from '@futfuture/shared';
import { useState } from 'react';
import { View } from 'react-native';
import { Button, ChoiceList, Text, TextField, type ChoiceOption } from '../components';
import { FormMessage } from '../auth/FormMessage';
import { useTheme } from '../theme';
import { monthTitle } from './labels';

type Errors = Partial<Record<keyof TuitionPlanFormInput, string>>;

interface TuitionFormProps {
  /** Versão mais recente (para começar preenchido), ou `null` sem mensalidade. */
  initial: TuitionPlanVersion | null;
  /** Se o dono escolhe o mês de início (`tuitionStartRule`) ou se ele é fixo. */
  rule: TuitionStartRule;
  /** Hoje no fuso da escola. */
  today: string;
  /** Aluno: com desconto. Turma: sem (cada aluno mantém o dele). */
  withDiscount: boolean;
  submitLabel: string;
  /** Texto abaixo do mês de início (ex.: na turma, quem já foi cobrado). */
  startNote?: string;
  /** Grava. Devolve a frase de erro, ou `null` se deu certo. */
  onSubmit: (data: TuitionPlanFormData) => Promise<string | null>;
}

const REASON_OPTIONS: ChoiceOption[] = DISCOUNT_REASONS.map((reason) => ({
  value: reason,
  title: DISCOUNT_REASON_LABELS[reason],
}));

function dayOf(date: string): number {
  return Number(date.slice(8, 10));
}

/** Dia de vencimento digitado, se for válido. */
function parseDueDay(text: string): number | null {
  const day = /^\d{1,2}$/.test(text.trim()) ? Number(text.trim()) : NaN;
  return day >= 1 && day <= 31 ? day : null;
}

function parseDiscount(text: string): number | null {
  const clean = text.replace('%', '').trim();
  if (clean === '') return 0;
  const value = /^\d{1,3}$/.test(clean) ? Number(clean) : NaN;
  return value >= 0 && value <= 100 ? value : null;
}

/** Linha de baixo de cada mês: quando vence a primeira cobrança. */
function startDetail(month: string, dueDay: number | null, today: string): string | undefined {
  if (dueDay === null) return undefined;
  const due = dueDateFor(month, dueDay);
  const name = monthTitle(month).toLowerCase();
  if (monthStart(today) === month && today > due) {
    return `O dia ${dueDay} já passou: valor cheio, vencendo no dia em que a cobrança for criada.`;
  }
  return `Primeira cobrança vence em ${dayOf(due)} de ${name}.`;
}

/**
 * Valor, dia do vencimento e, para um aluno, desconto. O valor final aparece na hora. O mês de
 * início só se escolhe quando a regra deixa; se não, a tela diz a partir de quando vale.
 */
export function TuitionForm({
  initial,
  rule,
  today,
  withDiscount,
  submitLabel,
  startNote,
  onSubmit,
}: TuitionFormProps) {
  const theme = useTheme();
  const [amount, setAmount] = useState(initial ? centsToInput(initial.amountCents) : '');
  const [dueDay, setDueDay] = useState(initial ? String(initial.dueDay) : '');
  const [discount, setDiscount] = useState(
    initial && initial.discountPercent > 0 ? String(initial.discountPercent) : '',
  );
  const [reason, setReason] = useState<DiscountReason | null>(initial?.discountReason ?? null);
  // O mês atual vem marcado.
  const [startMonth, setStartMonth] = useState<string | null>(
    rule.kind === 'choice' ? rule.options[0] : null,
  );
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const cents = parseMoneyToCents(amount);
  const percent = withDiscount ? parseDiscount(discount) : 0;
  const day = parseDueDay(dueDay);
  const charged =
    cents !== null && isTuitionAmount(cents) && percent !== null
      ? discountedAmountCents(cents, percent)
      : null;

  async function handleSubmit() {
    if (saving) return;
    setFormError(null);
    const parsed = tuitionPlanFormSchema.safeParse({
      amount,
      dueDay,
      discountPercent: withDiscount ? discount : '',
      discountReason: withDiscount ? reason : null,
      startMonth: rule.kind === 'choice' ? startMonth : null,
    });
    if (!parsed.success) {
      setErrors(fieldErrors<keyof TuitionPlanFormInput>(parsed.error));
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      setFormError(await onSubmit(parsed.data));
    } finally {
      setSaving(false);
    }
  }

  const startOptions: ChoiceOption[] =
    rule.kind === 'choice'
      ? rule.options.map((month, index) => ({
          value: month,
          title: index === 0 ? `${monthTitle(month)} (este mês)` : monthTitle(month),
          detail: startDetail(month, day, today),
        }))
      : [];

  return (
    <>
      <TextField
        label="Valor da mensalidade (R$)"
        value={amount}
        onChangeText={setAmount}
        placeholder="150,00"
        keyboardType="decimal-pad"
        inputMode="decimal"
        error={errors.amount}
      />
      <TextField
        label="Dia do vencimento"
        value={dueDay}
        onChangeText={setDueDay}
        placeholder="10"
        keyboardType="number-pad"
        inputMode="numeric"
        maxLength={2}
        hint="De 1 a 31. Em meses mais curtos, vence no último dia."
        error={errors.dueDay}
      />
      {withDiscount ? (
        <>
          <TextField
            label="Desconto (%)"
            value={discount}
            onChangeText={setDiscount}
            placeholder="0"
            keyboardType="number-pad"
            inputMode="numeric"
            maxLength={4}
            hint="Deixe em branco se não tiver."
            error={errors.discountPercent}
          />
          {percent !== null && percent > 0 ? (
            <ChoiceList
              label="Motivo do desconto"
              options={REASON_OPTIONS}
              value={reason}
              onChange={(value) => setReason(value as DiscountReason)}
              error={errors.discountReason}
            />
          ) : null}
        </>
      ) : null}

      {charged !== null ? (
        <View
          accessible
          accessibilityLiveRegion="polite"
          accessibilityLabel={
            charged === 0
              ? 'Bolsa integral: não gera cobrança.'
              : `Valor da cobrança: ${formatBRL(charged)}`
          }
          style={{ gap: theme.space[1] }}
        >
          {charged === 0 ? (
            <Text variant="bodyStrong">Bolsa integral: não gera cobrança.</Text>
          ) : (
            <>
              <Text variant="label">Valor da cobrança</Text>
              <Text variant="displayMd" tabular>
                {formatBRL(charged)}
              </Text>
            </>
          )}
        </View>
      ) : null}

      {rule.kind === 'choice' ? (
        <ChoiceList
          label="Começar a cobrar em"
          options={startOptions}
          value={startMonth}
          onChange={setStartMonth}
          error={errors.startMonth}
        />
      ) : (
        <Text>
          {`${monthTitle(monthStart(today))} já está valendo com o valor de agora. A mudança vale a partir de ${monthTitle(rule.month).toLowerCase()}.`}
        </Text>
      )}
      {startNote ? <Text color="inkMuted">{startNote}</Text> : null}

      <FormMessage message={formError} tone="error" />
      <Button label={submitLabel} onPress={handleSubmit} loading={saving} />
    </>
  );
}
