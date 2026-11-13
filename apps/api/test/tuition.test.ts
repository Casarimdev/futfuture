import { Writable } from 'node:stream';
import type { SupabaseClient } from '@supabase/supabase-js';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { fakeAuth, VALID_TOKEN } from './fakeAuth';

const SCHOOL = '99999999-9999-4999-8999-999999999999';
const STUDENT = '11111111-1111-4111-8111-111111111111';
const GROUP = '22222222-2222-4222-8222-222222222222';
const auth = { authorization: `Bearer ${VALID_TOKEN}` };

// Dados fictícios, que não podem aparecer em log.
const NAME = 'Fulana Fictícia';
const PHONE_TYPED = '(12) 99999-0000';
const PHONE_E164 = '+5512999990000';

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

const planBody = {
  amountCents: 15000,
  dueDay: 31,
  discountPercent: 10,
  discountReason: 'sibling',
  startMonth: '2026-11-01',
};

const PLAN_ROW = {
  id: 'plan-1',
  student_id: STUDENT,
  start_month: '2026-11-01',
  amount_cents: 15000,
  due_day: 31,
  discount_percent: 10,
  discount_reason: 'sibling',
};

describe('PUT /students/:id/tuition-plan', () => {
  const put = (
    app: ReturnType<typeof buildApp>,
    payload: unknown,
    url = `/students/${STUDENT}/tuition-plan`,
    headers = auth,
  ) => app.inject({ method: 'PUT', url, headers, payload: payload as object });

  it('recusa sem token (401) e não chama o banco', async () => {
    const { app, calls } = setup({ data: PLAN_ROW, error: null });
    const response = await put(app, planBody, undefined, {} as typeof auth);
    expect(response.statusCode).toBe(401);
    expect(calls).toEqual([]);
  });

  it('chama o set_tuition_plan com o token do usuário e devolve a versão gravada', async () => {
    const { app, calls, fake } = setup({ data: PLAN_ROW, error: null });
    const response = await put(app, planBody);
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      id: 'plan-1',
      studentId: STUDENT,
      startMonth: '2026-11-01',
      amountCents: 15000,
      dueDay: 31,
      discountPercent: 10,
      discountReason: 'sibling',
    });
    expect(fake.clientTokens).toEqual([VALID_TOKEN]);
    expect(calls).toEqual([
      {
        fn: 'set_tuition_plan',
        args: {
          p_student_id: STUDENT,
          p_amount_cents: 15000,
          p_due_day: 31,
          p_discount_percent: 10,
          p_discount_reason: 'sibling',
          p_start_month: '2026-11-01',
        },
      },
    ]);
  });

  it.each([
    ['valor com centavo fracionado', { amountCents: 150.5 }],
    ['valor abaixo do mínimo', { amountCents: 99 }],
    ['dia 32', { dueDay: 32 }],
    ['desconto sem motivo', { discountReason: null }],
    ['mês que não é dia 1', { startMonth: '2026-11-15' }],
    ['campo a mais', { schoolId: SCHOOL }],
  ])('recusa %s (400) sem chamar o banco', async (_label, change) => {
    const { app, calls } = setup({ data: PLAN_ROW, error: null });
    const response = await put(app, { ...planBody, ...change });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'invalid_request' });
    expect(calls).toEqual([]);
  });

  it('id que não é uuid: 400', async () => {
    const { app, calls } = setup({ data: PLAN_ROW, error: null });
    const response = await put(app, planBody, '/students/abc/tuition-plan');
    expect(response.statusCode).toBe(400);
    expect(calls).toEqual([]);
  });

  it.each([
    [{ code: '42501' }, 403, 'forbidden'],
    [{ code: 'P0002', hint: 'student_not_found' }, 404, 'student_not_found'],
    [{ code: 'P0001', hint: 'student_inactive' }, 400, 'student_inactive'],
    [{ code: '22023', hint: 'tuition_start_month_invalid' }, 400, 'tuition_start_month_invalid'],
    [{ code: '22023', hint: 'tuition_amount_invalid' }, 400, 'tuition_amount_invalid'],
    [{ code: 'XX000' }, 500, 'unknown'],
  ])('erro do banco %j → %i %s, com só código e hint no log', async (dbError, status, code) => {
    const { app, logs } = setup({
      data: null,
      error: { ...dbError, message: `detalhe com ${NAME}`, details: PHONE_E164 },
    });
    const response = await put(app, planBody);
    expect(response.statusCode).toBe(status);
    expect(response.json()).toEqual({ error: code });
    const text = logs.join('');
    expect(text).not.toContain(NAME);
    expect(text).not.toContain(PHONE_E164);
  });

  it('o CORS libera o PUT para a origem do app', async () => {
    const { app } = setup({ data: PLAN_ROW, error: null });
    const response = await app.inject({
      method: 'OPTIONS',
      url: `/students/${STUDENT}/tuition-plan`,
      headers: {
        origin: 'http://localhost:8081',
        'access-control-request-method': 'PUT',
      },
    });
    expect(response.headers['access-control-allow-methods']).toContain('PUT');
  });
});

