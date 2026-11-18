import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CHECK_VIOLATION,
  addMember,
  admin,
  anonClient,
  cleanup,
  createClassGroup,
  createSchool,
  createStudent,
  createTestUser,
  type School,
  type TestUser,
} from './helpers';

// Tarefa 17, bloco 4: escudo da escola no Storage (bucket school-logos), o check de logo_path e
// o caminho do escudo na guardian_page_access. Contra o Storage do projeto de dev.
// A: owner da escola A. B: owner da escola B. C: coach de A. E: admin de A.

const BUCKET = 'school-logos';
let userA: TestUser;
let userB: TestUser;
let userC: TestUser;
let userE: TestUser;
let schoolA: School;
let schoolB: School;
const schoolIds: string[] = [];
const uploaded: string[] = [];

// Menor PNG válido (1×1). O Storage confere o tipo pelo cabeçalho do envio.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

function pathIn(schoolId: string, ext = 'png'): string {
  return `${schoolId}/${randomUUID()}.${ext}`;
}

async function upload(
  client: SupabaseClient,
  path: string,
  body: Buffer = PNG,
  contentType = 'image/png',
) {
  const result = await client.storage.from(BUCKET).upload(path, body, { contentType });
  if (!result.error) uploaded.push(path);
  return result;
}

async function exists(path: string): Promise<boolean> {
  const [folder, file] = path.split('/');
  const { data, error } = await admin.storage.from(BUCKET).list(folder, { search: file });
  if (error) throw error;
  return (data ?? []).some((item) => item.name === file);
}

beforeAll(async () => {
  [userA, userB, userC, userE] = await Promise.all([
    createTestUser('logo-a'),
    createTestUser('logo-b'),
    createTestUser('logo-c'),
    createTestUser('logo-e'),
  ]);
  schoolA = await createSchool(userA, 'Escola A escudo (teste)');
  schoolIds.push(schoolA.id);
  schoolB = await createSchool(userB, 'Escola B escudo (teste)');
  schoolIds.push(schoolB.id);
  await addMember(userA, schoolA.id, userC, 'coach');
  await addMember(userA, schoolA.id, userE, 'admin');
});

afterAll(async () => {
  if (uploaded.length > 0) await admin.storage.from(BUCKET).remove(uploaded);
  await cleanup(schoolIds);
});

describe('bucket school-logos', () => {
  it('privado, até 1 MB, só PNG, JPEG e WebP', async () => {
    const { data, error } = await admin.storage.getBucket(BUCKET);
    if (error) throw error;
    expect(data.public).toBe(false);
    expect(data.file_size_limit).toBe(1048576);
    expect([...(data.allowed_mime_types ?? [])].sort()).toEqual([
      'image/jpeg',
      'image/png',
      'image/webp',
    ]);
  });
});

describe('gravar', () => {
  it('o owner grava na pasta da escola dele', async () => {
    const path = pathIn(schoolA.id);
    const { error } = await upload(userA.client, path);
    expect(error).toBeNull();
    expect(await exists(path)).toBe(true);
  });

  it('admin e treinador da escola não gravam', async () => {
    for (const user of [userE, userC]) {
      const path = pathIn(schoolA.id);
      const { error } = await upload(user.client, path);
      expect(error).not.toBeNull();
      expect(await exists(path)).toBe(false);
    }
  });

  it('o owner de outra escola não grava na pasta de A, e sem login ninguém grava', async () => {
    for (const client of [userB.client, anonClient()]) {
      const path = pathIn(schoolA.id);
      const { error } = await upload(client, path);
      expect(error).not.toBeNull();
      expect(await exists(path)).toBe(false);
    }
  });

  it('caminho fora do formato não entra', async () => {
    const bad = [
      `${randomUUID()}.png`,
      `${schoolA.id}/logo.png`,
      `${schoolA.id}/${randomUUID()}.gif`,
      `${schoolA.id}/sub/${randomUUID()}.png`,
      `${schoolA.id.toUpperCase()}/${randomUUID()}.png`,
    ];
    for (const path of bad) {
      const { error } = await upload(userA.client, path);
      expect(error, path).not.toBeNull();
    }
  });

  it('tipo que não é imagem aceita (HTML, SVG) e arquivo acima de 1 MB são recusados', async () => {
    const html = await upload(
      userA.client,
      pathIn(schoolA.id),
      Buffer.from('<script>alert(1)</script>'),
      'text/html',
    );
    expect(html.error).not.toBeNull();
    const svg = await upload(
      userA.client,
      pathIn(schoolA.id),
      Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
      'image/svg+xml',
    );
    expect(svg.error).not.toBeNull();
    const big = await upload(userA.client, pathIn(schoolA.id), Buffer.alloc(1048577, 1));
    expect(big.error).not.toBeNull();
  });
});

