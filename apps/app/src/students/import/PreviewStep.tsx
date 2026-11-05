import {
  formatDateInput,
  formatPhoneInput,
  formatStudentCount,
  importRowErrorMessage,
  importRowWarningMessage,
  sortPreview,
  summarizePreview,
  toDateInput,
  type ImportSource,
  type PreviewRow,
  type RawStudentRow,
} from '@futfuture/shared';
import { ChevronDown, ChevronUp } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { Button, Card, ListRow, Text, TextField } from '../../components';
import { FormMessage } from '../../auth/FormMessage';
import { useTheme } from '../../theme';
import { RowStatusIcon, rowStatusKind, rowStatusLook, StatusCount } from './rowStatus';

/** Frase de cada linha: o primeiro problema, o aviso ou o motivo de ficar de fora. */
function rowReason(row: PreviewRow): string | null {
  if (row.status === 'error') return row.errors.map(importRowErrorMessage).join(' ');
  if (row.status === 'duplicate_in_file') return `Igual à linha ${row.duplicateOfLine}.`;
  if (row.status === 'already_registered') return 'Mesmo nome e telefone de um aluno da escola.';
  if (row.warnings.length > 0) return row.warnings.map(importRowWarningMessage).join(' ');
  return null;
}

function rowTitle(row: PreviewRow): string {
  return row.value.name || 'Sem nome do aluno';
}

interface RowEditorProps {
  row: PreviewRow;
  onSave: (raw: RawStudentRow) => void;
  onCancel: () => void;
}

/** Corrige a linha na própria prévia. A validação roda de novo ao salvar. */
function RowEditor({ row, onSave, onCancel }: RowEditorProps) {
  const theme = useTheme();
  const { raw, value } = row;
  const initialDate = value.birthDate
    ? toDateInput(value.birthDate)
    : typeof raw.birthDate === 'string'
      ? raw.birthDate
      : '';
  const [name, setName] = useState(raw.name);
  const [guardianName, setGuardianName] = useState(raw.guardianName);
  const [guardianPhone, setGuardianPhone] = useState(raw.guardianPhone);
  const [birthDate, setBirthDate] = useState(initialDate);
  const errors = new Set(row.errors);
  const errorFor = (...codes: string[]) => {
    const code = codes.find((c) => errors.has(c as PreviewRow['errors'][number]));
    return code ? importRowErrorMessage(code) : undefined;
  };

  return (
    <View style={{ gap: theme.space[3], paddingVertical: theme.space[3] }}>
      <Text variant="label">Corrigir a linha {row.line}</Text>
      <TextField
        label="Nome do aluno"
        value={name}
        onChangeText={setName}
        error={errorFor('name_missing', 'name_invalid', 'name_too_long')}
      />
      <TextField
        label="Nome do responsável"
        value={guardianName}
        onChangeText={setGuardianName}
        error={errorFor('guardian_name_missing', 'guardian_name_invalid', 'guardian_name_too_long')}
      />
      <TextField
        label="Telefone do responsável (WhatsApp)"
        value={guardianPhone}
        onChangeText={(next) => setGuardianPhone(formatPhoneInput(next, guardianPhone))}
        keyboardType="phone-pad"
        error={errorFor('phone_missing', 'phone_invalid')}
      />
      <TextField
        label="Data de nascimento (opcional)"
        value={birthDate}
        onChangeText={(next) => setBirthDate(formatDateInput(next))}
        keyboardType="number-pad"
        error={errorFor('birth_date_invalid', 'birth_date_future')}
      />
      <Button
        label="Salvar a linha"
        onPress={() => onSave({ ...raw, name, guardianName, guardianPhone, birthDate })}
      />
      <Button label="Cancelar" variant="secondary" onPress={onCancel} />
    </View>
  );
}

function PreviewRows({
  rows,
  editingLine,
  onEdit,
  onSave,
}: {
  rows: readonly PreviewRow[];
  editingLine: number | null;
  onEdit: (line: number | null) => void;
  onSave: (raw: RawStudentRow) => void;
}) {
  return rows.map((row, index) => {
    const kind = rowStatusKind(row);
    const { label } = rowStatusLook(kind);
    const reason = rowReason(row);
    const detail = [`Linha ${row.line}`, label, reason].filter(Boolean).join(' · ');
    const editable = row.status === 'error' || kind === 'warning';
    if (editingLine === row.line) {
      return <RowEditor key={row.line} row={row} onSave={onSave} onCancel={() => onEdit(null)} />;
    }
    return (
      <ListRow
        key={row.line}
        title={rowTitle(row)}
        detail={detail}
        divider={index < rows.length - 1}
        onPress={editable ? () => onEdit(row.line) : undefined}
        accessibilityLabel={`${rowTitle(row)}, ${detail}${editable ? ', toque para corrigir' : ''}`}
        right={<RowStatusIcon kind={kind} />}
      />
    );
  });
}

