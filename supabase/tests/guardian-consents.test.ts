import type { SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  GUARDIAN_TERMS_VERSION,
  GUARDIAN_WHATSAPP_CONSENT_VERSION,
} from '../../packages/shared/src/guardianTerms';
import {
  PERMISSION_DENIED,
  addMember,
  admin,
  anonClient,
  cleanup,
  createClassGroup,
  createSchool,
  createStudent,
  createTestUser,
  type School,
  type Student,
  type TestUser,
} from './helpers';

// Tarefa 17, bloco 5: consentimento do responsável (consents, guardian_page_consent) e a
// página só depois do aceite dos termos.
// A: owner da escola A. B: owner da escola B. C: coach de A. E: admin de A.

let userA: TestUser;
let userB: TestUser;
let userC: TestUser;
let userE: TestUser;
let schoolA: School;
let schoolB: School;
const schoolIds: string[] = [];

async function newGuardian(name: string, school = schoolA, owner = userA): Promise<Student> {
  const group = await createClassGroup(owner, school.id);
  return createStudent(owner, school.id, group.id, {
    p_name: `Aluno ${name} Souza`,
    p_guardian_name: `Responsável ${name}`,
  });
}

async function linkFor(guardianId: string): Promise<string> {
  const { data, error } = await admin
    .rpc('issue_guardian_link', { p_guardian_id: guardianId })
    .single<{ token: string }>();
  if (error) throw error;
  return data.token;
}

function consent(token: string, termsVersion: string | null, whatsapp: boolean | null) {
  return admin.rpc('guardian_page_consent', {
    p_token: token,
    p_terms_version: termsVersion,
    p_whatsapp: whatsapp,
  });
}

async function rowsOf(guardianId: string) {
  const { data, error } = await admin
    .from('consents')
    .select('*')
    .eq('guardian_id', guardianId)
    .order('created_at')
    .order('kind');
  if (error) throw error;
  return data as {
    kind: string;
    version: string;
    granted: boolean;
    source: string;
    school_id: string;
  }[];
}

async function header(token: string) {
  const { data, error } = await admin.rpc('guardian_page_access', { p_token: token });
  if (error) throw error;
  return data as {
    children: unknown[];
    consent: {
      termsVersion: string;
      termsAccepted: boolean;
      whatsappVersion: string;
      whatsappAllowed: boolean;
    };
  };
}

beforeAll(async () => {
  [userA, userB, userC, userE] = await Promise.all([
    createTestUser('cons-a'),
    createTestUser('cons-b'),
    createTestUser('cons-c'),
    createTestUser('cons-e'),
  ]);
  schoolA = await createSchool(userA, 'Escola A consentimento (teste)');
  schoolIds.push(schoolA.id);
  schoolB = await createSchool(userB, 'Escola B consentimento (teste)');
  schoolIds.push(schoolB.id);
  await addMember(userA, schoolA.id, userC, 'coach');
  await addMember(userA, schoolA.id, userE, 'admin');
});

afterAll(async () => {
  await cleanup(schoolIds);
});

describe('versões dos textos', () => {
  it('são as mesmas do shared', async () => {
    const terms = await admin.rpc('guardian_terms_version');
    const whatsapp = await admin.rpc('guardian_whatsapp_consent_version');
    expect(terms.data).toBe(GUARDIAN_TERMS_VERSION);
    expect(whatsapp.data).toBe(GUARDIAN_WHATSAPP_CONSENT_VERSION);
  });
});

