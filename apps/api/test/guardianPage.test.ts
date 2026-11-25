import { Writable } from 'node:stream';
import type { GuardianPage } from '@futfuture/shared';
import type { SupabaseClient } from '@supabase/supabase-js';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { readGuardianPageUrl, readTrustProxy } from '../src/env';
import { GuardianPageLimiter } from '../src/system/guardianPage/rateLimit';
import type { GuardianPageStore } from '../src/system/guardianPage/store';
import { StoreError } from '../src/system/storeError';
import { supabaseGuardianPageStore } from '../src/system/guardianPage/store';
import { createPaymentLinkFor } from '../src/notifications/paymentLink';
import { fakeAuth, VALID_TOKEN } from './fakeAuth';

const GOOD = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJ0123_-9';
const EXPIRED = 'ZZZZefghijklmnopqrstuvwxyzABCDEFGHIJ0123_-9';
const WRONG = 'YYYYefghijklmnopqrstuvwxyzABCDEFGHIJ0123_-9';
const GUARDIAN = '44444444-4444-4444-8444-444444444444';
const PAGE_URL = 'http://localhost:8081/responsavel';
const auth = { authorization: `Bearer ${VALID_TOKEN}` };

const PAGE: GuardianPage = {
  school: {
    name: 'Escolinha Fictícia',
    brandColor: null,
    timezone: 'America/Sao_Paulo',
    logoUrl: null,
  },
  guardian: { firstName: 'Marta' },
  children: [{ id: '11111111-1111-4111-8111-111111111111', firstName: 'Ana' }],
  expiresAt: '2026-12-17T13:00:00Z',
  consent: {
    termsVersion: 'rascunho-2026-11-17',
    termsAccepted: true,
    whatsappVersion: 'rascunho-2026-11-17',
    whatsappAllowed: false,
  },
  invoices: {
    today: '2026-11-17',
    open: [
      {
        id: '33333333-3333-4333-8333-333333333333',
        studentFirstName: 'Ana',
        referenceMonth: '2026-11-01',
        dueDate: '2026-11-30',
        amountCents: 15000,
        status: 'pending',
        pixCopyPaste: 'FUTFUTURE-PIX-FICTICIO-33333333-3333-4333-8333-333333333333',
        pixExpiresAt: '2026-12-31T02:59:59+00:00',
      },
    ],
    paid: [],
  },
  attendance: {
    month: '2026-11-01',
    today: '2026-11-17',
    children: [
      {
        id: '11111111-1111-4111-8111-111111111111',
        firstName: 'Ana',
        entries: [{ date: '2026-11-16', classGroupName: 'Sub-11', status: 'present' }],
      },
    ],
  },
  announcements: {
    items: [
      {
        id: '55555555-5555-4555-8555-555555555555',
        title: 'Treino de sábado',
        body: 'Texto.\n\nSegunda linha.',
        sentAt: '2026-11-12T15:00:00+00:00',
        classGroupNames: ['Sub-11'],
      },
    ],
  },
};

/** Só o GOOD vale; EXPIRED e WRONG fazem o que o banco faz: null. */
class MemoryPageStore implements GuardianPageStore {
  calls: string[] = [];
  consentCalls: { token: string; termsVersion: string | null; whatsapp: boolean | null }[] = [];
  fail = false;
  consentError: string | null = null;
  async access(token: string) {
    this.calls.push(token);
    if (this.fail) throw new StoreError('57014');
    return token === GOOD ? PAGE : null;
  }
  async consent(token: string, input: { termsVersion: string | null; whatsapp: boolean | null }) {
    this.consentCalls.push({ token, ...input });
    if (this.consentError) throw new StoreError(this.consentError);
    if (token !== GOOD) return null;
    return { termsAccepted: true, whatsappAllowed: input.whatsapp ?? false };
  }
}

const apps: ReturnType<typeof buildApp>[] = [];
afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

