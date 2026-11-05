import { sortByName } from '@futfuture/shared';
import { ListRow } from '../components';
import type { StudentListItem } from './api';

/**
 * Detalhe da linha: as turmas (em ordem alfabética) ou "Sem turma", e o responsável quando o
 * usuário pode vê-lo ("Sub-9 manhã, Sub-13 noite · Resp.: Carla Souza"). Aluno inativo não tem
 * turma aberta: mostra só o responsável. Na tela de uma turma (`currentClassGroupId`), ela não
 * se repete: só as outras turmas do aluno, se houver.
 */
export function studentDetail(
  student: StudentListItem,
  classGroupNames: ReadonlyMap<string, string>,
  currentClassGroupId?: string,
): string {
  const names = sortByName(
    student.classGroupIds
      .filter((id) => id !== currentClassGroupId)
      .map((id) => ({ name: classGroupNames.get(id) ?? 'Turma' })),
  ).map((group) => group.name);
  const parts: string[] = [];
  if (names.length > 0) {
    parts.push(names.join(', '));
  } else if (student.active && !currentClassGroupId) {
    parts.push('Sem turma');
  }
  if (student.guardianName) parts.push(`Resp.: ${student.guardianName}`);
  return parts.join(' · ');
}

interface StudentRowsProps {
  /** Já na ordem da tela. */
  students: readonly StudentListItem[];
  /** Nome de cada turma pelo id (inclusive as arquivadas). */
  classGroupNames: ReadonlyMap<string, string>;
  onOpen: (id: string) => void;
  /** Na tela de uma turma: ela não aparece no detalhe de cada aluno. */
  currentClassGroupId?: string;
}

/** Linhas de alunos, usadas na lista de alunos e na tela da turma. */
export function StudentRows({
  students,
  classGroupNames,
  onOpen,
  currentClassGroupId,
}: StudentRowsProps) {
  return students.map((student, index) => {
    const detail = studentDetail(student, classGroupNames, currentClassGroupId);
    return (
      <ListRow
        key={student.id}
        title={student.name}
        detail={detail || undefined}
        divider={index < students.length - 1}
        onPress={() => onOpen(student.id)}
      />
    );
  });
}
