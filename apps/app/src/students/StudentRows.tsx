import { sortByName } from '@futfuture/shared';
import { CircleSlash } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { DataHeader, DataRow, Text, visibleColumns, type DataColumn } from '../components';
import { useTheme } from '../theme';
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

/** Turmas do aluno em ordem alfabética, sem a turma da tela (`currentClassGroupId`). */
function classGroupList(
  student: StudentListItem,
  classGroupNames: ReadonlyMap<string, string>,
  currentClassGroupId?: string,
): string {
  const names = sortByName(
    student.classGroupIds
      .filter((id) => id !== currentClassGroupId)
      .map((id) => ({ name: classGroupNames.get(id) ?? 'Turma' })),
  ).map((group) => group.name);
  if (names.length > 0) return names.join(', ');
  return student.active && !currentClassGroupId ? 'Sem turma' : '';
}

/**
 * Colunas na web larga. "Responsável" só para quem pode ler os responsáveis (owner e admin):
 * para o coach a coluna nem aparece, em vez de ficar em branco.
 */
export function studentColumns(showGuardian: boolean, currentClassGroupId?: string): DataColumn[] {
  return [
    { key: 'name', label: 'Aluno', flex: 3 },
    { key: 'groups', label: currentClassGroupId ? 'Outras turmas' : 'Turmas', flex: 3 },
    ...(showGuardian ? [{ key: 'guardian', label: 'Responsável', flex: 3 }] : []),
    { key: 'status', label: 'Situação', flex: 1 },
  ];
}

interface StudentRowsProps {
  /** Já na ordem da tela. */
  students: readonly StudentListItem[];
  /** Nome de cada turma pelo id (inclusive as arquivadas). */
  classGroupNames: ReadonlyMap<string, string>;
  onOpen: (id: string) => void;
  /** Na tela de uma turma: ela não aparece no detalhe de cada aluno. */
  currentClassGroupId?: string;
  /** Mostra a coluna do responsável (web larga). Falso para o coach. */
  showGuardian: boolean;
  /** Cabeçalho das colunas em cima das linhas (web larga). Padrão: sim. */
  header?: boolean;
}

/**
 * Linhas de alunos, usadas na lista de alunos e na tela da turma. Na web larga, em colunas;
 * no celular, empilhadas.
 */
export function StudentRows({
  students,
  classGroupNames,
  onOpen,
  currentClassGroupId,
  showGuardian,
  header = true,
}: StudentRowsProps) {
  const rows = students.map((student) => ({
    student,
    cells: {
      name: student.name,
      groups: classGroupList(student, classGroupNames, currentClassGroupId),
      guardian: student.guardianName ?? '',
      status: student.active ? '' : <InactiveBadge />,
    },
  }));
  // Coluna que ficaria vazia em todas as linhas ("Situação" sem inativos) nem aparece.
  const columns = visibleColumns(
    studentColumns(showGuardian, currentClassGroupId),
    rows.map((row) => row.cells),
  );
  return (
    <>
      {header ? <DataHeader columns={columns} /> : null}
      {rows.map(({ student, cells }, index) => {
        const detail = studentDetail(student, classGroupNames, currentClassGroupId);
        return (
          <DataRow
            key={student.id}
            columns={columns}
            title={student.name}
            detail={detail || undefined}
            cells={cells}
            divider={index < students.length - 1}
            onPress={() => onOpen(student.id)}
          />
        );
      })}
    </>
  );
}

/** Selo "Inativo": palavra e ícone, neutro (não é status de cobrança). */
function InactiveBadge() {
  const theme = useTheme();
  return (
    <View
      style={[
        styles.badge,
        {
          gap: theme.space[1],
          paddingHorizontal: theme.space[2],
          borderRadius: theme.radius.pill,
          borderWidth: theme.line.border,
          borderColor: theme.colors.borderStrong,
          backgroundColor: theme.colors.surface,
        },
      ]}
    >
      <CircleSlash
        color={theme.colors.inkMuted}
        size={theme.typography.label.style.lineHeight}
        strokeWidth={theme.line.icon}
      />
      <Text variant="label" color="inkMuted">
        Inativo
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start' },
});
