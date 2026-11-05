import {
  formatStudentCount,
  sortByName,
  type ImportClassGroup,
  type UnknownClassGroup,
} from '@futfuture/shared';
import { useState } from 'react';
import { Button, ChoiceList, Text, type ChoiceOption } from '../../components';

const NO_CLASS = 'none';

export interface ClassGroupChoices {
  /** Turma para cada nome da planilha que não casou (`null` = sem turma). */
  choices: Record<string, string | null>;
  /** Sem coluna de turma: a turma de todos (`null` = sem turma). */
  defaultClassGroupId: string | null;
}

interface ClassGroupsStepProps {
  /** Turmas ativas da escola. */
  classGroups: readonly ImportClassGroup[];
  unknown: readonly UnknownClassGroup[];
  /** A planilha (ou a lista colada) não tem coluna de turma. */
  noClassColumn: boolean;
  onConfirm: (choices: ClassGroupChoices) => void;
}

/**
 * Turmas que a planilha cita e a escola não tem: o dono escolhe uma turma existente ou "Sem
 * turma" (criar turma pede dias e horário, então não se cria pela importação). Sem coluna de
 * turma, uma escolha vale para todos.
 */
export function ClassGroupsStep({
  classGroups,
  unknown,
  noClassColumn,
  onConfirm,
}: ClassGroupsStepProps) {
  const options: ChoiceOption[] = [
    ...sortByName(classGroups).map((group) => ({ value: group.id, title: group.name })),
    { value: NO_CLASS, title: 'Sem turma' },
  ];
  // A sugestão (única turma com a mesma categoria) já vem marcada; o dono confirma.
  const [choices, setChoices] = useState<Record<string, string | null | undefined>>(() =>
    Object.fromEntries(unknown.map((item) => [item.key, item.suggestedId ?? undefined])),
  );
  const [all, setAll] = useState<string | null | undefined>(undefined);

  const pending =
    unknown.some((item) => choices[item.key] === undefined) || (noClassColumn && all === undefined);
  const toValue = (choice: string | null | undefined) =>
    choice === undefined ? null : choice === null ? NO_CLASS : choice;
  const fromValue = (value: string) => (value === NO_CLASS ? null : value);

  return (
    <>
      {noClassColumn ? (
        <ChoiceList
          label="A lista não diz a turma. Em qual turma ficam todos?"
          options={options}
          value={toValue(all)}
          onChange={(value) => setAll(fromValue(value))}
        />
      ) : (
        <Text>
          Estas turmas da planilha não existem na escola. Escolha uma turma para os alunos de cada
          uma ou deixe sem turma.
        </Text>
      )}
      {unknown.map((item) => (
        <ChoiceList
          key={item.key}
          label={`"${item.label}" (${formatStudentCount(item.count)})${
            item.suggestedId ? ' · sugerimos a turma da mesma categoria' : ''
          }`}
          options={options}
          value={toValue(choices[item.key])}
          onChange={(value) =>
            setChoices((current) => ({ ...current, [item.key]: fromValue(value) }))
          }
        />
      ))}
      <Button
        label="Continuar"
        disabled={pending}
        onPress={() =>
          onConfirm({
            choices: Object.fromEntries(
              Object.entries(choices).map(([key, value]) => [key, value ?? null]),
            ),
            defaultClassGroupId: all ?? null,
          })
        }
      />
    </>
  );
}