describe('PUT /class-groups/:id/tuition-plan', () => {
  const body = { amountCents: 20000, dueDay: 5, startMonth: '2026-11-01' };

  it('chama o set_class_group_tuition e devolve as contagens', async () => {
    const { app, calls } = setup({
      data: { students: 12, from_current_month: 10, from_next_month: 2 },
      error: null,
    });
    const response = await app.inject({
      method: 'PUT',
      url: `/class-groups/${GROUP}/tuition-plan`,
      headers: auth,
      payload: body,
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ students: 12, fromCurrentMonth: 10, fromNextMonth: 2 });
    expect(calls).toEqual([
      {
        fn: 'set_class_group_tuition',
        args: {
          p_class_group_id: GROUP,
          p_amount_cents: 20000,
          p_due_day: 5,
          p_start_month: '2026-11-01',
        },
      },
    ]);
  });

  it('turma vazia e turma de outra escola', async () => {
    const empty = setup({ data: null, error: { code: 'P0001', hint: 'class_group_empty' } });
    const r1 = await empty.app.inject({
      method: 'PUT',
      url: `/class-groups/${GROUP}/tuition-plan`,
      headers: auth,
      payload: body,
    });
    expect([r1.statusCode, r1.json()]).toEqual([400, { error: 'class_group_empty' }]);

    const other = setup({ data: null, error: { code: 'P0002', hint: 'class_group_not_found' } });
    const r2 = await other.app.inject({
      method: 'PUT',
      url: `/class-groups/${GROUP}/tuition-plan`,
      headers: auth,
      payload: body,
    });
    expect([r2.statusCode, r2.json()]).toEqual([404, { error: 'class_group_not_found' }]);
  });
});

describe('POST /imports/tuition', () => {
  const importBody = {
    schoolId: SCHOOL,
    source: 'xlsx',
    dueDay: 10,
    startMonth: '2026-11-01',
    rows: [{ line: 2, name: NAME, guardianPhone: PHONE_TYPED, amountCents: 15000 }],
    rejected: [{ line: 3, code: 'amount_invalid' }],
  };
  const OK: RpcResult = {
    data: { import_id: 'imp-1', results: [{ line: 2, status: 'updated' }] },
    error: null,
  };
  const post = (app: ReturnType<typeof buildApp>, payload: unknown) =>
    app.inject({
      method: 'POST',
      url: '/imports/tuition',
      headers: auth,
      payload: payload as object,
    });

  it('normaliza "(12) 99999-0000" para E.164 antes do import_tuition_plans', async () => {
    const { app, calls } = setup(OK);
    const response = await post(app, importBody);
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      importId: 'imp-1',
      results: [{ line: 2, status: 'updated' }],
    });
    expect(calls).toEqual([
      {
        fn: 'import_tuition_plans',
        args: {
          p_school_id: SCHOOL,
          p_source: 'xlsx',
          p_rows: [{ line: 2, name: NAME, guardian_phone: PHONE_E164, amount_cents: 15000 }],
          p_rejected: [{ line: 3, code: 'amount_invalid' }],
          p_due_day: 10,
          p_start_month: '2026-11-01',
        },
      },
    ]);
  });

  it.each([
    ['telefone ilegível', { rows: [{ ...importBody.rows[0], guardianPhone: '1234' }] }],
    ['valor em float', { rows: [{ ...importBody.rows[0], amountCents: 150.5 }] }],
    ['lista colada', { source: 'paste' }],
    ['sem linhas', { rows: [], rejected: [] }],
  ])('recusa %s (400), sem nome nem telefone no log', async (_label, change) => {
    const { app, calls, logs } = setup(OK);
    const response = await post(app, { ...importBody, ...change });
    expect(response.statusCode).toBe(400);
    expect(calls).toEqual([]);
    const text = logs.join('');
    expect(text).not.toContain(NAME);
    expect(text).not.toContain('99999-0000');
  });

  it('coach (42501) recebe 403', async () => {
    const { app } = setup({ data: null, error: { code: '42501' } });
    const response = await post(app, importBody);
    expect([response.statusCode, response.json()]).toEqual([403, { error: 'forbidden' }]);
  });
});
