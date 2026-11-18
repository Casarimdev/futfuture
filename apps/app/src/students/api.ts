import { studentErrorMessage, type StudentData, type StudentEditData } from '@futfuture/shared';
import type { Result } from '../classGroups/api';
import { supabase } from '../lib/supabase';

/** Aluno como a lista mostra: sem CPF, telefone nem data de nascimento. */
export interface StudentListItem {
  id: string;
  name: string;
  active: boolean;
  /** `null` quando o usuário não pode ver o responsável (o coach, pelo RLS). */
  guardianName: string | null;
  /** Turmas com matrícula aberta. */
  classGroupIds: string[];
}

export interface StudentGuardian {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  document: string | null;
  /** Os outros alunos do mesmo responsável (irmãos). */
  siblings: { id: string; name: string; active: boolean }[];
}

/** Aluno com tudo o que a tela dele edita. */
export interface StudentDetail {
  id: string;
  school_id: string;
  name: string;
  birth_date: string | null;
  document: string | null;
  active: boolean;
  /** `null` quando o usuário não pode ver o responsável. */
  guardian: StudentGuardian | null;
  classGroupIds: string[];
}

/** Responsável já cadastrado com o telefone digitado. */
export interface GuardianMatch {
  name: string;
  studentNames: string[];
}

export const STUDENT_NOT_FOUND_MESSAGE =
  'Não encontramos esse aluno. Volte para a lista e tente de novo.';

interface DbResponse {
  data: unknown;
  error: { code?: string; hint?: string } | null;
  status: number;
}

// Sem tipos gerados do banco, o cliente não sabe o formato das linhas; as colunas abaixo
// garantem. O erro vira frase só pelo code e pelo hint: message e details podem trazer o que
// foi digitado e nunca aparecem nem vão para log.
function toResult<T, R = T>({ data, error, status }: DbResponse, map?: (row: R) => T): Result<T> {
  if (error) return { data: null, error: studentErrorMessage(error, status) };
  if (data === null) return { data: null, error: STUDENT_NOT_FOUND_MESSAGE };
  return { data: map ? map(data as R) : (data as T), error: null };
}

interface EnrollmentEmbed {
  class_group_id: string;
  end_date: string | null;
}

function openClassGroupIds(enrollments: EnrollmentEmbed[] | null): string[] {
  return (enrollments ?? [])
    .filter((enrollment) => enrollment.end_date === null)
    .map((enrollment) => enrollment.class_group_id);
}

// Só as matrículas abertas vêm no embed (filtro em enrollments.end_date).
const LIST_COLUMNS =
  'id, name, active, guardian:guardians(name), enrollments(class_group_id, end_date)';

interface ListRow {
  id: string;
  name: string;
  active: boolean;
  guardian: { name: string } | null;
  enrollments: EnrollmentEmbed[] | null;
}

function toListItem(row: ListRow): StudentListItem {
  return {
    id: row.id,
    name: row.name,
    active: row.active,
    guardianName: row.guardian?.name ?? null,
    classGroupIds: openClassGroupIds(row.enrollments),
  };
}

const DETAIL_COLUMNS = 'id, school_id, name, active, enrollments(class_group_id, end_date)';

// Só owner e admin pedem: o responsável e os dados pessoais do aluno (data de nascimento e CPF,
// em student_personal_data). A FK dos dados pessoais é composta (aluno, escola): o PostgREST
// embute como lista, com no máximo uma linha.
const PRIVATE_COLUMNS =
  'guardian:guardians(id, name, phone, email, document, students(id, name, active)), ' +
  'personal:student_personal_data(birth_date, document)';

interface PersonalEmbed {
  birth_date: string | null;
  document: string | null;
}

interface DetailRow {
  id: string;
  school_id: string;
  name: string;
  /** Ausente quando não foi pedido (coach). */
  personal?: PersonalEmbed[] | null;
  active: boolean;
  /** Ausente quando não foi pedido (coach). */
  guardian?:
    | (Omit<StudentGuardian, 'siblings'> & {
        students: { id: string; name: string; active: boolean }[] | null;
      })
    | null;
  enrollments: EnrollmentEmbed[] | null;
}

function toDetail(row: DetailRow): StudentDetail {
  const { guardian } = row;
  const personal = row.personal?.[0];
  return {
    id: row.id,
    school_id: row.school_id,
    name: row.name,
    birth_date: personal?.birth_date ?? null,
    document: personal?.document ?? null,
    active: row.active,
    guardian: guardian
      ? {
          id: guardian.id,
          name: guardian.name,
          phone: guardian.phone,
          email: guardian.email,
          document: guardian.document,
          siblings: (guardian.students ?? []).filter((student) => student.id !== row.id),
        }
      : null,
    classGroupIds: openClassGroupIds(row.enrollments),
  };
}