function setup(
  options: {
    now?: () => number;
    rpc?: (fn: string, args: unknown) => unknown;
    trustProxy?: boolean;
  } = {},
) {
  const store = new MemoryPageStore();
  const limiter = new GuardianPageLimiter(options.now ? { now: options.now } : {});
  const logs: string[] = [];
  const stream = new Writable({
    write(chunk, _encoding, done) {
      logs.push(String(chunk));
      done();
    },
  });
  const rpcCalls: { fn: string; args: unknown }[] = [];
  const client = {
    rpc: async (fn: string, args: unknown) => {
      rpcCalls.push({ fn, args });
      return options.rpc ? options.rpc(fn, args) : { data: null, error: null };
    },
  } as unknown as Partial<SupabaseClient>;
  const app = buildApp({
    auth: fakeAuth(client),
    corsOrigins: ['http://localhost:8081'],
    guardianPage: { store, limiter },
    guardianPageUrl: PAGE_URL,
    logger: { level: 'trace', stream },
    trustProxy: options.trustProxy ?? false,
  });
  apps.push(app);
  return { app, store, logs, rpcCalls };
}

function open(app: ReturnType<typeof buildApp>, token: unknown, ip = '10.0.0.1') {
  return app.inject({
    method: 'POST',
    url: '/guardian-page',
    payload: { token },
    remoteAddress: ip,
  });
}

describe('POST /guardian-page', () => {
  it('link válido: os dados do responsável, sem cache e sem referrer', async () => {
    const { app, store } = setup();
    const response = await open(app, GOOD);
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(PAGE);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.headers['referrer-policy']).toBe('no-referrer');
    expect(store.calls).toEqual([GOOD]);
  });

  it('errado, vencido, malformado e sem token: o mesmo 404 com o mesmo corpo', async () => {
    const { app, store } = setup();
    const bodies = new Set<string>();
    for (const token of [WRONG, EXPIRED, 'curto', `${GOOD}x`, 42, null]) {
      const response = await open(app, token);
      expect(response.statusCode).toBe(404);
      expect(response.headers['cache-control']).toBe('no-store');
      bodies.add(response.body);
    }
    const noBody = await app.inject({
      method: 'POST',
      url: '/guardian-page',
      payload: { outro: GOOD },
    });
    expect(noBody.statusCode).toBe(404);
    bodies.add(noBody.body);
    expect([...bodies]).toEqual([JSON.stringify({ error: 'link_invalid' })]);
    // Fora do formato nem chega ao banco.
    expect(store.calls).toEqual([WRONG, EXPIRED]);
  });

  it('429 no 31º inválido em 15 minutos, e o IP bloqueado continua abrindo um link válido', async () => {
    let now = 1_000_000;
    const { app } = setup({ now: () => now });
    for (let i = 0; i < 30; i += 1) expect((await open(app, WRONG)).statusCode).toBe(404);

    const blocked = await open(app, WRONG);
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json()).toEqual({ error: 'too_many_attempts' });
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
    // Malformado também conta como inválido.
    expect((await open(app, 'curto')).statusCode).toBe(429);

    const valid = await open(app, GOOD);
    expect(valid.statusCode).toBe(200);
    expect(valid.json()).toEqual(PAGE);

    // Outro IP não é afetado.
    expect((await open(app, WRONG, '10.0.0.2')).statusCode).toBe(404);

    // Depois de 15 minutos, a janela recomeça.
    now += 15 * 60 * 1000;
    expect((await open(app, WRONG)).statusCode).toBe(404);
  });

  describe('TRUST_PROXY (atrás do proxy do Render)', () => {
    /** Todos chegam pela mesma conexão (a do proxy), cada um com o seu X-Forwarded-For. */
    function viaProxy(app: ReturnType<typeof buildApp>, client: string) {
      return app.inject({
        method: 'POST',
        url: '/guardian-page',
        payload: { token: WRONG },
        remoteAddress: '10.9.9.9',
        headers: { 'x-forwarded-for': client },
      });
    }

    it('com TRUST_PROXY=true: cada pessoa tem a sua conta, mesmo pelo mesmo proxy', async () => {
      const { app } = setup({ trustProxy: readTrustProxy({ TRUST_PROXY: 'true' }) });
      for (let i = 0; i < 30; i += 1) {
        expect((await viaProxy(app, '198.51.100.1')).statusCode).toBe(404);
      }
      expect((await viaProxy(app, '198.51.100.1')).statusCode).toBe(429);
      expect((await viaProxy(app, '198.51.100.2')).statusCode).toBe(404);
    });

    it('sem a variável: o cabeçalho é ignorado e conta o IP da conexão', async () => {
      const { app } = setup({ trustProxy: readTrustProxy({}) });
      for (let i = 0; i < 30; i += 1) {
        expect((await viaProxy(app, `198.51.100.${i}`)).statusCode).toBe(404);
      }
      // Trocar o X-Forwarded-For não dá uma conta nova.
      expect((await viaProxy(app, '198.51.100.200')).statusCode).toBe(429);
    });
  });

  it('o 601º pedido em 15 minutos recebe 429, mesmo com link válido', async () => {
    let now = 5_000_000;
    const { app, store } = setup({ now: () => now });
    for (let i = 0; i < 600; i += 1) expect((await open(app, GOOD)).statusCode).toBe(200);
    const over = await open(app, GOOD);
    expect(over.statusCode).toBe(429);
    expect(store.calls).toHaveLength(600);
    now += 15 * 60 * 1000;
    expect((await open(app, GOOD)).statusCode).toBe(200);
  });

  it('corpo acima de 1 KB é recusado sem ler', async () => {
    const { app, store } = setup();
    const response = await app.inject({
      method: 'POST',
      url: '/guardian-page',
      payload: { token: GOOD, sobra: 'x'.repeat(2000) },
    });
    expect(response.statusCode).toBe(413);
    expect(store.calls).toEqual([]);
  });

  it('erro do banco: 500 sem detalhe', async () => {
    const { app, store } = setup();
    store.fail = true;
    const response = await open(app, GOOD);
    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({ error: 'unknown' });
  });

  it('o token e o IP nunca vão para o log nem para a resposta de erro', async () => {
    const { app, store, logs } = setup();
    const responses = [
      await open(app, GOOD, '203.0.113.77'),
      await open(app, WRONG, '203.0.113.77'),
      await app.inject({
        method: 'POST',
        url: '/guardian-page',
        headers: { 'content-type': 'application/json' },
        payload: `{"token":"${GOOD}"`,
        remoteAddress: '203.0.113.77',
      }),
    ];
    store.fail = true;
    responses.push(await open(app, GOOD, '203.0.113.77'));
    expect(responses.map((r) => r.statusCode)).toEqual([200, 404, 400, 500]);

    const text = logs.join('\n');
    expect(text).toContain('guardian_page');
    for (const secret of [GOOD, WRONG, GOOD.slice(0, 20), '203.0.113.77', 'Marta', 'Ana']) {
      expect(text).not.toContain(secret);
    }
    for (const response of responses.slice(1))
      expect(response.body).not.toContain(GOOD.slice(0, 20));
  });

  it('não exige login (o token do usuário não é pedido)', async () => {
    const { app } = setup();
    const response = await app.inject({
      method: 'POST',
      url: '/guardian-page',
      payload: { token: GOOD },
      headers: { authorization: 'Bearer qualquer' },
    });
    expect(response.statusCode).toBe(200);
  });
});

