import {
  addMonths,
  buildSchoolExport,
  exportFileName,
  filterInvoices,
  FINANCE_CLASS_ALL,
  FINANCE_CLASS_NONE,
  FINANCE_STATUS_FILTER_LABELS,
  FINANCE_STATUS_FILTERS,
  monthName,
  monthStart,
  schoolToday,
  sortByName,
  summarizeMonth,
  type FinanceInvoice,
  type FinanceStatusFilter,
  type SchoolExportData,
} from '@futfuture/shared';
import { useFocusEffect, useRouter } from 'expo-router';
import { ChevronLeft, ChevronRight, Download, Wallet } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { SchoolSummary } from '../auth/AuthProvider';
import { FormMessage } from '../auth/FormMessage';
import type { ClassGroup, Result } from '../classGroups/api';
import { listClassGroups } from '../classGroups/api';
import {
  Button,
  Card,
  EmptyState,
  FilterChips,
  FrameHeader,
  Screen,
  Skeleton,
  Text,
  type FilterChipOption,
} from '../components';
import { useLayoutMode } from '../frame/useLayoutMode';
import { useTheme } from '../theme';
import {
  getFinanceInvoices,
  getNotificationFailures,
  getSchoolExport,
  type FinanceMonth,
  type NotificationFailure,
} from './api';
import { downloadExport } from './downloadExport';
import { FinanceSummaryCard } from './FinanceSummaryCard';
import { InvoiceRows } from './InvoiceRows';
import { NotificationFailuresCard } from './NotificationFailures';

export interface FinanceViewApi {
  getFinanceInvoices: (schoolId: string, month: string) => Promise<Result<FinanceMonth>>;
  listClassGroups: (schoolId: string) => Promise<Result<ClassGroup[]>>;
  getSchoolExport: (schoolId: string) => Promise<Result<SchoolExportData>>;
  /** Entrega o arquivo (baixa na web, compartilhar no celular); devolve a frase de erro ou null. */
  downloadExport: (bytes: Uint8Array, fileName: string) => Promise<string | null>;
  /** Painel "quem não recebeu" (tarefa 14). Sem ela, ou com erro, o cartão não aparece. */
  getNotificationFailures?: (schoolId: string) => Promise<Result<NotificationFailure[]>>;
}

const DEFAULT_API: FinanceViewApi = {
  getFinanceInvoices,
  listClassGroups,
  getSchoolExport,
  downloadExport,
  getNotificationFailures,
};

type ExportState =
  | { status: 'idle' }
  | { status: 'busy' }
  | { status: 'done'; message: string }
  | { status: 'error'; message: string };

