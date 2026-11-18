import {
  formatBRL,
  formatDayMonth,
  MISSING_THRESHOLD,
  monthName,
  overdueMessage,
  type WeekPresence,
} from '@futfuture/shared';
import { Check, Clock, FlaskConical, TrendingUp } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Card, Money, ProgressBar, Tag, Text, TextLink } from '../components';
import type { FinanceSummary } from '../finance/financeSummary';
import { useLayoutMode } from '../frame/useLayoutMode';
import { useTheme } from '../theme';
import { WhatsAppPanel, type WhatsAppPanelProps } from './WhatsAppPanel';
import { guardianLinkApi } from '../students/guardianLinkApi';

/** Cartão de resumo: título pequeno em cima e o número grande (docs/design/…-inicio-computador). */
function SummaryCard({
  title,
  demo = false,
  accessibilityLabel,
  children,
  testID,
}: {
  title: string;
  demo?: boolean;
  /** Resumo do cartão para o leitor de tela (barras e números grandes juntos numa frase). */
  accessibilityLabel?: string;
  children: ReactNode;
  testID?: string;
}) {
  const theme = useTheme();
  return (
    <Card style={styles.fill} testID={testID}>
      {/* O título nunca some: se o selo não couber ao lado, ele desce para a linha de baixo. */}
      <View testID="summary-title-row" style={[styles.titleWrap, { gap: theme.space[2] }]}>
        <Text variant="label" color="inkMuted" style={styles.title}>
          {title}
        </Text>
        {demo ? <Tag label="Demonstração" Icon={FlaskConical} testID="demo-tag" /> : null}
      </View>
      <View
        accessible={accessibilityLabel !== undefined}
        accessibilityLabel={accessibilityLabel}
        style={{ gap: theme.space[2] }}
      >
        {children}
      </View>
    </Card>
  );
}

export function ActiveStudentsCard({
  count,
  newThisMonth,
}: {
  count: number;
  newThisMonth: number;
}) {
  const theme = useTheme();
  const news = newThisMonth === 1 ? '1 novo este mês' : `${newThisMonth} novos este mês`;
  return (
    <SummaryCard
      title="Alunos ativos"
      testID="card-active-students"
      accessibilityLabel={`${count} alunos ativos, ${news}`}
    >
      <Text variant="displayXl" tabular>
        {count}
      </Text>
      {newThisMonth > 0 ? (
        <View style={[styles.titleRow, { gap: theme.space[1] }]}>
          <TrendingUp
            color={theme.colors.brand}
            size={theme.typography.label.style.lineHeight}
            strokeWidth={theme.line.icon}
          />
          <Text variant="label" color="brand">
            {news}
          </Text>
        </View>
      ) : null}
    </SummaryCard>
  );
}

export function WeekPresenceCard({ week, today }: { week: WeekPresence; today: string }) {
  const theme = useTheme();
  // No celular, uma letra por dia (S T Q Q S S D) para não quebrar; o leitor de tela ouve o
  // resumo do cartão com os nomes completos.
  const wide = useLayoutMode() === 'wide';
  const barMax = theme.space[8];
  const spoken = week.days
    .filter((day) => day.total > 0)
    .map((day) => `${day.spoken}: ${day.present} de ${day.total} presentes`);
  const label =
    week.percent === null
      ? 'Presença da semana: nenhuma chamada ainda'
      : `Presença da semana: ${week.percent}%. ${spoken.join('. ')}`;
  return (
    <SummaryCard title="Presença da semana" testID="card-week" accessibilityLabel={label}>
      <Text variant="displayXl" tabular>
        {week.percent === null ? '–' : `${week.percent}%`}
      </Text>
      <View style={[styles.bars, { gap: theme.space[1] }]}>
        {week.days.map((day) => {
          const isToday = day.date === today;
          const height =
            day.total > 0
              ? Math.max(theme.space[1], Math.round((barMax * day.present) / day.total))
              : theme.line.focus;
          return (
            <View key={day.date} style={[styles.fill, styles.bar, { gap: theme.space[1] }]}>
              <View style={{ height: barMax, justifyContent: 'flex-end', alignSelf: 'stretch' }}>
                <View
                  testID={`week-bar-${day.date}`}
                  style={{
                    height,
                    borderRadius: theme.radius.sm,
                    backgroundColor:
                      day.total === 0
                        ? theme.colors.border
                        : isToday
                          ? theme.colors.brand
                          : theme.colors.brandTint,
                  }}
                />
              </View>
              <Text
                variant="micro"
                color={isToday ? 'ink' : 'inkMuted'}
                bold={isToday}
                numberOfLines={1}
              >
                {wide ? day.label : day.label.charAt(0)}
              </Text>
            </View>
          );
        })}
      </View>
    </SummaryCard>
  );
}

