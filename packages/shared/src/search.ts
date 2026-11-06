import { initials } from './attendance';
import { formatSchedule } from './classGroup';
import { normalizeForSearch, sortByName, wordStartScore } from './student';

// Busca geral "Buscar aluno ou turma" (docs/design-direcao-a.md, Busca). Acha aluno pelo nome ou
// pelo nome do responsável (sem dizer isso no campo) e turma pelo nome, sempre pelo começo das
// palavras; ignora acentos e maiúsculas; no máximo 6 resultados.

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

/** Grupo na ordem da lista: alunos pelo nome, turmas, alunos achados pelo responsável. */
const TIER = { studentName: 0, classGroup: 1, guardian: 2 } as const;

/**
 * Resultados da busca, pelo começo das palavras ("Ana" acha "Ana Clara", não "Juliana"). Ordem:
 * alunos cujo nome bate, depois turmas, depois alunos que só batem pelo responsável; em cada
 * grupo, primeiro quem começa com o texto e depois ordem alfabética. Turma arquivada não entra;
 * aluno inativo entra, marcado.
 */
export function searchSchool(
  query: string,
  data: {
    students: readonly SearchableStudent[];
    classGroups: readonly SearchableClassGroup[];
  },
): SearchResult[] {
  if (normalizeForSearch(query) === '') return [];
  const groupNames = new Map(data.classGroups.map((group) => [group.id, group.name]));
  const scored: { tier: number; score: number; result: SearchResult }[] = [];

  for (const group of data.classGroups) {
    if (!group.active) continue;
    const score = wordStartScore(group.name, query);
    if (score === null) continue;
    scored.push({
      tier: TIER.classGroup,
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
    const nameScore = wordStartScore(student.name, query);
    const guardianScore =
      nameScore === null && student.guardianName !== null
        ? wordStartScore(student.guardianName, query)
        : null;
    if (nameScore === null && guardianScore === null) continue;
    const byGuardian = nameScore === null;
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
      tier: byGuardian ? TIER.guardian : TIER.studentName,
      score: (byGuardian ? guardianScore : nameScore) ?? 0,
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
        a.tier - b.tier ||
        a.score - b.score ||
        a.result.name.localeCompare(b.result.name, 'pt-BR', { sensitivity: 'base' }),
    )
    .slice(0, SEARCH_MAX_RESULTS)
    .map((item) => item.result);
}

/** "Nenhum aluno ou turma com "{texto}"." */
export function noSearchResultsMessage(query: string): string {
  return `Nenhum aluno ou turma com "${query.trim()}".`;
}
