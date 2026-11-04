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
}

export async function createSchool(user: TestUser, name: string): Promise<School> {
  const { data, error } = await user.client.rpc('create_school', {
    p_name: name,
    p_phone: '+5512900000099',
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
