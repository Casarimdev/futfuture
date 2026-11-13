import {
  cellToText,
  importFieldsFor,
  requiredImportFields,
  type ColumnMapping,
  type ImportField,
  type ImportMode,
  type PreparedTable,
} from '@futfuture/shared';
import { useState } from 'react';
import { Button, ChoiceList, Text, type ChoiceOption } from '../../components';

const FIELD_LABELS: Record<ImportField, string> = {
  name: 'Nome do aluno',
  lastName: 'Sobrenome do aluno (se estiver numa coluna separada)',
  guardianName: 'Nome do responsável',
  guardianPhone: 'Telefone do responsável (WhatsApp)',
  classGroup: 'Turma',
  birthDate: 'Data de nascimento',
  tuition: 'Valor da mensalidade',
};

const NONE = 'none';

/** "A", "B", ... "AA", para coluna sem cabeçalho. */
function columnLetter(index: number): string {
  let letter = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    letter = String.fromCharCode(65 + ((n - 1) % 26)) + letter;
  }
  return letter;
}

interface MappingStepProps {
  table: PreparedTable;
  onConfirm: (mapping: ColumnMapping) => void;
  /** Alunos (padrão) ou só os valores de mensalidade: muda as colunas pedidas. */
  mode?: ImportMode;
}

/**
 * Só aparece quando falta coluna obrigatória ou há dúvida (ex.: "Mãe" e "Pai"). Começa com a
 * sugestão pelos sinônimos; o dono confirma ou troca.
 */
export function MappingStep({ table, onConfirm, mode = 'students' }: MappingStepProps) {
  const fields = importFieldsFor(mode);
  const required = requiredImportFields(mode);
  const [mapping, setMapping] = useState<ColumnMapping>(table.suggestion.mapping);
  const firstRow = table.dataRows[0];

  const columnOptions: ChoiceOption[] = table.headers.map((header, index) => {
    const sample = firstRow ? cellToText(firstRow.cells[index]) : '';
    return {
      value: String(index),
      title: header.trim() || `Coluna ${columnLetter(index)}`,
      detail: sample ? `ex.: ${sample}` : undefined,
    };
  });

  const missing = required.filter((field) => mapping[field] === null);
  const { suggestion } = table;
  const intro =
    suggestion.missing.length > 0
      ? 'Não achamos todas as colunas obrigatórias. Diga onde está cada informação.'
      : 'Algumas colunas podem ser mais de uma coisa. Confira onde está cada informação.';

  return (
    <>
      <Text>{intro}</Text>
      {fields.map((field) => {
        const isRequired = required.includes(field);
        const value = mapping[field];
        return (
          <ChoiceList
            key={field}
            label={`${FIELD_LABELS[field]}${isRequired ? ' (obrigatória)' : ''}`}
            options={
              isRequired
                ? columnOptions
                : [...columnOptions, { value: NONE, title: 'A planilha não tem' }]
            }
            value={value === null ? (isRequired ? null : NONE) : String(value)}
            onChange={(next) =>
              setMapping((current) => ({
                ...current,
                [field]: next === NONE ? null : Number(next),
              }))
            }
          />
        );
      })}
      {missing.length > 0 ? (
        <Text color="inkMuted">
          Falta escolher: {missing.map((field) => FIELD_LABELS[field]).join(', ')}.
        </Text>
      ) : null}
      <Button label="Continuar" disabled={missing.length > 0} onPress={() => onConfirm(mapping)} />
    </>
  );
}
