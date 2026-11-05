import {
  importRequestErrorMessage,
  studentErrorMessage,
  type ExistingStudent,
  type ImportStudentsRequest,
  type ImportStudentsResponse,
} from '@futfuture/shared';
import type { Result } from '../../classGroups/api';
import { postApi } from '../../lib/api';
import { supabase } from '../../lib/supabase';

interface ExistingRow {
  name: string;
  guardian: { name: string; phone: string } | null;
}

/**
 * Alunos já cadastrados (ativos e inativos) com o responsável, para a prévia marcar "já
 * cadastrado" e avisar responsável com outro nome. Só owner e admin veem o telefone (RLS).
 */
export async function listExistingStudents(schoolId: string): Promise<Result<ExistingStudent[]>> {
  const { data, error, status } = await supabase
    .from('students')
    .select('name, guardian:guardians(name, phone)')
    .eq('school_id', schoolId);
  if (error) return { data: null, error: studentErrorMessage(error, status) };
  const rows = (data ?? []) as unknown as ExistingRow[];
  return {
    data: rows.flatMap((row) =>
      row.guardian
        ? [{ name: row.name, guardianName: row.guardian.name, guardianPhone: row.guardian.phone }]
        : [],
    ),
    error: null,
  };
}

/** Manda as linhas para a API, que grava pelo import_students com o token do usuário. */
export async function importStudents(
  request: ImportStudentsRequest,
): Promise<Result<ImportStudentsResponse>> {
  const result = await postApi<ImportStudentsResponse>('/imports/students', request);
  if (result.error) {
    return {
      data: null,
      error: importRequestErrorMessage(result.error.code, result.error.status),
    };
  }
  return { data: result.data, error: null };
}
