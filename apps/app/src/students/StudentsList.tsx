import {
  filterStudents,
  sortByName,
  STUDENT_FILTER_ALL,
  STUDENT_FILTER_NONE,
} from '@futfuture/shared';
import { ChevronDown, ChevronUp, Users } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { ClassGroup } from '../classGroups/api';
import {
  Card,
  EmptyState,
  FilterChips,
  FilterField,
  ListRow,
  type FilterChipOption,
} from '../components';
import { useLayoutMode } from '../frame/useLayoutMode';
import { useTheme } from '../theme';
import type { StudentListItem } from './api';
import { StudentRows } from './StudentRows';

/** Frase da lista vazia: pelo nome filtrado, pelo filtro de turma ou com "Todas" (só inativos). */
function emptyMessage(query: string, filter: string): string {
  if (query) return `Nenhum aluno com "${query}".`;
  if (filter === STUDENT_FILTER_ALL) return 'Nenhum aluno ativo.';
  if (filter === STUDENT_FILTER_NONE) return 'Nenhum aluno sem turma.';
  return 'Nenhum aluno nesta turma ainda.';
}

/** O filtro de turma que vale de verdade (o guardado pode ter sumido: turma arquivada). */
export function currentClassFilter(
  students: readonly StudentListItem[],
  groups: readonly ClassGroup[],
  filter: string,
): { current: string; options: FilterChipOption[] } {
  const hasNoClass = students.some(
    (student) => student.active && student.classGroupIds.length === 0,
  );
  const options: FilterChipOption[] = [
    { value: STUDENT_FILTER_ALL, label: 'Todas' },
    ...sortByName(groups.filter((group) => group.active)).map((group) => ({
      value: group.id,
      label: group.name,
    })),
    ...(hasNoClass ? [{ value: STUDENT_FILTER_NONE, label: 'Sem turma' }] : []),
  ];
  const current = options.some((option) => option.value === filter) ? filter : STUDENT_FILTER_ALL;
  return { current, options };
}

interface StudentsListProps {
  students: readonly StudentListItem[];
  groups: readonly ClassGroup[];
  /** Filtro de turma (chips). */
  filter: string;
  onFilterChange: (filter: string) => void;
  showGuardian: boolean;
  onOpen: (id: string) => void;
}

/**
 * Lista de alunos com os chips de turma e o "Filtrar por nome" (só esta lista; a busca do topo é
 * a geral). Web larga: chips e filtro no cabeçalho do cartão. Celular: filtro na largura toda,
 * acima dos chips.
 */
export function StudentsList({
  students,
  groups,
  filter,
  onFilterChange,
  showGuardian,
  onOpen,
}: StudentsListProps) {
  const theme = useTheme();
  const wide = useLayoutMode() === 'wide';
  const [query, setQuery] = useState('');
  const [inactiveOpen, setInactiveOpen] = useState(false);

  const names = new Map(groups.map((group) => [group.id, group.name]));
  const { current, options } = currentClassFilter(students, groups, filter);
  const trimmed = query.trim();
  const active = sortByName(
    filterStudents(
      students.filter((student) => student.active),
      { query: trimmed, filter: current },
    ),
  );
  const inactive =
    current === STUDENT_FILTER_ALL
      ? sortByName(
          filterStudents(
            students.filter((student) => !student.active),
            { query: trimmed, filter: STUDENT_FILTER_ALL },
          ),
        )
      : [];
  const Chevron = inactiveOpen ? ChevronUp : ChevronDown;

  const chips = (
    <FilterChips
      label="Filtrar por turma"
      options={options}
      value={current}
      onChange={onFilterChange}
    />
  );
  const filterField = <FilterField value={query} onChangeText={setQuery} />;
  const rows =
    active.length > 0 ? (
      <StudentRows
        students={active}
        classGroupNames={names}
        onOpen={onOpen}
        showGuardian={showGuardian}
      />
    ) : (
      <EmptyState Icon={Users} message={emptyMessage(trimmed, current)} />
    );

  return (
    <>
      {wide ? (
        <Card>
          <View testID="students-list-header" style={[styles.row, { gap: theme.space[4] }]}>
            <View style={styles.fill}>{chips}</View>
            <View style={{ width: theme.size.popover }}>{filterField}</View>
          </View>
          {rows}
        </Card>
      ) : (
        <>
          {filterField}
          {chips}
          {active.length > 0 ? <Card>{rows}</Card> : rows}
        </>
      )}
      {inactive.length > 0 ? (
        // Começa fechada para não poluir a lista; um toque abre.
        <Card>
          <ListRow
            title={`Inativos (${inactive.length})`}
            divider={inactiveOpen}
            onPress={() => setInactiveOpen((open) => !open)}
            accessibilityState={{ expanded: inactiveOpen }}
            right={
              <Chevron
                color={theme.colors.inkMuted}
                size={theme.size.icon}
                strokeWidth={theme.line.icon}
              />
            }
          />
          {inactiveOpen ? (
            <StudentRows
              students={inactive}
              classGroupNames={names}
              onOpen={onOpen}
              showGuardian={showGuardian}
            />
          ) : null}
        </Card>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
});
