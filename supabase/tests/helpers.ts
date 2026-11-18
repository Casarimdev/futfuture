import { randomUUID } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Falta ${name} no .env da raiz. Veja o .env.example.`);
  }
  return value;
}

const url = requireEnv('SUPABASE_URL');
const publishableKey = requireEnv('SUPABASE_PUBLISHABLE_KEY');
const secretKey = requireEnv('SUPABASE_SECRET_KEY');

function newClient(key: string): SupabaseClient {
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, storageKey: `test-${randomUUID()}` },
  });
}

/** Cliente com a secret key: só para preparar e limpar dados dos testes. */
export const admin = newClient(secretKey);

/** Cliente sem login (papel anon). */
export function anonClient(): SupabaseClient {
  return newClient(publishableKey);
}

export interface TestUser {
  id: string;
  email: string;
  client: SupabaseClient;
}

const createdUserIds = new Set<string>();

/** Cria um usuário fictício e devolve um cliente logado com o token dele. */
export async function createTestUser(label: string): Promise<TestUser> {
  const email = `rls-${label}-${randomUUID()}@example.test`;
  const password = randomUUID();

  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error || !data.user) throw error ?? new Error('createUser não devolveu usuário');
  createdUserIds.add(data.user.id);

  const client = newClient(publishableKey);
  const signIn = await client.auth.signInWithPassword({ email, password });
  if (signIn.error) throw signIn.error;

  return { id: data.user.id, email, client };
}

/** Apaga um usuário de teste (o cascade remove as linhas em school_members). */
export async function deleteTestUser(id: string): Promise<void> {
  const { error } = await admin.auth.admin.deleteUser(id);
  if (error) throw error;
  createdUserIds.delete(id);
}

/** Apaga as escolas e os usuários criados pelos testes. */
export async function cleanup(schoolIds: string[]): Promise<void> {
  if (schoolIds.length > 0) {
    const { error } = await admin.from('schools').delete().in('id', schoolIds);
    if (error) throw error;
  }
  for (const id of [...createdUserIds]) {
    await deleteTestUser(id);
  }
}

export interface School {
  id: string;
  name: string;
  phone: string;
  city: string | null;
  payment_account_id: string | null;
}

export interface Member {
  id: string;
  school_id: string;
  user_id: string;
  role: 'owner' | 'admin' | 'coach';
  full_name: string | null;
  nickname: string | null;
}

/** Nome fictício do dono nas escolas de teste. */
export const OWNER_FULL_NAME = 'Dono Fictício';

export async function createSchool(user: TestUser, name: string): Promise<School> {
  const { data, error } = await user.client.rpc('create_school', {
    p_name: name,
    p_phone: '+5512900000099',
    p_full_name: OWNER_FULL_NAME,
    p_city: 'Taubaté',
    p_state: 'SP',
  });
  if (error) throw error;
  return data as School;
}

/** Lê uma escola sem RLS, para conferir que nada mudou. */
export async function adminGetSchool(id: string): Promise<School | null> {
  const { data, error } = await admin.from('schools').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  return data as School | null;
}

/** Lê os membros de uma escola sem RLS. */
export async function adminGetMembers(schoolId: string): Promise<Member[]> {
  const { data, error } = await admin.from('school_members').select('*').eq('school_id', schoolId);
  if (error) throw error;
  return data as Member[];
}

export type InviteRole = 'admin' | 'coach';

export interface CreatedInvite {
  invite_id: string;
  token: string;
  expires_at: string;
}

/** Chama o create_school_invite com o token do usuário. */
export function callCreateInvite(user: TestUser, schoolId: string, role: string) {
  return user.client.rpc('create_school_invite', { p_school_id: schoolId, p_role: role });
}

/** Cria um convite e devolve o token; falha o teste se a função der erro. */
export async function createInvite(
  owner: TestUser,
  schoolId: string,
  role: InviteRole,
): Promise<CreatedInvite> {
  const { data, error } = await callCreateInvite(owner, schoolId, role);
  if (error) throw error;
  const rows = data as CreatedInvite[];
  if (rows.length !== 1) throw new Error('create_school_invite não devolveu uma linha');
  return rows[0]!;
}

/** Nome fictício de quem aceita o convite nos testes. */
export const INVITED_FULL_NAME = 'Pessoa Convidada';

/** Chama o accept_school_invite com o token do usuário (e um nome fictício, se não vier). */
export function callAcceptInvite(
  user: TestUser,
  token: string,
  names: { fullName: string; nickname?: string | null } = { fullName: INVITED_FULL_NAME },
) {
  return user.client.rpc('accept_school_invite', {
    p_token: token,
    p_full_name: names.fullName,
    p_nickname: names.nickname ?? null,
  });
}

/**
 * Põe `user` na escola com o papel, pelo caminho do app: o owner convida e a pessoa aceita.
 * (Insert direto em school_members não existe mais para o usuário.)
 */
export async function addMember(
  owner: TestUser,
  schoolId: string,
  user: TestUser,
  role: InviteRole,
): Promise<void> {
  const invite = await createInvite(owner, schoolId, role);
  const { error } = await callAcceptInvite(user, invite.token);
  if (error) throw error;
}

/** Código do Postgres para "permission denied" / violação de RLS. */
export const PERMISSION_DENIED = '42501';

export interface ClassGroup {
  id: string;
  school_id: string;
  name: string;
  weekdays: number[];
  start_time: string;
  end_time: string;
  category: string | null;
  capacity: number | null;
  active: boolean;
}

/** Turma válida com os campos obrigatórios; `overrides` troca o que o teste precisar. */
export function classGroupRow(schoolId: string, overrides: Record<string, unknown> = {}) {
  return {
    school_id: schoolId,
    name: 'Sub-9 (teste)',
    weekdays: [1, 3],
    start_time: '18:00',
    end_time: '19:00',
    ...overrides,
  };
}

/** Cria uma turma com o token do usuário (passa pelo RLS). */
export async function createClassGroup(
  user: TestUser,
  schoolId: string,
  overrides: Record<string, unknown> = {},
): Promise<ClassGroup> {
  const { data, error } = await user.client
    .from('class_groups')
    .insert(classGroupRow(schoolId, overrides))
    .select('*')
    .single();
  if (error) throw error;
  return data as ClassGroup;
}

/** Lê uma turma sem RLS, para conferir que nada mudou. */
export async function adminGetClassGroup(id: string): Promise<ClassGroup | null> {
  const { data, error } = await admin.from('class_groups').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  return data as ClassGroup | null;
}

/** Código do Postgres para violação de check. */
export const CHECK_VIOLATION = '23514';

/** Código do Postgres para violação de chave estrangeira. */
export const FOREIGN_KEY_VIOLATION = '23503';

/** Telefone fictício em E.164, diferente a cada chamada. */
export function fakePhone(): string {
  const digits = String(Math.floor(Math.random() * 100_000_000)).padStart(8, '0');
  return `+55129${digits}`;
}

export interface Guardian {
  id: string;
  school_id: string;
  name: string;
  phone: string;
  email: string | null;
  document: string | null;
}

export interface Student {
  id: string;
  school_id: string;
  name: string;
  guardian_id: string;
  active: boolean;
}

/** Dados pessoais do aluno (só owner e admin leem). */
export interface StudentPersonalData {
  student_id: string;
  school_id: string;
  birth_date: string | null;
  document: string | null;
  notes: string | null;
}

export interface Enrollment {
  id: string;
  school_id: string;
  student_id: string;
  class_group_id: string;
  start_date: string;
  end_date: string | null;
}

/** Parâmetros do create_student com os obrigatórios; `overrides` troca o que o teste precisar. */
export function createStudentArgs(
  schoolId: string,
  classGroupId: string,
  overrides: Record<string, unknown> = {},
) {
  return {
    p_school_id: schoolId,
    p_name: 'Aluno (teste)',
    p_guardian_name: 'Responsável (teste)',
    p_guardian_phone: fakePhone(),
    p_class_group_id: classGroupId,
    ...overrides,
  };
}

/** Cadastra um aluno pelo create_student, com o token do usuário. */
export async function createStudent(
  user: TestUser,
  schoolId: string,
  classGroupId: string,
  overrides: Record<string, unknown> = {},
): Promise<Student> {
  const { data, error } = await user.client.rpc(
    'create_student',
    createStudentArgs(schoolId, classGroupId, overrides),
  );
  if (error) throw error;
  return data as Student;
}

/** Lê um aluno sem RLS. */
export async function adminGetStudent(id: string): Promise<Student | null> {
  const { data, error } = await admin.from('students').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  return data as Student | null;
}

/** Lê os dados pessoais de um aluno sem RLS (`null`: o aluno não tem linha). */
export async function adminGetPersonalData(studentId: string): Promise<StudentPersonalData | null> {
  const { data, error } = await admin
    .from('student_personal_data')
    .select('*')
    .eq('student_id', studentId)
    .maybeSingle();
  if (error) throw error;
  return data as StudentPersonalData | null;
}

/** Lê um responsável sem RLS. */
export async function adminGetGuardian(id: string): Promise<Guardian | null> {
  const { data, error } = await admin.from('guardians').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  return data as Guardian | null;
}

/** Matrículas de um aluno sem RLS, da mais antiga para a mais nova. */
export async function adminGetEnrollments(studentId: string): Promise<Enrollment[]> {
  const { data, error } = await admin
    .from('enrollments')
    .select('*')
    .eq('student_id', studentId)
    .order('created_at');
  if (error) throw error;
  return data as Enrollment[];
}

/** Ids das turmas com matrícula aberta do aluno, em ordem. */
export async function adminOpenClassGroupIds(studentId: string): Promise<string[]> {
  return (await adminGetEnrollments(studentId))
    .filter((enrollment) => enrollment.end_date === null)
    .map((enrollment) => enrollment.class_group_id)
    .sort();
}

/** Linha da importação como a API manda; `overrides` troca o que o teste precisar. */
export interface ImportRow {
  line: number;
  name: string;
  guardian_name: string;
  guardian_phone: string;
  class_group_id: string | null;
  birth_date: string | null;
}

export function importRow(line: number, overrides: Partial<ImportRow> = {}): ImportRow {
  return {
    line,
    name: `Aluno importado ${line} (teste)`,
    guardian_name: `Responsável ${line} (teste)`,
    guardian_phone: fakePhone(),
    class_group_id: null,
    birth_date: null,
    ...overrides,
  };
}

export interface ImportResult {
  import_id: string;
  results: { line: number; status: 'created' | 'already_registered' | 'error'; code?: string }[];
}

export interface ImportRecord {
  id: string;
  school_id: string;
  kind: string;
  source: string;
  rows_total: number;
  rows_ok: number;
  rows_skipped: number;
  rows_error: number;
  errors: { line: number; code: string }[];
  created_by: string | null;
}

/** Chama o import_students com o token do usuário. */
export function callImportStudents(
  user: TestUser,
  schoolId: string,
  rows: unknown[],
  rejected: unknown[] = [],
  source = 'csv',
) {
  return user.client.rpc('import_students', {
    p_school_id: schoolId,
    p_source: source,
    p_rows: rows,
    p_rejected: rejected,
  });
}

/** Importa e devolve o resultado; falha o teste se a função der erro. */
export async function importStudents(
  user: TestUser,
  schoolId: string,
  rows: unknown[],
  rejected: unknown[] = [],
): Promise<ImportResult> {
  const { data, error } = await callImportStudents(user, schoolId, rows, rejected);
  if (error) throw error;
  return data as ImportResult;
}

/** Lê um registro de importação sem RLS. */
export async function adminGetImport(id: string): Promise<ImportRecord | null> {
  const { data, error } = await admin.from('imports').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  return data as ImportRecord | null;
}

/** Alunos de uma escola com esse nome exato, sem RLS. */
export async function adminStudentsNamed(schoolId: string, name: string): Promise<Student[]> {
  const { data, error } = await admin
    .from('students')
    .select('*')
    .eq('school_id', schoolId)
    .eq('name', name);
  if (error) throw error;
  return data as Student[];
}

/** Hoje no fuso das escolas de teste (America/Sao_Paulo), como `YYYY-MM-DD`. */
export function todayInSaoPaulo(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
}

/** `YYYY-MM-DD` mais `days` dias (negativo volta). */
export function addDays(date: string, days: number): string {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

/** Dia da semana de `YYYY-MM-DD` (0 = domingo), como em class_groups.weekdays. */
export function weekdayOf(date: string): number {
  return new Date(`${date}T12:00:00Z`).getUTCDay();
}

/** Todos os dias da semana: turma com treino todo dia, para testar qualquer data. */
export const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];

/** Põe a data de início das matrículas do aluno no passado (só a service role escolhe). */
export async function adminBackdateEnrollments(
  studentId: string,
  startDate: string,
): Promise<void> {
  const { error } = await admin
    .from('enrollments')
    .update({ start_date: startDate })
    .eq('student_id', studentId);
  if (error) throw error;
}

export type AttendanceStatus = 'present' | 'absent' | 'excused';

export interface Session {
  id: string;
  school_id: string;
  class_group_id: string;
  date: string;
  cancelled: boolean;
  cancel_reason: string | null;
}

export interface AttendanceRow {
  id: string;
  school_id: string;
  session_id: string;
  student_id: string;
  status: AttendanceStatus;
  marked_by: string | null;
  marked_at: string;
}

export interface SaveAttendanceResult {
  session_id: string;
  results: { student_id: string; status: 'saved' | 'error'; code?: string }[];
}

/** Chama o save_attendance com o token do usuário. */
export function callSaveAttendance(
  user: TestUser,
  classGroupId: string,
  date: string,
  entries: unknown,
) {
  return user.client.rpc('save_attendance', {
    p_class_group_id: classGroupId,
    p_date: date,
    p_entries: entries,
  });
}

/** Salva a chamada e devolve o resultado; falha o teste se a função der erro. */
export async function saveAttendance(
  user: TestUser,
  classGroupId: string,
  date: string,
  entries: { student_id: string; status: AttendanceStatus }[],
): Promise<SaveAttendanceResult> {
  const { data, error } = await callSaveAttendance(user, classGroupId, date, entries);
  if (error) throw error;
  return data as SaveAttendanceResult;
}

/** Chama o cancel_session com o token do usuário. */
export function callCancelSession(
  user: TestUser,
  classGroupId: string,
  date: string,
  reason: string | null = 'Chuva (teste)',
) {
  return user.client.rpc('cancel_session', {
    p_class_group_id: classGroupId,
    p_date: date,
    p_reason: reason,
  });
}

/** Treino da turma no dia, sem RLS. */
export async function adminGetSession(classGroupId: string, date: string): Promise<Session | null> {
  const { data, error } = await admin
    .from('sessions')
    .select('*')
    .eq('class_group_id', classGroupId)
    .eq('date', date)
    .maybeSingle();
  if (error) throw error;
  return data as Session | null;
}

/** Presenças de um treino sem RLS. */
export async function adminGetAttendance(sessionId: string): Promise<AttendanceRow[]> {
  const { data, error } = await admin.from('attendance').select('*').eq('session_id', sessionId);
  if (error) throw error;
  return data as AttendanceRow[];
}

// ---------------------------------------------------------------------------
// Mensalidades e cobranças (tarefa 9)
// ---------------------------------------------------------------------------

export type DiscountReason = 'sibling' | 'scholarship' | 'other';

export interface TuitionPlan {
  id: string;
  school_id: string;
  student_id: string;
  start_month: string;
  amount_cents: number;
  due_day: number;
  discount_percent: number;
  discount_reason: DiscountReason | null;
}

export type InvoiceStatus = 'pending' | 'overdue' | 'paid' | 'paid_manual' | 'cancelled';

export interface Invoice {
  id: string;
  school_id: string;
  student_id: string;
  guardian_id: string;
  tuition_plan_id: string;
  reference_month: string;
  amount_cents: number;
  due_date: string;
  status: InvoiceStatus;
  paid_at: string | null;
  paid_amount_cents: number | null;
  method: 'pix_automatic' | 'pix' | 'manual' | null;
  // Tarefa 10.
  closed_by: string | null;
  cancelled_at: string | null;
  reopened_at: string | null;
  reopened_by: string | null;
}

/** Lê uma cobrança sem RLS. */
export async function adminGetInvoice(id: string): Promise<Invoice> {
  const { data, error } = await admin.from('invoices').select('*').eq('id', id).single();
  if (error) throw error;
  return data as Invoice;
}

/** Último dia do mês `YYYY-MM-01`. */
export function lastDayOf(month: string): string {
  return addDays(addMonths(month, 1), -1);
}

/** Código do Postgres para violação de unicidade. */
export const UNIQUE_VIOLATION = '23505';

/** Código do Postgres para coluna obrigatória nula. */
export const NOT_NULL_VIOLATION = '23502';

/** Primeiro dia do mês de `YYYY-MM-DD`. */
export function monthOf(date: string): string {
  return `${date.slice(0, 7)}-01`;
}

/** `YYYY-MM-01` mais `months` meses (negativo volta). */
export function addMonths(month: string, months: number): string {
  const [year, m] = month.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(year, m - 1 + months, 1)).toISOString().slice(0, 10);
}

/** Mês de hoje no fuso das escolas de teste. */
export function currentMonth(): string {
  return monthOf(todayInSaoPaulo());
}

export interface SetTuitionArgs {
  amountCents: number;
  dueDay: number;
  discountPercent?: number;
  discountReason?: DiscountReason | null;
  startMonth?: string | null;
}

export function callSetTuitionPlan(user: TestUser, studentId: string, args: SetTuitionArgs) {
  return user.client.rpc('set_tuition_plan', {
    p_student_id: studentId,
    p_amount_cents: args.amountCents,
    p_due_day: args.dueDay,
    p_discount_percent: args.discountPercent ?? 0,
    p_discount_reason: args.discountReason ?? null,
    p_start_month: args.startMonth ?? null,
  });
}

export async function setTuitionPlan(
  user: TestUser,
  studentId: string,
  args: SetTuitionArgs,
): Promise<TuitionPlan> {
  const { data, error } = await callSetTuitionPlan(user, studentId, args);
  if (error) throw error;
  return data as TuitionPlan;
}

/** Versão de mensalidade gravada direto pela service role (ex.: começando no mês passado). */
export async function adminInsertPlan(
  student: Student,
  overrides: Partial<TuitionPlan> & { start_month: string },
): Promise<TuitionPlan> {
  const { data, error } = await admin
    .from('tuition_plans')
    .insert({
      school_id: student.school_id,
      student_id: student.id,
      amount_cents: 15000,
      due_day: 10,
      ...overrides,
    })
    .select('*')
    .single();
  if (error) throw error;
  return data as TuitionPlan;
}

/** Versões de um aluno sem RLS, por mês de início. */
export async function adminGetPlans(studentId: string): Promise<TuitionPlan[]> {
  const { data, error } = await admin
    .from('tuition_plans')
    .select('*')
    .eq('student_id', studentId)
    .order('start_month');
  if (error) throw error;
  return data as TuitionPlan[];
}

/** Linha de cobrança válida para a versão `plan` no mês dela; `overrides` troca o resto. */
export function invoiceRow(
  student: Student,
  plan: TuitionPlan,
  overrides: Record<string, unknown> = {},
) {
  const month = (overrides.reference_month as string | undefined) ?? plan.start_month;
  return {
    school_id: student.school_id,
    student_id: student.id,
    guardian_id: student.guardian_id,
    tuition_plan_id: plan.id,
    reference_month: month,
    amount_cents: Math.floor((plan.amount_cents * (100 - plan.discount_percent) + 50) / 100),
    due_date: `${month.slice(0, 8)}${String(Math.min(plan.due_day, 28)).padStart(2, '0')}`,
    ...overrides,
  };
}

export function adminCallInsertInvoice(row: Record<string, unknown>) {
  return admin.from('invoices').insert(row).select('*').single();
}

export async function adminInsertInvoice(row: Record<string, unknown>): Promise<Invoice> {
  const { data, error } = await adminCallInsertInvoice(row);
  if (error) throw error;
  return data as Invoice;
}

/** Cobranças de um aluno sem RLS. */
export async function adminGetInvoices(studentId: string): Promise<Invoice[]> {
  const { data, error } = await admin
    .from('invoices')
    .select('*')
    .eq('student_id', studentId)
    .order('reference_month');
  if (error) throw error;
  return data as Invoice[];
}

export interface TuitionImportRow {
  line: number;
  name: string;
  guardian_phone: string;
  amount_cents: number;
}

export function callImportTuition(
  user: TestUser,
  schoolId: string,
  rows: TuitionImportRow[],
  options: {
    source?: string;
    rejected?: { line: number; code: string }[];
    dueDay?: number | null;
    startMonth?: string | null;
  } = {},
) {
  return user.client.rpc('import_tuition_plans', {
    p_school_id: schoolId,
    p_source: options.source ?? 'xlsx',
    p_rows: rows,
    p_rejected: options.rejected ?? [],
    p_due_day: options.dueDay ?? null,
    p_start_month: options.startMonth ?? null,
  });
}

/**
 * Consentimento do responsável pelo caminho da página (tarefa 17, bloco 5): emite um link com a
 * service role e chama guardian_page_consent com a versão atual dos termos. `whatsapp`: true
 * autoriza o WhatsApp automático, false para, ausente não mexe.
 */
export async function giveGuardianConsent(
  guardianId: string,
  options: { whatsapp?: boolean } = {},
): Promise<void> {
  const link = await admin
    .rpc('issue_guardian_link', { p_guardian_id: guardianId })
    .single<{ token: string }>();
  if (link.error) throw link.error;
  const version = await admin.rpc('guardian_terms_version');
  if (version.error) throw version.error;
  const { error } = await admin.rpc('guardian_page_consent', {
    p_token: link.data.token,
    p_terms_version: version.data as string,
    p_whatsapp: options.whatsapp ?? null,
  });
  if (error) throw error;
}

/**
 * Aceite dos termos e WhatsApp autorizado para todos os responsáveis da escola que ainda não
 * autorizaram (pelo caminho da página, de 25 em 25). Os testes das tarefas 14 e 16 esperam o
 * envio pelo WhatsApp: desde a tarefa 17 ele só sai com consentimento.
 */
export async function consentGuardians(schoolId: string): Promise<void> {
  const guardians = await admin.from('guardians').select('id').eq('school_id', schoolId);
  if (guardians.error) throw guardians.error;
  const consented = await admin
    .from('consents')
    .select('guardian_id')
    .eq('school_id', schoolId)
    .eq('kind', 'whatsapp_messages')
    .eq('granted', true);
  if (consented.error) throw consented.error;
  const done = new Set((consented.data as { guardian_id: string }[]).map((r) => r.guardian_id));
  const missing = (guardians.data as { id: string }[])
    .map((g) => g.id)
    .filter((id) => !done.has(id));
  for (let i = 0; i < missing.length; i += 25) {
    await Promise.all(
      missing.slice(i, i + 25).map((id) => giveGuardianConsent(id, { whatsapp: true })),
    );
  }
}