interface PreviewStepProps {
  preview: readonly PreviewRow[];
  notices: readonly string[];
  sending: boolean;
  message: string | null;
  onSaveRow: (raw: RawStudentRow) => void;
  /** De onde vieram as linhas: muda o texto do botão de recomeçar. */
  source: ImportSource;
  onConfirm: () => void;
  onRestart: () => void;
  /** Sem nada novo para importar, o botão principal leva para a lista de alunos. */
  onSeeStudents: () => void;
}

export function PreviewStep({
  preview,
  notices,
  sending,
  message,
  onSaveRow,
  source,
  onConfirm,
  onRestart,
  onSeeStudents,
}: PreviewStepProps) {
  const theme = useTheme();
  const [editingLine, setEditingLine] = useState<number | null>(null);
  const [readyOpen, setReadyOpen] = useState(false);
  const summary = summarizePreview(preview);
  const sorted = sortPreview(preview);
  // Com problema e com aviso ficam sempre à vista; as prontas sem aviso e as puladas, numa
  // seção que abre com um toque (centenas de linhas).
  const attention = sorted.filter(
    (row) => row.status === 'error' || (row.status === 'ok' && row.warnings.length > 0),
  );
  const rest = sorted.filter((row) => !attention.includes(row));
  const Chevron = readyOpen ? ChevronUp : ChevronDown;
  const skipped = summary.alreadyRegistered + summary.duplicates;

  return (
    <>
      <View style={{ gap: theme.space[2] }}>
        <Text variant="heading" accessibilityRole="header">
          Confira antes de importar
        </Text>
        {/* As com aviso já estão entre as que entram: aparecem entre parênteses, sem somar de novo. */}
        <StatusCount
          kind="ok"
          text={`${formatStudentCount(summary.ready)} para entrar${
            summary.warnings > 0 ? ` (${summary.warnings} com aviso)` : ''
          }`}
        />
        {summary.errors > 0 ? (
          <StatusCount
            kind="error"
            text={`${summary.errors} ${summary.errors === 1 ? 'linha' : 'linhas'} com problema`}
          />
        ) : null}
        {summary.alreadyRegistered > 0 ? (
          <StatusCount
            kind="already_registered"
            text={`${formatStudentCount(summary.alreadyRegistered)} já ${summary.alreadyRegistered === 1 ? 'cadastrado' : 'cadastrados'}`}
          />
        ) : null}
        {summary.duplicates > 0 ? (
          <StatusCount
            kind="duplicate_in_file"
            text={`${summary.duplicates} ${summary.duplicates === 1 ? 'linha repetida' : 'linhas repetidas'} na planilha`}
          />
        ) : null}
      </View>

      {notices.map((notice) => (
        <Text key={notice} color="inkMuted">
          {notice}
        </Text>
      ))}

      {attention.length > 0 ? (
        <View style={{ gap: theme.space[2] }}>
          <Text variant="label">Toque numa linha para corrigir</Text>
          <Card>
            <PreviewRows
              rows={attention}
              editingLine={editingLine}
              onEdit={setEditingLine}
              onSave={(raw) => {
                setEditingLine(null);
                onSaveRow(raw);
              }}
            />
          </Card>
        </View>
      ) : null}

      {rest.length > 0 ? (
        <Card>
          <ListRow
            title={`Ver as outras linhas (${rest.length})`}
            divider={readyOpen}
            onPress={() => setReadyOpen((open) => !open)}
            accessibilityState={{ expanded: readyOpen }}
            right={
              <Chevron
                color={theme.colors.inkMuted}
                size={theme.size.icon}
                strokeWidth={theme.line.icon}
              />
            }
          />
          {readyOpen ? (
            <PreviewRows rows={rest} editingLine={null} onEdit={() => {}} onSave={() => {}} />
          ) : null}
        </Card>
      ) : null}

      {summary.errors > 0 && summary.ready > 0 ? (
        <Text color="inkMuted">
          As linhas com problema ficam de fora. Corrija acima ou importe sem elas.
        </Text>
      ) : null}
      {summary.ready === 0 ? (
        <Text color="inkMuted">
          {skipped > 0 && summary.errors === 0
            ? 'Não há nada novo para importar: todos os alunos desta lista já estão cadastrados.'
            : 'Não há nada novo para importar: nenhuma linha está pronta para entrar. Corrija as linhas acima ou escolha outro arquivo.'}
        </Text>
      ) : null}
      <FormMessage message={message} tone="error" />
      {summary.ready === 0 ? (
        <Button label="Ver os alunos" onPress={onSeeStudents} />
      ) : (
        <Button
          label={`Importar ${formatStudentCount(summary.ready)}`}
          disabled={editingLine !== null}
          loading={sending}
          onPress={onConfirm}
        />
      )}
      <Button
        label={source === 'paste' ? 'Colar outra lista' : 'Escolher outra planilha'}
        variant="secondary"
        onPress={onRestart}
      />
    </>
  );
}