export function TodayAttendanceCard({ done, total }: { done: number; total: number }) {
  const theme = useTheme();
  return (
    <SummaryCard
      title="Chamadas de hoje"
      testID="card-today-attendance"
      accessibilityLabel={
        total === 0
          ? 'Chamadas de hoje: nenhum treino hoje'
          : `Chamadas de hoje: ${done} de ${total} feitas`
      }
    >
      {total === 0 ? (
        <Text color="inkMuted">Nenhum treino hoje.</Text>
      ) : (
        <>
          <View style={[styles.baseline, { gap: theme.space[1] }]}>
            <Text variant="displayXl" tabular>
              {done}
            </Text>
            <Text variant="displayMd" color="inkMuted" tabular>
              de {total}
            </Text>
          </View>
          <ProgressBar value={done / total} />
          <Text variant="caption" color="inkMuted">
            {done === 1 ? 'chamada feita' : 'chamadas feitas'}
          </Text>
        </>
      )}
    </SummaryCard>
  );
}

export function MissingCountCard({ count }: { count: number | null }) {
  return (
    <SummaryCard
      title="Sumidos dos treinos"
      testID="card-missing-count"
      accessibilityLabel={
        count === null ? undefined : `Sumidos dos treinos: ${count === 0 ? 'ninguém' : count}`
      }
    >
      <Text variant="displayXl" tabular>
        {count === null ? '–' : count}
      </Text>
      <Text variant="caption" color="inkMuted">
        {`Faltaram a ${MISSING_THRESHOLD} ou mais treinos seguidos`}
      </Text>
    </SummaryCard>
  );
}

export function ReceivedCard({ finance }: { finance: FinanceSummary }) {
  const theme = useTheme();
  const wide = useLayoutMode() === 'wide';
  const paid = finance.paidCount === 1 ? '1 pago' : `${finance.paidCount} pagos`;
  const pending = finance.pendingCount === 1 ? '1 pendente' : `${finance.pendingCount} pendentes`;
  return (
    <SummaryCard
      title={`Recebido em ${monthName(finance.month)}`}
      demo={finance.demo}
      testID="card-received"
    >
      <Money cents={finance.receivedCents} variant={wide ? 'displayXl' : 'displayLg'} singleLine />
      <ProgressBar
        tone="success"
        value={finance.expectedCents > 0 ? finance.receivedCents / finance.expectedCents : 0}
      />
      <Text variant="caption" color="inkMuted">
        de {formatBRL(finance.expectedCents)} esperados
      </Text>
      <View style={[styles.wrap, { gap: theme.space[2] }]}>
        <Tag label={paid} tone="success" Icon={Check} />
        <Tag label={pending} tone="warning" Icon={Clock} />
      </View>
    </SummaryCard>
  );
}

export function OverdueCard({
  finance,
  schoolName,
  loadContacts,
  linkFor = guardianLinkApi.issueGuardianLink,
}: {
  finance: FinanceSummary;
  schoolName: string;
  loadContacts?: WhatsAppPanelProps['loadContacts'];
  linkFor?: WhatsAppPanelProps['linkFor'];
}) {
  const [open, setOpen] = useState(false);
  const count = finance.overdue.length;
  return (
    <SummaryCard title="Mensalidades atrasadas" demo={finance.demo} testID="card-overdue">
      <Text variant="displayXl" color={count > 0 ? 'danger' : 'ink'} tabular>
        {count}
      </Text>
      {count > 0 ? (
        <TextLink
          label="Cobrar pelo WhatsApp"
          color="danger"
          chevron
          onPress={() => setOpen(true)}
        />
      ) : (
        <Text variant="caption" color="inkMuted">
          Nenhuma mensalidade atrasada.
        </Text>
      )}
      <WhatsAppPanel
        visible={open}
        onClose={() => setOpen(false)}
        title="Mensalidades atrasadas"
        action="Cobrar"
        loadContacts={loadContacts}
        items={finance.overdue.map((item) => ({
          id: item.studentId,
          name: item.studentName,
          detail: `Venceu em ${formatDayMonth(item.dueDate)} · ${formatBRL(item.amountCents)}`,
          message: (guardianName, link) =>
            overdueMessage(
              {
                guardianName,
                schoolName,
                studentName: item.studentName,
                dueDate: item.dueDate,
                amountCents: item.amountCents,
              },
              link,
            ),
        }))}
        // Tarefa 17: a cobrança vai com o link da página do responsável, onde está o Pix.
        linkFor={linkFor}
      />
    </SummaryCard>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'center' },
  titleWrap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  title: { flexShrink: 1 },
  baseline: { flexDirection: 'row', alignItems: 'baseline' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap' },
  bars: { flexDirection: 'row', alignItems: 'flex-end' },
  bar: { alignItems: 'center' },
});
