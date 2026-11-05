import {
  formatStudentCount,
  importRowErrorMessage,
  type ImportStudentsResponse,
} from '@futfuture/shared';
import { View } from 'react-native';
import { Button, Card, ListRow, Text } from '../../components';
import { useTheme } from '../../theme';
import { RowStatusIcon, StatusCount } from './rowStatus';

export interface ImportOutcome {
  response: ImportStudentsResponse;
  /** Linhas que ficaram de fora na prévia (com problema), com o código. */
  rejected: { line: number; code: string }[];
}

interface ResultStepProps {
  outcome: ImportOutcome;
  onSeeStudents: () => void;
  onImportAnother: () => void;
}

/** Resultado por linha, como o banco devolveu. */
export function ResultStep({ outcome, onSeeStudents, onImportAnother }: ResultStepProps) {
  const theme = useTheme();
  const { results } = outcome.response;
  const created = results.filter((row) => row.status === 'created').length;
  const already = results.filter((row) => row.status === 'already_registered').length;
  const failed = [
    ...results.flatMap((row) =>
      row.status === 'error' ? [{ line: row.line, code: row.code ?? 'unknown' }] : [],
    ),
    ...outcome.rejected,
  ].sort((a, b) => a.line - b.line);

  return (
    <>
      <View style={{ gap: theme.space[2] }}>
        <Text variant="heading" accessibilityRole="header">
          Importação concluída
        </Text>
        <StatusCount
          kind="ok"
          text={`${formatStudentCount(created)} ${created === 1 ? 'importado' : 'importados'}`}
        />
        {already > 0 ? (
          <StatusCount
            kind="already_registered"
            text={`${formatStudentCount(already)} já ${already === 1 ? 'estava cadastrado' : 'estavam cadastrados'}`}
          />
        ) : null}
        {failed.length > 0 ? (
          <StatusCount
            kind="error"
            text={`${failed.length} ${failed.length === 1 ? 'linha não entrou' : 'linhas não entraram'}`}
          />
        ) : null}
      </View>
      {failed.length > 0 ? (
        <Card>
          {failed.map((row, index) => (
            <ListRow
              key={row.line}
              title={`Linha ${row.line}`}
              detail={importRowErrorMessage(row.code)}
              divider={index < failed.length - 1}
              right={<RowStatusIcon kind="error" />}
            />
          ))}
        </Card>
      ) : null}
      <Button label="Ver os alunos" onPress={onSeeStudents} />
      <Button label="Importar outra planilha" variant="secondary" onPress={onImportAnother} />
    </>
  );
}