describe('POST /guardian-page/consent', () => {
  function consent(app: ReturnType<typeof buildApp>, payload: unknown, ip = '10.0.0.9') {
    return app.inject({
      method: 'POST',
      url: '/guardian-page/consent',
      payload: payload as Record<string, unknown>,
      remoteAddress: ip,
    });
  }

  it('grava o aceite e o WhatsApp e devolve o estado, sem cache', async () => {
    const { app, store } = setup();
    const response = await consent(app, {
      token: GOOD,
      termsVersion: 'rascunho-2026-11-17',
      whatsapp: true,
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ termsAccepted: true, whatsappAllowed: true });
    expect(response.headers['cache-control']).toBe('no-store');
    expect(store.consentCalls).toEqual([
      { token: GOOD, termsVersion: 'rascunho-2026-11-17', whatsapp: true },
    ]);
  });

  it('só o WhatsApp: os termos ficam como estão (null)', async () => {
    const { app, store } = setup();
    expect((await consent(app, { token: GOOD, whatsapp: false })).statusCode).toBe(200);
    expect(store.consentCalls).toEqual([{ token: GOOD, termsVersion: null, whatsapp: false }]);
  });

  it('link que não vale, corpo vazio ou campo a mais: o mesmo 404 da página', async () => {
    const { app, store } = setup();
    for (const payload of [
      { token: WRONG, whatsapp: true },
      { token: GOOD },
      { token: GOOD, whatsapp: true, ip: '1.2.3.4' },
      { token: 'curto', whatsapp: true },
    ]) {
      const response = await consent(app, payload);
      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({ error: 'link_invalid' });
    }
    expect(store.consentCalls.map((call) => call.token)).toEqual([WRONG]);
  });

  it('termos mudaram: 409 com o código', async () => {
    const { app, store } = setup();
    store.consentError = 'terms_version_outdated';
    const response = await consent(app, { token: GOOD, termsVersion: 'velha' });
    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({ error: 'terms_version_outdated' });
  });

  it('o mesmo limite de tentativas: inválidos contam, válido passa', async () => {
    const { app } = setup();
    for (let i = 0; i < 30; i += 1) {
      expect((await consent(app, { token: WRONG, whatsapp: true })).statusCode).toBe(404);
    }
    expect((await consent(app, { token: WRONG, whatsapp: true })).statusCode).toBe(429);
    expect((await consent(app, { token: GOOD, whatsapp: true })).statusCode).toBe(200);
  });

  it('o token nunca vai para o log', async () => {
    const { app, logs } = setup();
    await consent(app, { token: GOOD, termsVersion: 'rascunho-2026-11-17' });
    await consent(app, { token: WRONG, whatsapp: true });
    const text = logs.join(' ');
    expect(text).toContain('guardian_page_consent');
    expect(text).not.toContain(GOOD);
    expect(text).not.toContain(WRONG);
  });
});

