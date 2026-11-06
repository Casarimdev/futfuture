import { initials } from './attendance';
import { formatSchedule } from './classGroup';
import { normalizeForSearch, sortByName } from './student';

// Busca geral "Buscar aluno ou turma" (docs/design-direcao-a.md, Busca). Acha aluno pelo nome ou
// pelo nome do responsável (sem dizer isso no campo) e turma pelo nome; ignora acentos e
// maiúsculas; no máximo 6 resultados.

export const SEARCH_MAX_RESULTS = 6;

export interface SearchableStudent {
  id: string;
  name: string;
  active: boolean;
  /** `null` quando o usuário não lê responsáveis (coach): aí não acha por eles. */
  guardianName: string | null;
  classGroupIds: readonly string[];
}

export interface SearchableClassGroup {
  id: string;
  name: string;
  active: boolean;
  weekdays: readonly number[];
  start_time: string;
  end_time: string;
}

export interface SearchResult {
  kind: 'student' | 'classGroup';
  id: string;
  name: string;
  /** Selo: iniciais do aluno ou "T" de turma. */
  badge: string;
  /** "Sub-9 manhã", "Resp.: Carla Lima", "Seg e Qua, 18h às 19h". */
  detail: string;
  /** "Aluno" ou "Turma". */
  type: string;
}

/**
 * Quão bem o nome casa: 0 começa com o texto, 1 alguma palavra começa com ele, 2 contém, `null`
 * não casa.
 */
function nameScore(name: string, needle: string): number | null {
  const normalized = normalizeForSearch(name);
  if (normalized.startsWith(needle)) return 0;
  if (normalized.split(' ').some((word) => word.startsWith(needle))) return 1;
  if (normalized.includes(needle)) return 2;
  return null;
}

/**
 * Resultados da busca, os melhores primeiro: o nome que começa com o texto, depois a palavra que
 * começa, depois o que contém, e por último os achados pelo responsável. No empate, turma antes
 * de aluno e depois ordem alfabética. Turma arquivada não entra; aluno inativo entra, marcado.
 */
export function searchSchool(
  query: string,
  data: {
    students: readonly SearchableStudent[];
    classGroups: readonly SearchableClassGroup[];
  },
): SearchResult[] {
  const needle = normalizeForSearch(query);
  if (needle === '') return [];
  const groupNames = new Map(data.classGroups.map((group) => [group.id, group.name]));
  const scored: { score: number; result: SearchResult }[] = [];

  for (const group of data.classGroups) {
    if (!group.active) continue;
    const score = nameScore(group.name, needle);
    if (score === null) continue;
    scored.push({
      score,
      result: {
        kind: 'classGroup',
        id: group.id,
        name: group.name,
        badge: 'T',
        detail: formatSchedule(group.weekdays, group.start_time, group.end_time),
        type: 'Turma',
      },
    });
  }

  for (const student of data.students) {
    let score = nameScore(student.name, needle);
    let byGuardian = false;
    if (
      score === null &&
      student.guardianName !== null &&
      nameScore(student.guardianName, needle) !== null
    ) {
      score = 3;
      byGuardian = true;
    }
    if (score === null) continue;
    const groups = sortByName(
      student.classGroupIds.flatMap((id) => {
        const name = groupNames.get(id);
        return name === undefined ? [] : [{ name }];
      }),
    ).map((group) => group.name);
    const parts: string[] = [];
    if (!student.active) parts.push('Inativo');
    if (byGuardian) parts.push(`Resp.: ${student.guardianName}`);
    else if (groups.length > 0) parts.push(groups.join(', '));
    else if (student.active) parts.push('Sem turma');
    scored.push({
      score,
      result: {
        kind: 'student',
        id: student.id,
        name: student.name,
        badge: initials(student.name),
        detail: parts.join(' · '),
        type: 'Aluno',
      },
    });
  }

  return scored
    .sort(
      (a, b) =>
        a.score - b.score ||
        (a.result.kind === b.result.kind ? 0 : a.result.kind === 'classGroup' ? -1 : 1) ||
        a.result.name.localeCompare(b.result.name, 'pt-BR', { sensitivity: 'base' }),
    )
    .slice(0, SEARCH_MAX_RESULTS)
    .map((item) => item.result);
}

/** "Nenhum aluno ou turma com "{texto}"." */
export function noSearchResultsMessage(query: string): string {
  return `Nenhum aluno ou turma com "${query.trim()}".`;
}