describe('antes do aceite', () => {
  it('o cabeçalho vem sem filhos e com o estado; as outras leituras dão null', async () => {
    const student = await newGuardian('Antes');
    const token = await linkFor(student.guardian_id);
    const page = await header(token);
    expect(page.children).toEqual([]);
    expect(page.consent).toEqual({
      termsVersion: GUARDIAN_TERMS_VERSION,
      termsAccepted: false,
      whatsappVersion: GUARDIAN_WHATSAPP_CONSENT_VERSION,
      whatsappAllowed: false,
    });
    for (const fn of [
      'guardian_page_invoices',
      'guardian_page_attendance',
      'guardian_page_announcements',
    ]) {
      const { data, error } = await admin.rpc(fn, { p_token: token });
      expect(error).toBeNull();
      expect(data, fn).toBeNull();
    }
  });

  it('WhatsApp sem aceitar os termos é recusado e nada é gravado', async () => {
    const student = await newGuardian('SoWhats');
    const { error } = await consent(await linkFor(student.guardian_id), null, true);
    expect(error?.hint).toBe('terms_not_accepted');
    expect(await rowsOf(student.guardian_id)).toEqual([]);
  });
});

describe('aceite', () => {
  it('abre a página; grava uma linha com versão, data e origem, sem IP', async () => {
    const student = await newGuardian('Aceita');
    const token = await linkFor(student.guardian_id);
    const { data, error } = await consent(token, GUARDIAN_TERMS_VERSION, null);
    if (error) throw error;
    expect(data).toEqual({ termsAccepted: true, whatsappAllowed: false });

    const rows = await rowsOf(student.guardian_id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      kind: 'terms_privacy',
      version: GUARDIAN_TERMS_VERSION,
      granted: true,
      source: 'guardian_page',
      school_id: schoolA.id,
    });
    expect(Object.keys(rows[0]!).sort()).toEqual([
      'created_at',
      'granted',
      'guardian_id',
      'id',
      'kind',
      'school_id',
      'source',
      'version',
    ]);

    const page = await header(token);
    expect(page.children).toHaveLength(1);
    expect(page.consent.termsAccepted).toBe(true);
    const invoices = await admin.rpc('guardian_page_invoices', { p_token: token });
    expect(invoices.data).not.toBeNull();
  });

  it('versão antiga dos termos é recusada', async () => {
    const student = await newGuardian('Velha');
    const { error } = await consent(
      await linkFor(student.guardian_id),
      'rascunho-2000-01-01',
      null,
    );
    expect(error?.hint).toBe('terms_version_outdated');
    expect(await rowsOf(student.guardian_id)).toEqual([]);
  });

  it('aceitar de novo, ou duas vezes ao mesmo tempo, não grava outra linha', async () => {
    const student = await newGuardian('Duas');
    const token = await linkFor(student.guardian_id);
    const results = await Promise.all([
      consent(token, GUARDIAN_TERMS_VERSION, null),
      consent(token, GUARDIAN_TERMS_VERSION, null),
      consent(token, GUARDIAN_TERMS_VERSION, true),
    ]);
    for (const result of results) expect(result.error).toBeNull();
    await consent(token, GUARDIAN_TERMS_VERSION, true);
    const rows = await rowsOf(student.guardian_id);
    expect(rows.filter((row) => row.kind === 'terms_privacy')).toHaveLength(1);
    expect(rows.filter((row) => row.kind === 'whatsapp_messages')).toHaveLength(1);
  });

  it('link que não vale: null', async () => {
    const { data, error } = await consent('x'.repeat(43), GUARDIAN_TERMS_VERSION, true);
    expect(error).toBeNull();
    expect(data).toBeNull();
  });
});

describe('WhatsApp', () => {
  it('autorizar, parar e autorizar de novo deixa o histórico; vale a última decisão', async () => {
    const student = await newGuardian('Historico');
    const token = await linkFor(student.guardian_id);
    await consent(token, GUARDIAN_TERMS_VERSION, true);
    expect((await header(token)).consent.whatsappAllowed).toBe(true);
    const stop = await consent(token, null, false);
    expect(stop.data).toEqual({ termsAccepted: true, whatsappAllowed: false });
    expect((await header(token)).consent.whatsappAllowed).toBe(false);
    await consent(token, null, true);
    const rows = (await rowsOf(student.guardian_id)).filter(
      (row) => row.kind === 'whatsapp_messages',
    );
    expect(rows.map((row) => row.granted)).toEqual([true, false, true]);
    for (const row of rows) expect(row.version).toBe(GUARDIAN_WHATSAPP_CONSENT_VERSION);
  });
});

