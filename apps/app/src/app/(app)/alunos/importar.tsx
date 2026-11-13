import {
  assertRowLimit,
  buildImportRequest,
  IMPORT_NOTICES,
  importFileErrorMessage,
  localToday,
  readImportFile,
  readPastedText,
  rowsFromTable,
  unknownClassGroups,
  validateImportRows,
  type ColumnMapping,
  type ExistingStudent,
  type ImportClassGroup,
  type ImportSource,
  type PreparedTable,
  type RawStudentRow,
} from '@futfuture/shared';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator } from 'react-native';
import { Button, FrameHeader, Screen } from '../../../components';
import { useAuth } from '../../../auth/AuthProvider';
import { usePermissions } from '../../../auth/usePermissions';
import { FormMessage } from '../../../auth/FormMessage';
import { useStudentCount } from '../../../frame/StudentCountProvider';
import { listClassGroups } from '../../../classGroups/api';
import { importStudents, listExistingStudents } from '../../../students/import/api';
import { ClassGroupsStep, type ClassGroupChoices } from '../../../students/import/ClassGroupsStep';
import { MappingStep } from '../../../students/import/MappingStep';
import { pickImportFile } from '../../../students/import/pickFile';
import { PreviewStep } from '../../../students/import/PreviewStep';
import { ResultStep, type ImportOutcome } from '../../../students/import/ResultStep';
import { SourceStep } from '../../../students/import/SourceStep';
import { useTheme } from '../../../theme';
import { RequirePermission } from '../../../auth/RequirePermission';

type Load =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; classGroups: ImportClassGroup[]; existing: ExistingStudent[] };

/** Onde o dono está no fluxo. O arquivo nunca vai para a rota: fica só nesta tela. */
type Step =
  | { name: 'source'; reading: boolean; message: string | null }
  | { name: 'mapping'; table: PreparedTable }
  | { name: 'classes' }
  | { name: 'preview'; sending: boolean; message: string | null }
  | { name: 'result'; outcome: ImportOutcome };

const START: Step = { name: 'source', reading: false, message: null };

// Listas vazias fixas enquanto carrega (uma lista nova a cada render refaria a prévia).
const NO_CLASS_GROUPS: ImportClassGroup[] = [];
const NO_STUDENTS: ExistingStudent[] = [];

