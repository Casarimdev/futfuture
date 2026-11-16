import { listClassGroups, type Result } from '../classGroups/api';

/** Nome de cada turma da escola, inclusive as arquivadas (comunicados antigos citam elas). */
export async function listClassGroupNamesDefault(
  schoolId: string,
): Promise<Result<ReadonlyMap<string, string>>> {
  const result = await listClassGroups(schoolId);
  if (result.error !== null) return result;
  return { data: new Map(result.data.map((g) => [g.id, g.name])), error: null };
}