describe('rotas do dono', () => {
  it('POST /guardians/:id/page-link: chama o banco com o token do usuário e devolve o endereço', async () => {
    const { app, rpcCalls, logs } = setup({
      rpc: () => ({ data: [{ token: GOOD, expires_at: '2026-12-17T13:00:00Z' }], error: null }),
    });
    const response = await app.inject({
      method: 'POST',
      url: `/guardians/${GUARDIAN}/page-link`,
      headers: auth,
      payload: {},
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      url: `${PAGE_URL}#${GOOD}`,
      expiresAt: '2026-12-17T13:00:00Z',
    });
    expect(response.headers['cache-control']).toBe('no-store');
    expect(rpcCalls).toEqual([{ fn: 'issue_guardian_link', args: { p_guardian_id: GUARDIAN } }]);
    expect(logs.join('\n')).not.toContain(GOOD);
  });

  it('treinador: 403; responsável de outra escola: 404; sem login: 401', async () => {
    const coach = setup({ rpc: () => ({ data: null, error: { code: '42501', message: 'x' } }) });
    const forbidden = await coach.app.inject({
      method: 'POST',
      url: `/guardians/${GUARDIAN}/page-link`,
      headers: auth,
      payload: {},
    });
    expect(forbidden.statusCode).toBe(403);
    expect(forbidden.json()).toEqual({ error: 'forbidden' });

    const other = setup({
      rpc: () => ({
        data: null,
        error: { code: 'P0002', hint: 'guardian_not_found', message: 'Não encontramos' },
      }),
    });
    const notFound = await other.app.inject({
      method: 'POST',
      url: `/guardians/${GUARDIAN}/page-link/revoke`,
      headers: auth,
      payload: {},
    });
    expect(notFound.statusCode).toBe(404);
    expect(notFound.json()).toEqual({ error: 'guardian_not_found' });

    const anon = await other.app.inject({
      method: 'POST',
      url: `/guardians/${GUARDIAN}/page-link`,
      payload: {},
    });
    expect(anon.statusCode).toBe(401);
  });

  it('POST /guardians/:id/page-link/revoke devolve quantos links saíram', async () => {
    const { app, rpcCalls } = setup({ rpc: () => ({ data: 3, error: null }) });
    const response = await app.inject({
      method: 'POST',
      url: `/guardians/${GUARDIAN}/page-link/revoke`,
      headers: auth,
      payload: {},
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ revoked: 3 });
    expect(rpcCalls).toEqual([{ fn: 'revoke_guardian_links', args: { p_guardian_id: GUARDIAN } }]);
  });

  it('id que não é uuid: 400 sem chamar o banco', async () => {
    const { app, rpcCalls } = setup();
    const response = await app.inject({
      method: 'POST',
      url: '/guardians/abc/page-link',
      headers: auth,
      payload: {},
    });
    expect(response.statusCode).toBe(400);
    expect(rpcCalls).toEqual([]);
  });
});

