import { createHash, randomBytes } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  EVERY_DAY,
  PERMISSION_DENIED,
  addMember,
  admin,
  anonClient,
  cleanup,
  createClassGroup,
  createSchool,
  createStudent,
  createTestUser,
  fakePhone,
  type School,
  type Student,
  type TestUser,
  consentGuardians,
} from './helpers';

// Tarefa 17, bloco 1: link pessoal do responsável (guardian_links).
// A: owner da escola A. B: owner da escola B. C: coach de A. E: admin de A.
let userA: TestUser;
let userB: TestUser;
let userC: TestUser;
let userE: TestUser;
let schoolA: School;
let schoolB: School;
const schoolIds: string[] = [];

// Dois responsáveis em A (o primeiro com dois filhos, um deles inativo) e um em B.
let ana: Student; // filha do responsável 1, ativa
let bruno: Student; // filho do responsável 1, inativado
let caio: Student; // filho do responsável 2 (A)
let davi: Student; // filho do responsável 3 (B)
let guardian1: string;
let guardian2: string;
let guardian3: string;

const NOT_FOUND = 'P0002';
const PAGE_KEYS = ['children', 'consent', 'expiresAt', 'guardian', 'school'];
// Vencido por datas fixas no passado: o relógio desta máquina não é o do banco.
const EXPIRED = { created_at: '2026-01-01T00:00:00Z', expires_at: '2026-01-02T00:00:00Z' };

interface IssuedLink {
  token: string;
  expires_at: string;
}

function callIssue(client: SupabaseClient, guardianId: string) {
  return client.rpc('issue_guardian_link', { p_guardian_id: guardianId }).single<IssuedLink>();
}

async function issue(client: SupabaseClient, guardianId: string): Promise<IssuedLink> {
  const { data, error } = await callIssue(client, guardianId);
  if (error) throw error;
  return data;
}

async function access(token: unknown) {
  const { data, error } = await admin.rpc('guardian_page_access', { p_token: token });
  if (error) throw error;
  return data as null | {
    school: { name: string; brandColor: string | null; timezone: string };
    guardian: { firstName: string };
    children: { id: string; firstName: string }[];
    expiresAt: string;
  };
}

