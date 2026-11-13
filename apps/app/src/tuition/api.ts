import {
  latestPlan,
  tuitionErrorMessage,
  type ClassGroupTuitionRequest,
  type ClassGroupTuitionResponse,
  type ImportTuitionRequest,
  type ImportTuitionResponse,
  type TuitionImportStudent,
  type TuitionPlanRequest,
  type TuitionPlanVersion,
} from '@futfuture/shared';
import type { Result } from '../classGroups/api';
import { postApi, putApi, type ApiResult } from '../lib/api';
import { supabase } from '../lib/supabase';

// Mensalidades (tarefa 9). Leituras direto no Supabase com o token do usuário (o RLS deixa só o
// dono e o admin lerem); gravações pela API, que chama as funções do banco com o mesmo token.

interface PlanRow {
  id: string;
  student_id: string;
  start_month: string;
  amount_cents: number;
  due_day: number;
  discount_percent: number;
  discount_reason: TuitionPlanVersion['discountReason'];
}

export const PLAN_COLUMNS =
  'id, student_id, start_month, amount_cents, due_day, discount_percent, discount_reason';

export function toPlanVersion(row: PlanRow): TuitionPlanVersion {
  return {
    id: row.id,
    studentId: row.student_id,
    startMonth: row.start_month,
    amountCents: row.amount_cents,
    dueDay: row.due_day,
    discountPercent: row.discount_percent,
    discountReason: row.discount_reason,
  };
}

/** Versões da mensalidade de um aluno e se a cobrança do mês já existe. */
export interface StudentTuition {
  versions: TuitionPlanVersion[];
  invoicedThisMonth: boolean;
}

const LOAD_ERROR = 'Não conseguimos carregar a mensalidade. Confira a internet e tente de novo.';

/** `month`: o mês de hoje no fuso da escola ("YYYY-MM-01"). */
export async function getStudentTuition(
  studentId: string,
  month: string,
): Promise<Result<StudentTuition>> {
  const [plans, invoices] = await Promise.all([
    supabase
      .from('tuition_plans')
      .select(PLAN_COLUMNS)
      .eq('student_id', studentId)
      .order('start_month'),
    supabase
      .from('invoices')
      .select('id', { count: 'exact', head: true })
      .eq('student_id', studentId)
      .eq('reference_month', month),
  ]);
  if (plans.error || invoices.error) return { data: null, error: LOAD_ERROR };
  return {
    data: {
      versions: ((plans.data ?? []) as PlanRow[]).map(toPlanVersion),
      invoicedThisMonth: (invoices.count ?? 0) > 0,
    },
    error: null,
  };
}

function toResult<T>(result: ApiResult<T>): Result<T> {
  if (result.error) {
    const code = result.error.code ?? undefined;
    return { data: null, error: tuitionErrorMessage({ code, hint: code }, result.error.status) };
  }
  return { data: result.data, error: null };
}

export async function saveStudentTuition(
  studentId: string,
  body: TuitionPlanRequest,
): Promise<Result<TuitionPlanVersion>> {
  return toResult(await putApi<TuitionPlanVersion>(`/students/${studentId}/tuition-plan`, body));
}

export async function saveClassGroupTuition(
  classGroupId: string,
  body: ClassGroupTuitionRequest,
): Promise<Result<ClassGroupTuitionResponse>> {
  return toResult(
    await putApi<ClassGroupTuitionResponse>(`/class-groups/${classGroupId}/tuition-plan`, body),
  );
}

interface ImportStudentRow {
  id: string;
  name: string;
  active: boolean;
  guardian: { phone: string } | null;
  plans: { start_month: string; amount_cents: number }[] | null;
}

/**
 * Alunos da escola (ativos e inativos) com o telefone do responsável e o valor da mensalidade mais
 * recente, para casar com a planilha. Só owner e admin leem o telefone e as mensalidades (RLS).
 */
export async function listTuitionImportStudents(
  schoolId: string,
): Promise<Result<TuitionImportStudent[]>> {
  const { data, error } = await supabase
    .from('students')
    .select(
      'id, name, active, guardian:guardians(phone), plans:tuition_plans(start_month, amount_cents)',
    )
    .eq('school_id', schoolId);
  if (error) return { data: null, error: LOAD_ERROR };
  return {
    data: ((data ?? []) as unknown as ImportStudentRow[]).flatMap((row) => {
      if (!row.guardian) return [];
      const latest = latestPlan(
        (row.plans ?? []).map((plan) => ({
          startMonth: plan.start_month,
          amount: plan.amount_cents,
        })),
      );
      return [
        {
          id: row.id,
          name: row.name,
          guardianPhone: row.guardian.phone,
          active: row.active,
          latestAmountCents: latest?.amount ?? null,
        },
      ];
    }),
    error: null,
  };
}

export async function importTuition(
  request: ImportTuitionRequest,
): Promise<Result<ImportTuitionResponse>> {
  return toResult(await postApi<ImportTuitionResponse>('/imports/tuition', request));
}