describe('GUARDIAN_PAGE_URL', () => {
  it('aceita http e https sem # nem ?', () => {
    expect(readGuardianPageUrl({ GUARDIAN_PAGE_URL: `${PAGE_URL}/` })).toBe(PAGE_URL);
    expect(readGuardianPageUrl({ GUARDIAN_PAGE_URL: 'https://site.test/responsavel' })).toBe(
      'https://site.test/responsavel',
    );
  });

  it('recusa vazio, outro esquema, # e ?', () => {
    for (const value of [
      undefined,
      '',
      'ftp://x.test/r',
      `${PAGE_URL}#a`,
      `${PAGE_URL}?a=1`,
      'site',
    ]) {
      expect(() => readGuardianPageUrl({ GUARDIAN_PAGE_URL: value })).toThrow(/GUARDIAN_PAGE_URL/);
    }
  });
});

describe('leitura da página com a service role', () => {
  function adminWith(
    results: Record<string, { data: unknown; error: unknown }>,
    signed: { data: { signedUrl: string } | null; error: unknown } = {
      data: { signedUrl: 'https://projeto.supabase.test/storage/v1/object/sign/x?token=t' },
      error: null,
    },
  ) {
    const calls: { fn: string; args: unknown }[] = [];
    const signs: { bucket: string; path: string; seconds: number }[] = [];
    const client = {
      rpc: async (fn: string, args: unknown) => {
        calls.push({ fn, args });
        return results[fn];
      },
      storage: {
        from: (bucket: string) => ({
          createSignedUrl: async (path: string, seconds: number) => {
            signs.push({ bucket, path, seconds });
            return signed;
          },
        }),
      },
    } as unknown as SupabaseClient;
    return { client, calls, signs };
  }
  const { invoices, attendance, announcements, ...page } = PAGE;
  // Como o banco devolve: o caminho do escudo, nunca o endereço.
  const school = {
    name: page.school.name,
    brandColor: page.school.brandColor,
    timezone: page.school.timezone,
  };
  const header = { ...page, school: { ...school, logoPath: null as string | null } };
  const ALL = {
    guardian_page_access: { data: header, error: null },
    guardian_page_invoices: { data: invoices, error: null },
    guardian_page_attendance: { data: attendance, error: null },
    guardian_page_announcements: { data: announcements, error: null },
  };

  it('junta as quatro leituras, chamando só as funções que recebem o token', async () => {
    const { client, calls } = adminWith(ALL);
    expect(await supabaseGuardianPageStore(client).access(GOOD)).toEqual(PAGE);
    expect(calls.map((c) => c.fn).sort()).toEqual([
      'guardian_page_access',
      'guardian_page_announcements',
      'guardian_page_attendance',
      'guardian_page_invoices',
    ]);
    for (const call of calls) expect(call.args).toEqual({ p_token: GOOD });
  });

  it('escudo: endereço assinado de 10 minutos do bucket, sem o caminho na resposta', async () => {
    const path = '99999999-9999-4999-8999-999999999999/11111111-1111-4111-8111-111111111111.png';
    const { client, signs } = adminWith({
      ...ALL,
      guardian_page_access: {
        data: { ...header, school: { ...header.school, logoPath: path } },
        error: null,
      },
    });
    const result = await supabaseGuardianPageStore(client).access(GOOD);
    expect(signs).toEqual([{ bucket: 'school-logos', path, seconds: 600 }]);
    expect(result!.school.logoUrl).toBe(
      'https://projeto.supabase.test/storage/v1/object/sign/x?token=t',
    );
    expect(JSON.stringify(result)).not.toContain('logoPath');
  });

  it('escudo que não assina: a página abre com logoUrl null e o erro vai só com o código', async () => {
    const path = '99999999-9999-4999-8999-999999999999/11111111-1111-4111-8111-111111111111.png';
    const { client } = adminWith(
      {
        ...ALL,
        guardian_page_access: {
          data: { ...header, school: { ...header.school, logoPath: path } },
          error: null,
        },
      },
      { data: null, error: { statusCode: '404', message: 'Object not found' } },
    );
    const codes: string[] = [];
    const result = await supabaseGuardianPageStore(client, (code) => codes.push(code)).access(GOOD);
    expect(result!.school.logoUrl).toBeNull();
    expect(codes).toEqual(['404']);
  });

  it('sem escudo: nem chama o Storage', async () => {
    const { client, signs } = adminWith(ALL);
    expect((await supabaseGuardianPageStore(client).access(GOOD))!.school.logoUrl).toBeNull();
    expect(signs).toEqual([]);
  });

  it('antes do aceite: só o cabeçalho, sem chamar as outras leituras', async () => {
    const { client, calls } = adminWith({
      ...ALL,
      guardian_page_access: {
        data: { ...header, children: [], consent: { ...header.consent, termsAccepted: false } },
        error: null,
      },
    });
    const result = await supabaseGuardianPageStore(client).access(GOOD);
    expect(calls.map((c) => c.fn)).toEqual(['guardian_page_access']);
    expect(result).toMatchObject({ invoices: null, attendance: null, announcements: null });
    expect(result!.consent.termsAccepted).toBe(false);
  });

  it('consentimento: chama guardian_page_consent com os três parâmetros', async () => {
    const { client, calls } = adminWith({
      guardian_page_consent: { data: { termsAccepted: true, whatsappAllowed: false }, error: null },
    });
    expect(
      await supabaseGuardianPageStore(client).consent(GOOD, { termsVersion: 'v', whatsapp: null }),
    ).toEqual({ termsAccepted: true, whatsappAllowed: false });
    expect(calls).toEqual([
      {
        fn: 'guardian_page_consent',
        args: { p_token: GOOD, p_terms_version: 'v', p_whatsapp: null },
      },
    ]);
  });

  it('consentimento com a versão antiga: o código do banco', async () => {
    const { client } = adminWith({
      guardian_page_consent: {
        data: null,
        error: { code: 'P0001', hint: 'terms_version_outdated', message: 'detalhe' },
      },
    });
    await expect(
      supabaseGuardianPageStore(client).consent(GOOD, { termsVersion: 'x', whatsapp: null }),
    ).rejects.toMatchObject({ code: 'terms_version_outdated' });
  });

  it('se qualquer uma diz que o link não vale, a página não vale', async () => {
    for (const fn of Object.keys(ALL) as (keyof typeof ALL)[]) {
      const { client } = adminWith({ ...ALL, [fn]: { data: null, error: null } });
      expect(await supabaseGuardianPageStore(client).access(GOOD)).toBeNull();
    }
  });

  it('resposta fora do formato: erro, sem devolver nada', async () => {
    const { client } = adminWith({
      ...ALL,
      guardian_page_attendance: { data: { today: 'ontem' }, error: null },
    });
    await expect(supabaseGuardianPageStore(client).access(GOOD)).rejects.toThrow(StoreError);
  });
});