// Tudo com o token do usuário: o RLS só deixa ver os alunos da escola dele, só owner e admin
// gravarem e só owner e admin verem os responsáveis.

export async function listStudents(schoolId: string): Promise<Result<StudentListItem[]>> {
  return toResult<StudentListItem[], ListRow[]>(
    await supabase
      .from('students')
      .select(LIST_COLUMNS)
      .eq('school_id', schoolId)
      .is('enrollments.end_date', null),
    (rows) => rows.map(toListItem),
  );
}

/** Aluno ativo como o início usa: sem responsável (o coach também lê) e sem dado pessoal. */
export interface ActiveStudent {
  id: string;
  name: string;
  /** Quando foi cadastrado (timestamptz), para "N novos este mês". */
  createdAt: string;
  /** Turmas com matrícula aberta. */
  classGroupIds: string[];
}

/** Alunos ativos da escola com as turmas abertas (início: contagens, nomes dos sumidos e sequências). */
export async function listActiveStudents(schoolId: string): Promise<Result<ActiveStudent[]>> {
  return toResult<
    ActiveStudent[],
    { id: string; name: string; created_at: string; enrollments: EnrollmentEmbed[] | null }[]
  >(
    await supabase
      .from('students')
      .select('id, name, created_at, enrollments(class_group_id, end_date)')
      .eq('school_id', schoolId)
      .eq('active', true)
      .is('enrollments.end_date', null),
    (rows) =>
      rows.map((row) => ({
        id: row.id,
        name: row.name,
        createdAt: row.created_at,
        classGroupIds: openClassGroupIds(row.enrollments),
      })),
  );
}

/** Quantos alunos ativos a escola tem (cartão da escola no menu). Só a contagem, sem linhas. */
export async function countSchoolActiveStudents(schoolId: string): Promise<Result<number>> {
  const { count, error, status } = await supabase
    .from('students')
    .select('id', { count: 'exact', head: true })
    .eq('school_id', schoolId)
    .eq('active', true);
  if (error) return { data: null, error: studentErrorMessage(error, status) };
  return { data: count ?? 0, error: null };
}

/**
 * Aluno com as turmas. `withPrivateData` (só owner e admin) traz também o responsável, a data de
 * nascimento e o CPF: o coach nem pede (e o RLS devolveria vazio).
 */
export async function getStudent(
  id: string,
  withPrivateData: boolean,
): Promise<Result<StudentDetail>> {
  return toResult<StudentDetail, DetailRow>(
    await supabase
      .from('students')
      .select(withPrivateData ? `${DETAIL_COLUMNS}, ${PRIVATE_COLUMNS}` : DETAIL_COLUMNS)
      .eq('id', id)
      .is('enrollments.end_date', null)
      .maybeSingle(),
    toDetail,
  );
}

/** Responsável com esse telefone (E.164) na escola, ou `null`. */
export async function findGuardianByPhone(
  schoolId: string,
  phone: string,
): Promise<Result<GuardianMatch | null>> {
  const { data, error, status } = await supabase
    .from('guardians')
    .select('name, students(name)')
    .eq('school_id', schoolId)
    .eq('phone', phone)
    .maybeSingle();
  if (error) return { data: null, error: studentErrorMessage(error, status) };
  const row = data as { name: string; students: { name: string }[] | null } | null;
  return {
    data: row ? { name: row.name, studentNames: (row.students ?? []).map((s) => s.name) } : null,
    error: null,
  };
}

function guardianArgs(data: StudentEditData) {
  return {
    p_name: data.name,
    p_birth_date: data.birthDate,
    p_document: data.document,
    p_guardian_name: data.guardianName,
    p_guardian_phone: data.guardianPhone,
    p_guardian_email: data.guardianEmail,
    p_guardian_document: data.guardianDocument,
  };
}

/** Cadastra o aluno, reaproveitando o responsável se o telefone já existe na escola. */
export async function createStudent(
  schoolId: string,
  data: StudentData,
): Promise<Result<{ id: string }>> {
  return toResult(
    await supabase.rpc('create_student', {
      p_school_id: schoolId,
      p_class_group_id: data.classGroupId,
      ...guardianArgs(data),
    }),
  );
}

