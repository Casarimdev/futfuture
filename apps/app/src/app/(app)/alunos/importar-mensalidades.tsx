import {
  buildTuitionImportRequest,
  importFileErrorMessage,
  readImportFile,
  schoolToday,
  tuitionRowsFromTable,
  validateTuitionRows,
  type ColumnMapping,
  type PreparedTable,
  type RawTuitionRow,
  type TuitionImportStudent,
} from '@futfuture/shared';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Button, FrameHeader, Screen, Text } from '../../../components';
import { useAuth } from '../../../auth/AuthProvider';
import { FormMessage } from '../../../auth/FormMessage';
import { RequirePermission } from '../../../auth/RequirePermission';
import { now } from '../../../lib/clock';
import { downloadTemplate } from '../../../students/import/downloadTemplate';
import { MappingStep } from '../../../students/import/MappingStep';
import { pickImportFile } from '../../../students/import/pickFile';
import { importTuition, listTuitionImportStudents } from '../../../tuition/api';
import { TuitionPreviewStep, type NewPlanChoice } from '../../../tuition/import/TuitionPreviewStep';
import {
  TuitionResultStep,
  type TuitionImportOutcome,
} from '../../../tuition/import/TuitionResultStep';
import { useTheme } from '../../../theme';

type Load =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; students: TuitionImportStudent[] };

/** Onde o dono está no fluxo. O arquivo nunca vai para a rota: fica só nesta tela. */
type Step =
  | { name: 'source'; reading: boolean; message: string | null }
  | { name: 'mapping'; table: PreparedTable }
  | { name: 'preview'; sending: boolean; message: string | null }
  | { name: 'result'; outcome: TuitionImportOutcome };

const START: Step = { name: 'source', reading: false, message: null };
const NO_STUDENTS: TuitionImportStudent[] = [];

function nextFrame(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/**
 * Valores de mensalidade de alunos que já existem, pela mesma planilha da importação de alunos:
 * cada linha é casada pelo nome do aluno e pelo telefone do responsável.
 */
function ImportTuitionScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { school } = useAuth();
  const schoolId = school?.id;
  const today = school ? schoolToday(school.timezone, now()) : null;
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [step, setStep] = useState<Step>(START);
  const [source, setSource] = useState<'csv' | 'xlsx'>('xlsx');
  const [rows, setRows] = useState<RawTuitionRow[]>([]);
  const [templateMessage, setTemplateMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!schoolId) return;
    let active = true;
    void listTuitionImportStudents(schoolId).then((result) => {
      if (!active) return;
      setLoad(
        result.error !== null
          ? { status: 'error', message: result.error }
          : { status: 'ready', students: result.data },
      );
    });
    return () => {
      active = false;
    };
  }, [schoolId, attempt]);

  const students = load.status === 'ready' ? load.students : NO_STUDENTS;
  const preview = useMemo(() => validateTuitionRows(rows, { students }), [rows, students]);
  const newPlans = useMemo(() => {
    const withoutPlan = new Set(
      students.filter((s) => s.latestAmountCents === null).map((s) => s.id),
    );
    return preview.filter(
      (row) => row.status === 'ok' && row.studentId !== null && withoutPlan.has(row.studentId),
    ).length;
  }, [preview, students]);

  function restart() {
    setRows([]);
    setStep(START);
  }

  function acceptTable(table: PreparedTable, mapping: ColumnMapping) {
    setRows(tuitionRowsFromTable(table.dataRows, mapping));
    setStep({ name: 'preview', sending: false, message: null });
  }

  async function handlePickFile() {
    const picked = await pickImportFile();
    if (picked.status === 'canceled') return;
    if (picked.status === 'error') {
      setStep({ name: 'source', reading: false, message: picked.message });
      return;
    }
    setStep({ name: 'source', reading: true, message: null });
    await nextFrame();
    try {
      const read = readImportFile(picked.bytes, picked.name, 'tuition');
      // No modo de mensalidade a leitura é sempre tabela (nunca lista colada).
      if (read.kind !== 'table') throw new Error('not_a_table');
      setSource(read.source);
      if (read.table.suggestion.needsMapping) setStep({ name: 'mapping', table: read.table });
      else acceptTable(read.table, read.table.suggestion.mapping);
    } catch (error) {
      setStep({ name: 'source', reading: false, message: importFileErrorMessage(error) });
    }
  }

  async function confirm(choice: NewPlanChoice) {
    if (!schoolId) return;
    setStep({ name: 'preview', sending: true, message: null });
    const request = buildTuitionImportRequest(preview, {
      schoolId,
      source,
      dueDay: choice.dueDay,
      startMonth: choice.startMonth,
    });
    const { data, error } = await importTuition(request);
    if (error !== null) {
      setStep({ name: 'preview', sending: false, message: error });
      return;
    }
    setStep({ name: 'result', outcome: { response: data, rejected: request.rejected } });
  }

  let content;
  if (load.status === 'loading' || !schoolId || !today) {
    content = (
      <ActivityIndicator color={theme.colors.brand} accessibilityLabel="Carregando os alunos" />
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
            setAttempt((current) => current + 1);
          }}
        />
      </>
    );
  } else if (step.name === 'source') {
    content = step.reading ? (
      <View style={{ gap: theme.space[3], alignItems: 'center' }}>
        <ActivityIndicator color={theme.colors.brand} accessibilityLabel="Lendo a planilha…" />
        <Text accessibilityLiveRegion="polite">Lendo a planilha…</Text>
      </View>
    ) : (
      <>
        <Text>
          Suba a planilha (.xlsx ou CSV) com o nome do aluno, o telefone do responsável e o valor da
          mensalidade. Serve o mesmo modelo da importação de alunos. O arquivo é lido aqui no
          aparelho e não fica guardado.
        </Text>
        <Text color="inkMuted">
          Só entram alunos que já estão cadastrados. Para cadastrar, use Importar alunos.
        </Text>
        <FormMessage message={step.message} tone="error" />
        <Button label="Escolher a planilha" onPress={() => void handlePickFile()} />
        <FormMessage message={templateMessage} tone="error" />
        <Button
          label="Baixar o modelo"
          variant="secondary"
          onPress={async () => setTemplateMessage(await downloadTemplate())}
        />
      </>
    );
  } else if (step.name === 'mapping') {
    content = (
      <MappingStep
        table={step.table}
        mode="tuition"
        onConfirm={(mapping) => acceptTable(step.table, mapping)}
      />
    );
  } else if (step.name === 'preview') {
    content = (
      <TuitionPreviewStep
        preview={preview}
        newPlans={newPlans}
        today={today}
        sending={step.sending}
        message={step.message}
        onConfirm={(choice) => void confirm(choice)}
        onRestart={restart}
        onSeeStudents={() => router.replace('/alunos')}
      />
    );
  } else {
    content = (
      <TuitionResultStep
        outcome={step.outcome}
        onSeeStudents={() => router.replace('/alunos')}
        onImportAnother={restart}
      />
    );
  }

  return (
    <Screen top={<FrameHeader title="Importar mensalidades" fallbackHref="/alunos" />}>
      {content}
    </Screen>
  );
}

/** O treinador não chega aqui pelo app; por link direto, vê o aviso no lugar do formulário. */
export default function ImportTuitionScreenRoute() {
  return (
    <RequirePermission
      permission="viewFinance"
      title="Importar mensalidades"
      action="importar mensalidades"
      fallbackHref="/alunos"
      fallbackLabel="Alunos"
    >
      <ImportTuitionScreen />
    </RequirePermission>
  );
}