describe('createPaymentLinkFor (lembretes)', () => {
  const input = {
    schoolId: '99999999-9999-4999-8999-999999999999',
    guardianId: GUARDIAN,
    invoiceId: '33333333-3333-4333-8333-333333333333',
  };

  it('emite um link para o responsável e devolve o endereço com o token no fragmento', async () => {
    const calls: unknown[] = [];
    const client = {
      rpc: async (fn: string, args: unknown) => {
        calls.push({ fn, args });
        return { data: [{ token: GOOD, expires_at: '2026-12-17T13:00:00Z' }], error: null };
      },
    } as unknown as SupabaseClient;
    expect(await createPaymentLinkFor(client, PAGE_URL)(input)).toBe(`${PAGE_URL}#${GOOD}`);
    expect(calls).toEqual([{ fn: 'issue_guardian_link', args: { p_guardian_id: GUARDIAN } }]);
  });

  it('falhou: null (a mensagem sai sem link) e só o código para o log', async () => {
    const client = {
      rpc: async () => ({
        data: null,
        error: { code: 'P0002', hint: 'guardian_not_found', message: 'detalhe' },
      }),
    } as unknown as SupabaseClient;
    const errors: unknown[] = [];
    const linkFor = createPaymentLinkFor(client, PAGE_URL, (i, code) => errors.push([i, code]));
    expect(await linkFor(input)).toBeNull();
    expect(errors).toEqual([[input, 'guardian_not_found']]);
  });
});
