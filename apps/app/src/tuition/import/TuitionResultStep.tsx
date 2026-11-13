import { tuitionRowErrorMessage, type ImportTuitionResponse } from '@futfuture/shared';
import { View } from 'react-native';
import { Button, Card, ListRow, Text } from '../../components';
import { useTheme } from '../../theme';
import { TuitionStatusCount, TuitionStatusIcon } from './tuitionStatus';

export interface TuitionImportOutcome {
  response: ImportTuitionResponse;
  /** Linhas que ficaram de fora na prévia, com o código. */
  rejected: { line: number; code: string }[];
}

interface TuitionResultStepProps {
  outcome: TuitionImportOutcome;
  onSeeStudents: () => void;
  onImportAnother: () => void;
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** Resultado por linha, como o banco devolveu. */
export function TuitionResultStep({
  outcome,
  onSeeStudents,
  onImportAnother,
}: TuitionResultStepProps) {
  const theme = useTheme();
  const { results } = outcome.response;
  const updated = results.filter((row) => row.status === 'updated').length;
  const unchanged = results.filter((row) => row.status === 'unchanged').length;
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
          Mensalidades salvas
        </Text>
        <TuitionStatusCount
          status="ok"
          text={plural(updated, 'mensalidade salva', 'mensalidades salvas')}
        />
        {unchanged > 0 ? (
          <TuitionStatusCount
            status="unchanged"
            text={plural(unchanged, 'já estava com este valor', 'já estavam com estes valores')}
          />
        ) : null}
        {failed.length > 0 ? (
          <TuitionStatusCount
            status="error"
            text={plural(failed.length, 'linha não entrou', 'linhas não entraram')}
          />
        ) : null}
      </View>
      {failed.length > 0 ? (
        <Card>
          {failed.map((row, index) => (
            <ListRow
              key={row.line}
              title={`Linha ${row.line}`}
              detail={tuitionRowErrorMessage(row.code)}
              divider={index < failed.length - 1}
              right={<TuitionStatusIcon status="error" />}
            />
          ))}
        </Card>
      ) : null}
      <Text color="inkMuted">
        As cobranças do mês nascem na próxima geração das cobranças, com estes valores.
      </Text>
      <Button label="Ver os alunos" onPress={onSeeStudents} />
      <Button label="Importar outra planilha" variant="secondary" onPress={onImportAnother} />
    </>
  );
}