/** Deixa o "Lendo a planilha…" aparecer antes da leitura, que trava a tela por um instante. */
function nextFrame(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function ImportStudentsScreen() {
  const router = useRouter();
  const { refreshStudentCount } = useStudentCount();
  const theme = useTheme();
  const { school } = useAuth();
  const { viewFinance } = usePermissions();
  const schoolId = school?.id;
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [step, setStep] = useState<Step>(START);

  // O que foi lido: origem, colunas ignoradas (para os avisos) e as linhas (o dono corrige).
  const [source, setSource] = useState<ImportSource>('csv');
  const [table, setTable] = useState<PreparedTable | null>(null);
  const [date1904, setDate1904] = useState(false);
  const [rows, setRows] = useState<RawStudentRow[]>([]);
  const [classChoices, setClassChoices] = useState<ClassGroupChoices>({
    choices: {},
    defaultClassGroupId: null,
  });

  useEffect(() => {
    if (!schoolId) return;
    let active = true;
    void Promise.all([listClassGroups(schoolId), listExistingStudents(schoolId)]).then(
      ([groups, existing]) => {
        if (!active) return;
        if (groups.error !== null) setLoad({ status: 'error', message: groups.error });
        else if (existing.error !== null) setLoad({ status: 'error', message: existing.error });
        else {
          setLoad({
            status: 'ready',
            classGroups: groups.data
              .filter((group) => group.active)
              .map(({ id, name, category }) => ({ id, name, category })),
            existing: existing.data,
          });
        }
      },
    );
    return () => {
      active = false;
    };
  }, [schoolId, attempt]);

  const classGroups = load.status === 'ready' ? load.classGroups : NO_CLASS_GROUPS;
  const existing = load.status === 'ready' ? load.existing : NO_STUDENTS;
  const unknown = useMemo(() => unknownClassGroups(rows, classGroups), [rows, classGroups]);
  const noClassColumn = rows.length > 0 && rows.every((row) => row.classGroupName === null);

  const preview = useMemo(
    () =>
      validateImportRows(rows, {
        classGroups,
        existing,
        today: localToday(),
        date1904,
        classChoices: classChoices.choices,
        defaultClassGroupId: classChoices.defaultClassGroupId,
      }),
    [rows, classGroups, existing, date1904, classChoices],
  );

  const notices = useMemo(() => {
    const list: string[] = [];
    const ignored = table?.suggestion.columns.map((column) => column.ignored) ?? [];
    if (ignored.includes('tuition')) list.push(IMPORT_NOTICES.tuitionIgnored);
    if (ignored.includes('document')) list.push(IMPORT_NOTICES.documentIgnored);
    if (preview.some((row) => row.status === 'template_example')) {
      list.push(IMPORT_NOTICES.templateExamples);
    }
    return list;
  }, [table, preview]);

  function restart() {
    setTable(null);
    setRows([]);
    setClassChoices({ choices: {}, defaultClassGroupId: null });
    setStep(START);
  }

  /** Linhas prontas: confere o limite e vai para as turmas (se precisar) ou para a prévia. */
  function acceptRows(next: RawStudentRow[], nextSource: ImportSource) {
    assertRowLimit(next);
    setRows(next);
    setSource(nextSource);
    setClassChoices({ choices: {}, defaultClassGroupId: null });
    const needsClasses =
      unknownClassGroups(next, classGroups).length > 0 ||
      (next.every((row) => row.classGroupName === null) && classGroups.length > 0);
    setStep(
      needsClasses ? { name: 'classes' } : { name: 'preview', sending: false, message: null },
    );
  }

  function applyMapping(prepared: PreparedTable, mapping: ColumnMapping) {
    try {
      acceptRows(rowsFromTable(prepared.dataRows, mapping), source);
    } catch (error) {
      setStep({ name: 'source', reading: false, message: importFileErrorMessage(error) });
    }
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
      const read = readImportFile(picked.bytes, picked.name);
      if (read.kind === 'list') {
        setTable(null);
        acceptRows(read.rows, read.source);
        return;
      }
      setTable(read.table);
      setDate1904(read.date1904);
      setSource(read.source);
      if (read.table.suggestion.needsMapping) {
        setStep({ name: 'mapping', table: read.table });
      } else {
        acceptRows(rowsFromTable(read.table.dataRows, read.table.suggestion.mapping), read.source);
      }
    } catch (error) {
      setStep({ name: 'source', reading: false, message: importFileErrorMessage(error) });
    }
  }

  function handlePaste(text: string) {
    try {
      setTable(null);
      setDate1904(false);
      acceptRows(readPastedText(text), 'paste');
    } catch (error) {
      setStep({ name: 'source', reading: false, message: importFileErrorMessage(error) });
    }
  }

  function saveRow(edited: RawStudentRow) {
    setRows((current) => current.map((row) => (row.line === edited.line ? edited : row)));
  }

  async function confirm() {
    if (!schoolId) return;
    setStep({ name: 'preview', sending: true, message: null });
    const request = buildImportRequest(preview, { schoolId, source });
    const { data, error } = await importStudents(request);
    if (error !== null) {
      setStep({ name: 'preview', sending: false, message: error });
      return;
    }
    refreshStudentCount();
    setStep({ name: 'result', outcome: { response: data, rejected: request.rejected } });
  }

  let content;
  if (load.status === 'loading' || !schoolId) {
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
    content = (
      <SourceStep
        reading={step.reading}
        message={step.message}
        onPickFile={() => void handlePickFile()}
        onPaste={handlePaste}
        onImportTuition={
          viewFinance ? () => router.push('/alunos/importar-mensalidades') : undefined
        }
      />
    );
  } else if (step.name === 'mapping') {
    content = (
      <MappingStep table={step.table} onConfirm={(mapping) => applyMapping(step.table, mapping)} />
    );
  } else if (step.name === 'classes') {
    content = (
      <ClassGroupsStep
        classGroups={classGroups}
        unknown={unknown}
        noClassColumn={noClassColumn}
        onConfirm={(choices) => {
          setClassChoices(choices);
          setStep({ name: 'preview', sending: false, message: null });
        }}
      />
    );
  } else if (step.name === 'preview') {
    content = (
      <PreviewStep
        preview={preview}
        notices={notices}
        sending={step.sending}
        message={step.message}
        onSaveRow={saveRow}
        source={source}
        onConfirm={() => void confirm()}
        onRestart={restart}
        onSeeStudents={() => router.replace('/alunos')}
      />
    );
  } else {
    content = (
      <ResultStep
        outcome={step.outcome}
        onSeeStudents={() => router.replace('/alunos')}
        onImportAnother={restart}
      />
    );
  }

  return (
    <Screen top={<FrameHeader title="Importar alunos" fallbackHref="/alunos" />}>{content}</Screen>
  );
}

/** O coach não chega aqui pelo app; por link direto, vê o aviso no lugar do formulário. */
export default function ImportStudentsScreenRoute() {
  return (
    <RequirePermission
      permission="manageStudents"
      title="Importar alunos"
      action="importar alunos"
      fallbackHref={'/alunos'}
      fallbackLabel="Alunos"
    >
      <ImportStudentsScreen />
    </RequirePermission>
  );
}
