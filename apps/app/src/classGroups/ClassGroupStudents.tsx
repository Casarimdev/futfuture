import { filterStudents, formatStudentCount, STUDENT_FILTER_ALL } from '@futfuture/shared';
import { Users } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Card, EmptyState, FilterField, Text } from '../components';
import { useLayoutMode } from '../frame/useLayoutMode';
import type { StudentListItem } from '../students/api';
import { StudentRows } from '../students/StudentRows';
import { useTheme } from '../theme';

interface ClassGroupStudentsProps {
  classGroupId: string;
  /** Os alunos ativos da turma, já em ordem. */
  students: readonly StudentListItem[];
  /** Nome de cada turma pelo id (para "Outras turmas"). */
  classGroupNames: ReadonlyMap<string, string>;
  showGuardian: boolean;
  onOpen: (id: string) => void;
}

/**
 * Alunos da turma com o "Filtrar por nome" (nome do aluno ou do responsável, pelo começo das
 * palavras). Web larga: o filtro no cabeçalho do cartão, ao lado do número de alunos. Celular:
 * na largura toda, acima do cartão.
 */
export function ClassGroupStudents({
  classGroupId,
  students,
  classGroupNames,
  showGuardian,
  onOpen,
}: ClassGroupStudentsProps) {
  const theme = useTheme();
  const wide = useLayoutMode() === 'wide';
  const [query, setQuery] = useState('');
  const trimmed = query.trim();
  const shown = filterStudents(students, { query: trimmed, filter: STUDENT_FILTER_ALL });

  const heading = (
    <Text variant="heading" accessibilityRole="header" style={wide && styles.fill}>
      {formatStudentCount(students.length)}
    </Text>
  );
  const filterField =
    students.length > 0 ? <FilterField value={query} onChangeText={setQuery} /> : null;

  let body;
  if (students.length === 0) {
    body = <EmptyState Icon={Users} message="Nenhum aluno nesta turma ainda." />;
  } else if (shown.length === 0) {
    body = <EmptyState Icon={Users} message={`Nenhum aluno com "${trimmed}" nesta turma.`} />;
  } else {
    body = (
      <StudentRows
        students={shown}
        classGroupNames={classGroupNames}
        currentClassGroupId={classGroupId}
        showGuardian={showGuardian}
        onOpen={onOpen}
      />
    );
  }

  return (
    <>
      {wide ? null : filterField}
      <Card>
        {wide ? (
          <View style={[styles.row, { gap: theme.space[4] }]}>
            {heading}
            {filterField ? <View style={{ width: theme.size.popover }}>{filterField}</View> : null}
          </View>
        ) : (
          heading
        )}
        {body}
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
});