/** "Novembro de 2026". */
export function monthTitle(month: string): string {
  const name = monthName(month);
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} de ${month.slice(0, 4)}`;
}

type Load =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: FinanceMonth; groups: ClassGroup[] };

/** Frase da lista vazia para o filtro escolhido. */
function emptyMessage(
  status: FinanceStatusFilter,
  month: string,
  filteredByClass: boolean,
): string {
  const where = filteredByClass ? ' nesta turma' : '';
  const inMonth = ` em ${monthName(month)}`;
  switch (status) {
    case 'pending':
      return `Nenhuma cobrança pendente${where}${inMonth}.`;
    case 'overdue':
      return `Nenhuma cobrança atrasada${where}.`;
    case 'paid':
      return `Nenhuma cobrança paga${where}${inMonth}.`;
    case 'cancelled':
      return `Nenhuma cobrança cancelada${where}${inMonth}.`;
    default:
      return filteredByClass
        ? `Nenhuma cobrança nesta turma${inMonth}.`
        : `Nenhuma cobrança${inMonth}. As cobranças nascem no começo do mês para os alunos com mensalidade.`;
  }
}

interface FinanceViewProps {
  school: SchoolSummary;
  api?: FinanceViewApi;
  /** Só /dev/telas: o "hoje" das telas de exemplo. */
  now?: Date;
}

/**
 * Financeiro (tarefa 10, só dono e admin): os números do mês, os filtros de situação e de turma
 * e a lista de cobranças. Tocar numa cobrança abre o detalhe (baixa, desfazer, cancelar).
 */
export function FinanceView({ school, api = DEFAULT_API, now }: FinanceViewProps) {
  const theme = useTheme();
  const router = useRouter();
  const wide = useLayoutMode() === 'wide';
  const today = schoolToday(school.timezone, now);
  const currentMonth = monthStart(today);
  const [month, setMonth] = useState(currentMonth);
  const [status, setStatus] = useState<FinanceStatusFilter>('all');
  const [classGroupId, setClassGroupId] = useState(FINANCE_CLASS_ALL);
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [exportState, setExportState] = useState<ExportState>({ status: 'idle' });
  const [failuresCount, setFailuresCount] = useState({ failed: 0, withoutConsent: 0 });

  const fetchAll = useCallback(async () => {
    // Quem não recebeu não segura o resto da tela: erro só esconde o cartão.
    void api.getNotificationFailures?.(school.id).then((result) => {
      const items = result.error === null ? result.data : [];
      setFailuresCount({
        failed: items.filter((item) => item.reason === 'failed').length,
        withoutConsent: items.filter((item) => item.reason === 'without_consent').length,
      });
    });
    const [finance, groups] = await Promise.all([
      api.getFinanceInvoices(school.id, month),
      api.listClassGroups(school.id),
    ]);
    if (finance.error !== null) setLoad({ status: 'error', message: finance.error });
    else if (groups.error !== null) setLoad({ status: 'error', message: groups.error });
    else setLoad({ status: 'ready', data: finance.data, groups: groups.data });
  }, [api, school.id, month]);

  // Recarrega quando a tela volta a aparecer (depois de dar baixa, desfazer ou cancelar).
  useFocusEffect(
    useCallback(() => {
      void fetchAll();
    }, [fetchAll]),
  );

  /**
   * "Exportar dados": a planilha com alunos, responsáveis, turmas e cobranças (todas, não só o
   * mês da tela). Os valores saem dos centavos, sem conta com float (packages/shared/src/export).
   */
  async function exportData() {
    if (exportState.status === 'busy') return;
    setExportState({ status: 'busy' });
    const result = await api.getSchoolExport(school.id);
    if (result.error !== null) {
      setExportState({ status: 'error', message: result.error });
      return;
    }
    let bytes: Uint8Array;
    try {
      bytes = buildSchoolExport(result.data, school.timezone);
    } catch {
      setExportState({ status: 'error', message: 'Não deu para gerar o arquivo. Tente de novo.' });
      return;
    }
    const fileName = exportFileName(school.name, result.data.today);
    const error = await api.downloadExport(bytes, fileName);
    setExportState(
      error
        ? { status: 'error', message: error }
        : { status: 'done', message: `Planilha pronta: ${fileName}.` },
    );
  }

  function changeMonth(next: string) {
    setMonth(next);
    setLoad({ status: 'loading' });
  }

  const open = (invoice: FinanceInvoice) =>
    router.push({ pathname: '/financeiro/[id]', params: { id: invoice.id } });

  const previousMonth = addMonths(month, -1);
  const nextMonth = addMonths(month, 1);
  const monthBar = (
    <View style={[styles.monthBar, { gap: theme.space[2] }]} testID="month-bar">
      <Text
        variant="title"
        accessibilityRole="header"
        accessibilityLiveRegion="polite"
        style={styles.monthTitle}
        testID="month-title"
      >
        {monthTitle(month)}
      </Text>
      <View style={[styles.monthButtons, { gap: theme.space[2] }]}>
        <Button
          label="Anterior"
          accessibilityLabel={`Mês anterior: ${monthTitle(previousMonth)}`}
          Icon={ChevronLeft}
          variant="secondary"
          onPress={() => changeMonth(previousMonth)}
        />
        <Button
          label="Próximo"
          accessibilityLabel={`Próximo mês: ${monthTitle(nextMonth)}`}
          Icon={ChevronRight}
          variant="secondary"
          // Cobrança de mês futuro ainda não existe.
          disabled={month >= currentMonth}
          onPress={() => changeMonth(nextMonth)}
        />
      </View>
    </View>
  );

  let content;
  if (load.status === 'loading') {
    content = (
      <Card>
        <Skeleton accessibilityLabel="Carregando o financeiro" />
      </Card>
    );
  } else if (load.status === 'error') {
    content = (
      <>
        <FormMessage message={load.message} tone="error" />
        <Button
          label="Tentar de novo"
          variant="secondary"
          onPress={() => {
            setLoad({ status: 'loading' });
            void fetchAll();
          }}
        />
      </>
    );
  } else {
    const { invoices } = load.data;
    const dataToday = load.data.today;
    const summary = summarizeMonth(invoices, month, dataToday);
    const names = new Map(load.groups.map((group) => [group.id, group.name]));
    const hasNoClass = invoices.some((invoice) => invoice.classGroupIds.length === 0);
    const classOptions: FilterChipOption[] = [
      { value: FINANCE_CLASS_ALL, label: 'Todas as turmas' },
      ...sortByName(load.groups.filter((group) => group.active)).map((group) => ({
        value: group.id,
        label: group.name,
      })),
      ...(hasNoClass ? [{ value: FINANCE_CLASS_NONE, label: 'Sem turma' }] : []),
    ];
    const currentClass = classOptions.some((option) => option.value === classGroupId)
      ? classGroupId
      : FINANCE_CLASS_ALL;
    const rows = filterInvoices(invoices, { month, status, classGroupId: currentClass }, dataToday);
    const statusChips = (
      <FilterChips
        label="Filtrar por situação"
        options={FINANCE_STATUS_FILTERS.map((value) => ({
          value,
          label: FINANCE_STATUS_FILTER_LABELS[value],
        }))}
        value={status}
        onChange={(value) => setStatus(value as FinanceStatusFilter)}
      />
    );
    const classChips =
      classOptions.length > 1 ? (
        <FilterChips
          label="Filtrar por turma"
          options={classOptions}
          value={currentClass}
          onChange={setClassGroupId}
        />
      ) : null;
    const list =
      rows.length > 0 ? (
        <InvoiceRows
          invoices={rows}
          classGroupNames={names}
          today={dataToday}
          month={month}
          onOpen={open}
        />
      ) : (
        <EmptyState
          Icon={Wallet}
          message={emptyMessage(status, month, currentClass !== FINANCE_CLASS_ALL)}
        />
      );

    content = (
      <>
        <FinanceSummaryCard
          title="Resumo do mês"
          summary={summary}
          onShowOverdue={() => setStatus('overdue')}
        />
        {wide ? (
          <Card testID="invoice-list">
            <View style={{ gap: theme.space[3] }}>
              {statusChips}
              {classChips}
            </View>
            {list}
          </Card>
        ) : (
          <>
            {statusChips}
            {classChips}
            {rows.length > 0 ? <Card testID="invoice-list">{list}</Card> : list}
          </>
        )}
      </>
    );
  }

  return (
    <Screen
      width="page"
      top={
        <FrameHeader
          back={false}
          title="Financeiro"
          actions={
            <Button
              label="Exportar dados"
              accessibilityLabel="Exportar dados da escola em planilha"
              Icon={Download}
              variant="ghostOnFrame"
              loading={exportState.status === 'busy'}
              onPress={() => void exportData()}
              testID="export-data"
            />
          }
        />
      }
    >
      {exportState.status === 'done' || exportState.status === 'error' ? (
        <FormMessage
          message={exportState.message}
          tone={exportState.status === 'error' ? 'error' : 'info'}
        />
      ) : null}
      {failuresCount.failed > 0 || failuresCount.withoutConsent > 0 ? (
        <NotificationFailuresCard
          count={failuresCount.failed}
          withoutConsent={failuresCount.withoutConsent}
          onOpen={() => router.push('/financeiro/nao-receberam')}
        />
      ) : null}
      {monthBar}
      {content}
    </Screen>
  );
}

const styles = StyleSheet.create({
  monthBar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  monthTitle: { flexGrow: 1 },
  monthButtons: { flexDirection: 'row' },
});
