import { Writable } from 'node:stream';
import type { SupabaseClient } from '@supabase/supabase-js';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { fakeAuth, VALID_TOKEN } from './fakeAuth';

const SCHOOL = '99999999-9999-4999-8999-999999999999';
const GROUP = '11111111-1111-4111-8111-111111111111';
const auth = { authorization: `Bearer ${VALID_TOKEN}` };

// Dados fictícios, que não podem aparecer em log.
const NAME = 'Fulana Fictícia';
const PHONE = '+5512991234567';
const PHONE_DIGITS = '12991234567';

const row = {
  line: 2,
  name: NAME,
  guardianName: 'Rita Fictícia',
  guardianPhone: PHONE,
  classGroupId: GROUP,
  birthDate: '2016-05-10',
};
const body = {
  schoolId: SCHOOL,
  source: 'csv',
  rows: [row],
  rejected: [{ line: 3, code: 'phone_missing' }],
};

interface RpcResult {
  data: unknown;
  error: { code?: string; hint?: string; message?: string; details?: string } | null;
}

const apps: ReturnType<typeof buildApp>[] = [];
afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

function setup(result: RpcResult) {
  const calls: { fn: string; args: unknown }[] = [];
  const client = {
    rpc: async (fn: string, args: unknown) => {
      calls.push({ fn, args });
      return result;
    },
  } as unknown as Partial<SupabaseClient>;
  const fake = fakeAuth(client);
  const logs: string[] = [];
  const stream = new Writable({
    write(chunk, _encoding, done) {
      logs.push(String(chunk));
      done();
    },
  });
  const app = buildApp({
    auth: fake,
    corsOrigins: ['http://localhost:8081'],
    logger: { level: 'trace', stream },
  });
  apps.push(app);
  return { app, calls, logs, fake };
}

const OK: RpcResult = {
  data: { import_id: 'imp-1', results: [{ line: 2, status: 'created' }] },
  error: null,
};

function post(app: ReturnType<typeof buildApp>, payload: unknown, headers = auth) {
  return app.inject({
    method: 'POST',
    url: '/imports/students',
    headers,
    payload: payload as object,
  });
}

describe('POST /imports/students', () => {
  it('recusa sem token (401) e não chama o banco', async () => {
    const { app, calls } = setup(OK);
    const response = await app.inject({ method: 'POST', url: '/imports/students', payload: body });
    expect(response.statusCode).toBe(401);
    expect(calls).toEqual([]);
  });

  it('chama o import_students com o token do usuário e devolve o resultado por linha', async () => {
    const { app, calls, fake } = setup(OK);
    const response = await post(app, body);
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      importId: 'imp-1',
      results: [{ line: 2, status: 'created' }],
    });
    expect(fake.clientTokens).toEqual([VALID_TOKEN]);
    expect(calls).toEqual([
      {
        fn: 'import_students',
        args: {
          p_school_id: SCHOOL,
          p_source: 'csv',
          p_rows: [
            {
              line: 2,
              name: NAME,
              guardian_name: 'Rita Fictícia',
              guardian_phone: PHONE,
              class_group_id: GROUP,
              birth_date: '2016-05-10',
            },
          ],
          p_rejected: [{ line: 3, code: 'phone_missing' }],
        },
      },
    ]);
  });

  it.each([
    ['nome com número', { rows: [{ ...row, name: 'Fulana 2' }] }],
    ['telefone fora do E.164', { rows: [{ ...row, guardianPhone: PHONE_DIGITS }] }],
    ['CPF a mais', { rows: [{ ...row, document: '52998224725' }] }],
    ['501 linhas', { rows: Array.from({ length: 501 }, (_, i) => ({ ...row, line: i + 2 })) }],
    ['sem linhas', { rows: [], rejected: [] }],
  ])('recusa %s (400) sem chamar o banco', async (_label, change) => {
    const { app, calls } = setup(OK);
    const response = await post(app, { ...body, ...change });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'invalid_request' });
    expect(calls).toEqual([]);
  });

  it.each([
    [{ code: '42501' }, 403, 'forbidden'],
    [{ code: '22023', hint: 'import_too_many_rows' }, 400, 'import_too_many_rows'],
    [{ code: '22023', hint: 'import_invalid' }, 400, 'invalid_request'],
    [{ code: 'XX000' }, 500, 'unknown'],
  ])('erro do banco %j → %i %s', async (error, status, code) => {
    const { app } = setup({ data: null, error });
    const response = await post(app, body);
    expect(response.statusCode).toBe(status);
    expect(response.json()).toEqual({ error: code });
  });

  it('o log não leva o corpo nem a message/details do banco', async () => {
    const { app, logs } = setup({
      data: null,
      error: {
        code: '23514',
        message: `new row violates check constraint, Failing row contains (${NAME}, ${PHONE})`,
        details: `Failing row contains (${NAME}, ${PHONE})`,
      },
    });
    await post(app, body);
    await post(app, { ...body, rows: [{ ...row, guardianPhone: `x${PHONE}` }] });
    const all = logs.join('\n');
    expect(all).toContain('import_students_failed');
    expect(all).toContain('import_students_invalid');
    expect(all).not.toContain(NAME);
    expect(all).not.toContain(PHONE_DIGITS);
  });

  it('JSON quebrado: 400 genérico e o log não repete o trecho do corpo', async () => {
    const { app, logs } = setup(OK);
    const response = await app.inject({
      method: 'POST',
      url: '/imports/students',
      headers: { ...auth, 'content-type': 'application/json' },
      payload: `{"rows":[{"name":"${NAME}","guardianPhone":"${PHONE}"`,
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'invalid_request' });
    const all = logs.join('\n');
    expect(all).toContain('request_failed');
    expect(all).not.toContain(NAME);
    expect(all).not.toContain(PHONE_DIGITS);
  });

  it('corpo acima do limite: 413 sem chamar o banco', async () => {
    const { app, calls } = setup(OK);
    const response = await post(app, { ...body, padding: 'x'.repeat(600 * 1024) });
    expect(response.statusCode).toBe(413);
    expect(response.json()).toEqual({ error: 'body_too_large' });
    expect(calls).toEqual([]);
  });
});

describe('CORS', () => {
  it('responde à origem da lista', async () => {
    const { app } = setup(OK);
    const response = await app.inject({
      method: 'OPTIONS',
      url: '/imports/students',
      headers: {
        origin: 'http://localhost:8081',
        'access-control-request-method': 'POST',
        'access-control-request-headers': 'authorization,content-type',
      },
    });
    expect(response.headers['access-control-allow-origin']).toBe('http://localhost:8081');
  });

  it('não responde a outra origem', async () => {
    const { app } = setup(OK);
    const response = await app.inject({
      method: 'OPTIONS',
      url: '/imports/students',
      headers: {
        origin: 'https://site-malicioso.example',
        'access-control-request-method': 'POST',
      },
    });
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('sem lista no .env, nenhuma origem', async () => {
    const app = buildApp({ auth: fakeAuth(), corsOrigins: [] });
    apps.push(app);
    const response = await app.inject({
      method: 'GET',
      url: '/health',
      headers: { origin: 'http://localhost:8081' },
    });
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });
});