function sha256Hex(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

/** O bytea vem do PostgREST como "\x<hex>". */
async function adminLinkHashes(guardianId: string): Promise<string[]> {
  const { data, error } = await admin
    .from('guardian_links')
    .select('token_hash')
    .eq('guardian_id', guardianId);
  if (error) throw error;
  return (data as { token_hash: string }[]).map((row) => row.token_hash.replace(/^\\x/, ''));
}

async function adminLinkCount(guardianId: string): Promise<number> {
  const { count, error } = await admin
    .from('guardian_links')
    .select('id', { count: 'exact', head: true })
    .eq('guardian_id', guardianId);
  if (error) throw error;
  return count ?? 0;
}

function randomToken(): string {
  return randomBytes(32).toString('base64url');
}

beforeAll(async () => {
  [userA, userB, userC, userE] = await Promise.all([
    createTestUser('gl-a'),
    createTestUser('gl-b'),
    createTestUser('gl-c'),
    createTestUser('gl-e'),
  ]);
  schoolA = await createSchool(userA, 'Escola A links (teste)');
  schoolIds.push(schoolA.id);
  schoolB = await createSchool(userB, 'Escola B links (teste)');
  schoolIds.push(schoolB.id);
  await addMember(userA, schoolA.id, userC, 'coach');
  await addMember(userA, schoolA.id, userE, 'admin');

  const groupA = await createClassGroup(userA, schoolA.id, { weekdays: EVERY_DAY });
  const groupB = await createClassGroup(userB, schoolB.id, { weekdays: EVERY_DAY });
  const phone1 = fakePhone();
  ana = await createStudent(userA, schoolA.id, groupA.id, {
    p_name: 'Ana Clara Souza',
    p_guardian_name: 'Marta Fictícia Souza',
    p_guardian_phone: phone1,
  });
  bruno = await createStudent(userA, schoolA.id, groupA.id, {
    p_name: 'Bruno Souza',
    p_guardian_name: 'Marta Fictícia Souza',
    p_guardian_phone: phone1,
  });
  caio = await createStudent(userA, schoolA.id, groupA.id, {
    p_name: 'Caio Lima',
    p_guardian_name: 'Paulo Lima',
  });
  davi = await createStudent(userB, schoolB.id, groupB.id, {
    p_name: 'Davi Rocha',
    p_guardian_name: 'Rita Rocha',
  });
  guardian1 = ana.guardian_id;
  guardian2 = caio.guardian_id;
  guardian3 = davi.guardian_id;
  expect(bruno.guardian_id).toBe(guardian1);
  const { error } = await admin.from('students').update({ active: false }).eq('id', bruno.id);
  if (error) throw error;
});

afterAll(async () => {
  await cleanup(schoolIds);
});

describe('issue_guardian_link', () => {
  it('dono e admin emitem; o banco guarda só o sha256 do token', async () => {
    const byOwner = await issue(userA.client, guardian1);
    const byAdmin = await issue(userE.client, guardian1);
    for (const link of [byOwner, byAdmin]) expect(link.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(byOwner.token).not.toBe(byAdmin.token);

    const hashes = await adminLinkHashes(guardian1);
    expect(hashes).toEqual(
      expect.arrayContaining([sha256Hex(byOwner.token), sha256Hex(byAdmin.token)]),
    );
    const { data } = await admin.from('guardian_links').select('*').eq('guardian_id', guardian1);
    expect(JSON.stringify(data)).not.toContain(byOwner.token);
  });

  it('vale 30 dias pelo relógio do banco', async () => {
    const link = await issue(userA.client, guardian1);
    const { data, error } = await admin
      .from('guardian_links')
      .select('created_at, expires_at')
      .eq('token_hash', `\\x${sha256Hex(link.token)}`)
      .single<{ created_at: string; expires_at: string }>();
    if (error) throw error;
    const created = new Date(data.created_at).getTime();
    expect(new Date(link.expires_at).getTime() - created).toBe(30 * 24 * 60 * 60 * 1000);
  });

  it('a service role emite (jobs e webhook)', async () => {
    const link = await issue(admin, guardian3);
    expect(link.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('o treinador recebe 42501', async () => {
    const { error } = await callIssue(userC.client, guardian1);
    expect(error?.code).toBe(PERMISSION_DENIED);
  });

  it('dono de outra escola e id que não existe recebem o mesmo "não encontrado"', async () => {
    const other = await callIssue(userB.client, guardian1);
    const missing = await callIssue(userB.client, '00000000-0000-4000-8000-000000000000');
    expect(other.error?.code).toBe(NOT_FOUND);
    expect(other.error?.hint).toBe('guardian_not_found');
    expect(missing.error?.code).toBe(NOT_FOUND);
    expect(missing.error?.hint).toBe('guardian_not_found');
    expect(other.error?.message).toBe(missing.error?.message);
  });

  it('sem login não executa', async () => {
    const { error } = await callIssue(anonClient(), guardian1);
    expect(error?.code).toBe(PERMISSION_DENIED);
  });

  it('mantém no máximo 50 links por responsável e apaga os vencidos', async () => {
    const first = await issue(userA.client, guardian2);
    const expired = await issue(userA.client, guardian2);
    const { error } = await admin
      .from('guardian_links')
      .update({
        expires_at: EXPIRED.expires_at,
        created_at: EXPIRED.created_at,
      })
      .eq('token_hash', `\\x${sha256Hex(expired.token)}`);
    if (error) throw error;

    for (let i = 0; i < 50; i += 1) await issue(admin, guardian2);
    expect(await adminLinkCount(guardian2)).toBe(50);
    const hashes = await adminLinkHashes(guardian2);
    expect(hashes).not.toContain(sha256Hex(expired.token));
    // O mais antigo saiu para o 51º caber.
    expect(hashes).not.toContain(sha256Hex(first.token));
    expect(await access(first.token)).toBeNull();
  });
});

describe('guardian_links sem acesso pelo app', () => {
  it('ninguém do app lê a tabela', async () => {
    for (const client of [userA.client, anonClient()]) {
      const { data, error } = await client.from('guardian_links').select('id');
      // Sem grant: 42501. (Se um dia tiver grant sem política, ainda viria vazio.)
      expect(error?.code ?? (data ?? []).length).toBe(error ? PERMISSION_DENIED : 0);
    }
  });

  it('as funções internas e a leitura pelo token: 42501 para authenticated e anon', async () => {
    const token = (await issue(userA.client, guardian1)).token;
    for (const client of [userA.client, anonClient()]) {
      const page = await client.rpc('guardian_page_access', { p_token: token });
      const resolve = await client.rpc('guardian_link_resolve', { p_token: token });
      const hash = await client.rpc('guardian_link_token_hash', { p_token: token });
      expect(page.error?.code).toBe(PERMISSION_DENIED);
      expect(resolve.error?.code).toBe(PERMISSION_DENIED);
      expect(hash.error?.code).toBe(PERMISSION_DENIED);
    }
  });
});

describe('guardian_page_access', () => {
  // Os filhos só aparecem depois do aceite dos termos (tarefa 17, bloco 5).
  beforeAll(async () => {
    await consentGuardians(schoolA.id);
    await consentGuardians(schoolB.id);
  });

  it('devolve só o responsável do link, com primeiros nomes e os filhos ativos', async () => {
    const { token } = await issue(userA.client, guardian1);
    const page = await access(token);
    expect(Object.keys(page!).sort()).toEqual(PAGE_KEYS);
    expect(Object.keys(page!.school).sort()).toEqual([
      'brandColor',
      'logoPath',
      'name',
      'timezone',
    ]);
    expect(Object.keys(page!.guardian)).toEqual(['firstName']);
    expect(page!.school.name).toBe('Escola A links (teste)');
    expect(page!.guardian.firstName).toBe('Marta');
    // Bruno está inativo; Caio é de outro responsável.
    expect(page!.children).toEqual([{ id: ana.id, firstName: 'Ana' }]);
    for (const child of page!.children)
      expect(Object.keys(child).sort()).toEqual(['firstName', 'id']);

    const text = JSON.stringify(page);
    for (const forbidden of [
      'Souza',
      'Clara',
      'Fictícia',
      'Caio',
      'Bruno',
      'phone',
      'document',
      'birth',
      'notes',
      'email',
    ]) {
      expect(text).not.toContain(forbidden);
    }
  });

  it('o link de um responsável nunca mostra outro, nem de outra escola', async () => {
    const tokenB = (await issue(userB.client, guardian3)).token;
    const pageB = await access(tokenB);
    expect(pageB!.school.name).toBe('Escola B links (teste)');
    expect(pageB!.children).toEqual([{ id: davi.id, firstName: 'Davi' }]);
    const text = JSON.stringify(pageB);
    for (const id of [ana.id, bruno.id, caio.id, schoolA.id, guardian1, guardian2]) {
      expect(text).not.toContain(id);
    }
  });

  it('errado, vencido, revogado, malformado e nulo devolvem o mesmo null', async () => {
    const expired = await issue(userA.client, guardian1);
    const { error } = await admin
      .from('guardian_links')
      .update({
        expires_at: EXPIRED.expires_at,
        created_at: EXPIRED.created_at,
      })
      .eq('token_hash', `\\x${sha256Hex(expired.token)}`);
    if (error) throw error;

    const valid = await issue(userA.client, guardian1);
    const cases: unknown[] = [
      randomToken(),
      expired.token,
      valid.token.slice(0, 42),
      `${valid.token}x`,
      valid.token.replace(/^./, (c) => (c === 'A' ? 'B' : 'A')),
      "' or 1=1 --",
      '',
      null,
    ];
    for (const token of cases) expect(await access(token)).toBeNull();
    expect(await access(valid.token)).not.toBeNull();
  });
});

describe('revoke_guardian_links', () => {
  it('dono e admin desativam todos os links do responsável', async () => {
    const one = await issue(userA.client, guardian1);
    const two = await issue(userA.client, guardian1);
    const { data, error } = await userE.client.rpc('revoke_guardian_links', {
      p_guardian_id: guardian1,
    });
    if (error) throw error;
    expect(data).toBeGreaterThanOrEqual(2);
    expect(await adminLinkCount(guardian1)).toBe(0);
    expect(await access(one.token)).toBeNull();
    expect(await access(two.token)).toBeNull();
  });

  it('dono de outra escola não revoga (não encontrado) e o link continua valendo', async () => {
    const link = await issue(userA.client, guardian1);
    const other = await userB.client.rpc('revoke_guardian_links', { p_guardian_id: guardian1 });
    expect(other.error?.code).toBe(NOT_FOUND);
    expect(other.error?.hint).toBe('guardian_not_found');
    expect(await access(link.token)).not.toBeNull();
  });

  it('o treinador recebe 42501 e sem login não executa', async () => {
    const coach = await userC.client.rpc('revoke_guardian_links', { p_guardian_id: guardian1 });
    expect(coach.error?.code).toBe(PERMISSION_DENIED);
    const anon = await anonClient().rpc('revoke_guardian_links', { p_guardian_id: guardian1 });
    expect(anon.error?.code).toBe(PERMISSION_DENIED);
  });
});

describe('troca de telefone', () => {
  it('trocar o telefone apaga os links; mudar só o nome, não', async () => {
    const link = await issue(userA.client, guardian2);
    const rename = await userA.client
      .from('guardians')
      .update({ name: 'Paulo Lima Fictício' })
      .eq('id', guardian2);
    expect(rename.error).toBeNull();
    expect(await access(link.token)).not.toBeNull();

    const phone = await userA.client
      .from('guardians')
      .update({ phone: fakePhone() })
      .eq('id', guardian2);
    expect(phone.error).toBeNull();
    expect(await access(link.token)).toBeNull();
    expect(await adminLinkCount(guardian2)).toBe(0);
  });
});