/** Edita o aluno e o responsável dele (vale também para os irmãos). */
export async function updateStudent(
  id: string,
  data: StudentEditData,
): Promise<Result<{ id: string }>> {
  return toResult(
    await supabase.rpc('update_student', { p_student_id: id, ...guardianArgs(data) }),
  );
}

/** O resultado de uma função que não devolve nada (`void`) vem com `data` nulo. */
async function voidResult(response: PromiseLike<DbResponse>): Promise<Result<true>> {
  const { error, status } = await response;
  if (error) return { data: null, error: studentErrorMessage(error, status) };
  return { data: true, error: null };
}

export function enrollStudent(id: string, classGroupId: string): Promise<Result<true>> {
  return voidResult(
    supabase.rpc('enroll_student', { p_student_id: id, p_class_group_id: classGroupId }),
  );
}

export function changeStudentClassGroup(
  id: string,
  fromClassGroupId: string,
  toClassGroupId: string,
): Promise<Result<true>> {
  return voidResult(
    supabase.rpc('change_student_class_group', {
      p_student_id: id,
      p_from_class_group_id: fromClassGroupId,
      p_to_class_group_id: toClassGroupId,
    }),
  );
}

export function removeStudentFromClassGroup(
  id: string,
  classGroupId: string,
): Promise<Result<true>> {
  return voidResult(
    supabase.rpc('remove_student_from_class_group', {
      p_student_id: id,
      p_class_group_id: classGroupId,
    }),
  );
}

/** Reativar. Não reabre as matrículas (a turma é escolhida de novo). */
export function reactivateStudent(id: string): Promise<Result<true>> {
  return voidResult(supabase.from('students').update({ active: true }).eq('id', id));
}

/**
 * Inativar pela função do banco (tarefa 10): encerra as matrículas e, se `cancelOpenInvoices`,
 * cancela as cobranças pendentes e atrasadas do aluno, tudo numa transação. Devolve quantas
 * foram canceladas.
 */
export async function deactivateStudent(
  id: string,
  cancelOpenInvoices: boolean,
): Promise<Result<{ cancelled: number }>> {
  const { data, error, status } = await supabase.rpc('deactivate_student', {
    p_student_id: id,
    p_cancel_open_invoices: cancelOpenInvoices,
  });
  if (error || data === null) {
    return { data: null, error: studentErrorMessage(error ?? {}, status) };
  }
  return { data: data as { cancelled: number }, error: null };
}

/** Cobrança em aberto do aluno, para a escolha ao inativar. */
export interface OpenInvoice {
  id: string;
  reference_month: string;
  due_date: string;
  amount_cents: number;
  status: 'pending' | 'overdue';
}

/** Pendentes e atrasadas do aluno, da mais antiga para a mais nova. Só dono e admin leem (RLS). */
export async function listOpenInvoices(studentId: string): Promise<Result<OpenInvoice[]>> {
  const { data, error, status } = await supabase
    .from('invoices')
    .select('id, reference_month, due_date, amount_cents, status')
    .eq('student_id', studentId)
    .in('status', ['pending', 'overdue'])
    .order('due_date')
    .order('id');
  if (error) return { data: null, error: studentErrorMessage(error, status) };
  const rows = (data ?? []) as OpenInvoice[];
  return {
    data: [...rows].sort((a, b) => a.due_date.localeCompare(b.due_date)),
    error: null,
  };
}

/** Aluno com o responsável, para a mensagem aos pais. */
export interface StudentContact {
  id: string;
  name: string;
  active: boolean;
  /** `null` para quem não lê responsáveis (coach): o RLS devolve o embutido vazio. */
  guardian: { id: string; name: string; phone: string } | null;
}

/**
 * Nome dos alunos e, para owner e admin, nome e telefone do responsável. O coach chama sem
 * `withGuardian`: o telefone nem é pedido.
 */
export async function getStudentContacts(
  ids: string[],
  withGuardian: boolean,
): Promise<Result<StudentContact[]>> {
  if (ids.length === 0) return { data: [], error: null };
  const { data, error, status } = await supabase
    .from('students')
    .select(
      withGuardian ? 'id, name, active, guardian:guardians(id, name, phone)' : 'id, name, active',
    )
    .in('id', ids);
  if (error) return { data: null, error: studentErrorMessage(error, status) };
  const rows = (data ?? []) as unknown as {
    id: string;
    name: string;
    active: boolean;
    guardian?: { id: string; name: string; phone: string } | null;
  }[];
  return {
    data: rows.map((row) => ({
      id: row.id,
      name: row.name,
      active: row.active,
      guardian: row.guardian ?? null,
    })),
    error: null,
  };
}
