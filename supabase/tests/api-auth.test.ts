import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../apps/api/src/app';
import { cleanup, createTestUser, type TestUser } from './helpers';

// Middleware de autenticação da API contra o Supabase de dev de verdade (tokens reais).
const app = buildApp();
let user: TestUser;
let accessToken: string;

beforeAll(async () => {
  user = await createTestUser('api');
  const { data, error } = await user.client.auth.getSession();
  if (error || !data.session) throw error ?? new Error('usuário de teste sem sessão');
  accessToken = data.session.access_token;
});

afterAll(async () => {
  await app.close();
  await cleanup([]);
});

describe('API: GET /me com tokens reais', () => {
  it('aceita o token de um usuário logado', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/me',
      headers: { authorization: `Bearer ${accessToken}` },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ userId: user.id });
  });

  it('recusa sem token', async () => {
    const response = await app.inject({ method: 'GET', url: '/me' });

    expect(response.statusCode).toBe(401);
  });

  it('recusa token com a assinatura adulterada', async () => {
    const [header, payload] = accessToken.split('.');
    const response = await app.inject({
      method: 'GET',
      url: '/me',
      headers: { authorization: `Bearer ${header}.${payload}.assinatura-falsa` },
    });

    expect(response.statusCode).toBe(401);
  });

  it('recusa a publishable key no lugar do token', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/me',
      headers: { authorization: `Bearer ${process.env.SUPABASE_PUBLISHABLE_KEY}` },
    });

    expect(response.statusCode).toBe(401);
  });
});