describe('consents pelo app', () => {
  let guardianA: string;
  let guardianB: string;

  beforeAll(async () => {
    const a = await newGuardian('LeituraA');
    const b = await newGuardian('LeituraB', schoolB, userB);
    guardianA = a.guardian_id;
    guardianB = b.guardian_id;
    await consent(await linkFor(guardianA), GUARDIAN_TERMS_VERSION, true);
    await consent(await linkFor(guardianB), GUARDIAN_TERMS_VERSION, true);
  });

  it('dono e admin leem só os da escola deles', async () => {
    for (const user of [userA, userE]) {
      const { data, error } = await user.client.from('consents').select('guardian_id, kind');
      expect(error).toBeNull();
      const ids = (data as { guardian_id: string }[]).map((row) => row.guardian_id);
      expect(ids).toContain(guardianA);
      expect(ids).not.toContain(guardianB);
    }
  });

  it('treinador e quem não tem login não leem nada', async () => {
    const coach = await userC.client.from('consents').select('id');
    expect(coach.data ?? []).toEqual([]);
    const anon = await anonClient().from('consents').select('id');
    expect(anon.error?.code ?? (anon.data ?? []).length).toBe(anon.error ? PERMISSION_DENIED : 0);
  });

  it('ninguém do app grava, muda ou apaga', async () => {
    const insert = await userA.client.from('consents').insert({
      school_id: schoolA.id,
      guardian_id: guardianA,
      kind: 'whatsapp_messages',
      version: GUARDIAN_WHATSAPP_CONSENT_VERSION,
      granted: false,
    });
    expect(insert.error?.code).toBe(PERMISSION_DENIED);
    const update = await userA.client
      .from('consents')
      .update({ granted: false })
      .eq('guardian_id', guardianA);
    expect(update.error?.code).toBe(PERMISSION_DENIED);
    const remove = await userA.client.from('consents').delete().eq('guardian_id', guardianA);
    expect(remove.error?.code).toBe(PERMISSION_DENIED);
    expect((await rowsOf(guardianA)).length).toBeGreaterThanOrEqual(2);
  });

  it('as funções novas: 42501 para authenticated e anon', async () => {
    const token = await linkFor(guardianA);
    const calls: [string, Record<string, unknown>][] = [
      ['guardian_page_consent', { p_token: token, p_terms_version: null, p_whatsapp: true }],
      ['guardian_link_resolve_open', { p_token: token }],
      ['guardian_terms_accepted', { p_guardian_id: guardianA }],
      ['guardian_whatsapp_allowed', { p_guardian_id: guardianA }],
      ['guardian_terms_version', {}],
      ['guardian_whatsapp_consent_version', {}],
    ];
    // Todas as funções nos dois clientes (usuário logado e sem login, os dois com a chave
    // publishable; nunca a service role), sem parar na primeira: o resultado de cada uma fica
    // na lista e a falha mostra todas as que não deram 42501.
    const clients: [string, SupabaseClient][] = [
      ['authenticated', userA.client],
      ['anon', anonClient()],
    ];
    const results: {
      role: string;
      fn: string;
      status: number;
      code: string | null;
      data: unknown;
    }[] = [];
    for (const [role, client] of clients) {
      for (const [fn, args] of calls) {
        const { data, error, status } = await client.rpc(fn, args);
        results.push({ role, fn, status, code: error?.code ?? null, data: data ?? null });
      }
    }
    console.info(
      results
        .map(
          (r) =>
            `${r.code === PERMISSION_DENIED ? 'ok ' : 'FALHOU'} ${r.role} ${r.fn}: status ${r.status}, code ${r.code}, data ${JSON.stringify(r.data)}`,
        )
        .join('\n'),
    );
    expect(results.filter((r) => r.code !== PERMISSION_DENIED)).toEqual([]);
  });
});