describe('ler, trocar e apagar', () => {
  let path: string;

  beforeAll(async () => {
    path = pathIn(schoolA.id);
    const { error } = await upload(userA.client, path);
    if (error) throw error;
  });

  it('qualquer membro de A lê; o owner de B e quem não tem login, não', async () => {
    for (const user of [userA, userC, userE]) {
      const { data, error } = await user.client.storage.from(BUCKET).download(path);
      expect(error).toBeNull();
      expect(data!.size).toBe(PNG.length);
    }
    for (const client of [userB.client, anonClient()]) {
      const { data } = await client.storage.from(BUCKET).download(path);
      expect(data).toBeNull();
    }
  });

  it('só o owner troca (upsert) e apaga', async () => {
    for (const user of [userC, userE, userB]) {
      const replace = await user.client.storage
        .from(BUCKET)
        .upload(path, PNG, { contentType: 'image/png', upsert: true });
      expect(replace.error).not.toBeNull();
      await user.client.storage.from(BUCKET).remove([path]);
      expect(await exists(path)).toBe(true);
    }
    const { error } = await userA.client.storage.from(BUCKET).remove([path]);
    expect(error).toBeNull();
    expect(await exists(path)).toBe(false);
  });
});

describe('schools.logo_path', () => {
  async function setLogo(user: TestUser, schoolId: string, logoPath: string | null) {
    return user.client.from('schools').update({ logo_path: logoPath }).eq('id', schoolId);
  }

  it('o owner aponta para a pasta da escola dele e pode tirar', async () => {
    const path = pathIn(schoolA.id, 'jpg');
    expect((await setLogo(userA, schoolA.id, path)).error).toBeNull();
    expect((await setLogo(userA, schoolA.id, null)).error).toBeNull();
  });

  it('caminho de outra escola ou fora do formato: 23514', async () => {
    for (const path of [pathIn(schoolB.id), 'qualquer-coisa', `${schoolA.id}/logo.png`, '']) {
      const { error } = await setLogo(userA, schoolA.id, path);
      expect(error?.code, path).toBe(CHECK_VIOLATION);
    }
  });

  it('school_logo_school_id: só o formato exato', async () => {
    const id = randomUUID();
    const cases: [string, string | null][] = [
      [`${schoolA.id}/${id}.png`, schoolA.id],
      [`${schoolA.id}/${id}.jpg`, schoolA.id],
      [`${schoolA.id}/${id}.webp`, schoolA.id],
      [`${schoolA.id}/${id}.jpeg`, null],
      [`${schoolA.id}/${id}.png.html`, null],
      [`../${schoolA.id}/${id}.png`, null],
      [`${schoolA.id}/${id}`, null],
    ];
    for (const [name, expected] of cases) {
      const { data, error } = await admin.rpc('school_logo_school_id', { p_name: name });
      if (error) throw error;
      expect(data, name).toBe(expected);
    }
  });
});

describe('guardian_page_access com o escudo', () => {
  it('devolve o caminho do escudo só da escola do link', async () => {
    const group = await createClassGroup(userA, schoolA.id);
    const student = await createStudent(userA, schoolA.id, group.id, {
      p_name: 'Aluno Escudo (teste)',
      p_guardian_name: 'Responsável Escudo (teste)',
    });
    const pathA = pathIn(schoolA.id, 'webp');
    const pathB = pathIn(schoolB.id, 'webp');
    expect(
      (await userA.client.from('schools').update({ logo_path: pathA }).eq('id', schoolA.id)).error,
    ).toBeNull();
    expect(
      (await userB.client.from('schools').update({ logo_path: pathB }).eq('id', schoolB.id)).error,
    ).toBeNull();

    const { data: link, error } = await admin
      .rpc('issue_guardian_link', { p_guardian_id: student.guardian_id })
      .single<{ token: string }>();
    if (error) throw error;
    const { data: page, error: pageError } = await admin.rpc('guardian_page_access', {
      p_token: link.token,
    });
    if (pageError) throw pageError;
    const school = (page as { school: Record<string, unknown> }).school;
    expect(Object.keys(school).sort()).toEqual(['brandColor', 'logoPath', 'name', 'timezone']);
    expect(school.logoPath).toBe(pathA);
    expect(JSON.stringify(page)).not.toContain(schoolB.id);
  });
});
