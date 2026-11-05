import { classGroupErrorMessage, type ClassGroupData } from '@futfuture/shared';
import { supabase } from '../lib/supabase';

/** Turma como vem do banco (hora com segundos: "18:00:00"). */
export interface ClassGroup {
  id: string;
  school_id: string;
  name: string;
  /** 0 = domingo ... 6 = sábado. */
  weekdays: number[];
  start_time: string;
  end_time: string;
  category: string | null;
  capacity: number | null;
  active: boolean;
}

/** Deu certo com `data`, ou deu errado com a frase para mostrar ao dono. */
export type Result<T> = { data: T; error: null } | { data: null; error: string };

const COLUMNS = 'id, school_id, name, weekdays, start_time, end_time, category, capacity, active';

export const CLASS_GROUP_NOT_FOUND_MESSAGE =
  'Não encontramos essa turma. Volte para a lista e tente de novo.';

interface DbResponse {
  data: unknown;
  error: { code?: string; hint?: string } | null;
  status: number;
}

// Sem tipos gerados do banco, o cliente não sabe o formato das linhas; COLUMNS garante.
function toResult<T>({ data, error, status }: DbResponse): Result<T> {
  if (error) return { data: null, error: classGroupErrorMessage(error, status) };
  if (data === null) return { data: null, error: CLASS_GROUP_NOT_FOUND_MESSAGE };
  return { data: data as T, error: null };
}

function toRow(data: ClassGroupData) {
  return {
    name: data.name,
    weekdays: data.weekdays,
    start_time: data.startTime,
    end_time: data.endTime,
    category: data.category,
    capacity: data.capacity,
  };
}

// Tudo com o token do usuário: o RLS só deixa ver as turmas da escola dele e só owner e admin
// gravarem.

export async function listClassGroups(schoolId: string): Promise<Result<ClassGroup[]>> {
  return toResult(await supabase.from('class_groups').select(COLUMNS).eq('school_id', schoolId));
}

export async function getClassGroup(id: string): Promise<Result<ClassGroup>> {
  return toResult(await supabase.from('class_groups').select(COLUMNS).eq('id', id).maybeSingle());
}

export async function createClassGroup(
  schoolId: string,
  data: ClassGroupData,
): Promise<Result<ClassGroup>> {
  return toResult(
    await supabase
      .from('class_groups')
      .insert({ school_id: schoolId, ...toRow(data) })
      .select(COLUMNS)
      .single(),
  );
}

export async function updateClassGroup(
  id: string,
  data: ClassGroupData,
): Promise<Result<ClassGroup>> {
  return toResult(
    await supabase.from('class_groups').update(toRow(data)).eq('id', id).select(COLUMNS).single(),
  );
}

/** Reativa a turma. Para arquivar, use `archiveClassGroup`. */
export async function reactivateClassGroup(id: string): Promise<Result<ClassGroup>> {
  return toResult(
    await supabase
      .from('class_groups')
      .update({ active: true })
      .eq('id', id)
      .select(COLUMNS)
      .single(),
  );
}

/**
 * Arquiva a turma. O banco encerra as matrículas abertas dela na mesma transação; reativar
 * (`reactivateClassGroup`) não reabre nenhuma.
 */
export async function archiveClassGroup(id: string): Promise<Result<ClassGroup>> {
  return toResult(await supabase.rpc('archive_class_group', { p_class_group_id: id }));
}

/**
 * Quantos alunos ativos estão na turma. Conta as matrículas abertas: o banco só deixa uma
 * matrícula aberta existir para aluno ativo (gatilho de enrollments).
 */
export async function countActiveStudents(classGroupId: string): Promise<Result<number>> {
  const { count, error, status } = await supabase
    .from('enrollments')
    .select('id', { count: 'exact', head: true })
    .eq('class_group_id', classGroupId)
    .is('end_date', null);
  if (error) return { data: null, error: classGroupErrorMessage(error, status) };
  return { data: count ?? 0, error: null };
}
