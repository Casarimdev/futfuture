import { afterAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { UNAUTHORIZED_BODY } from '../src/auth/requireUser';
import { fakeAuth, TEST_USER, VALID_TOKEN } from './fakeAuth';

describe('rota protegida GET /me', () => {
  const auth = fakeAuth();
  const app = buildApp({ auth });

  afterAll(async () => {
    await app.close();
  });

  it('recusa requisição sem token (401)', async () => {
    const response = await app.inject({ method: 'GET', url: '/me' });

    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual(UNAUTHORIZED_BODY);
  });

  it.each(['Bearer', 'Bearer ', 'Basic abc', VALID_TOKEN, 'Bearer token-adulterado'])(
    'recusa o cabeçalho %j (401)',
    async (authorization) => {
      const response = await app.inject({ method: 'GET', url: '/me', headers: { authorization } });

      expect(response.statusCode).toBe(401);
    },
  );

  it('aceita token válido e cria o cliente com o token do usuário', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/me',
      headers: { authorization: `Bearer ${VALID_TOKEN}` },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ userId: TEST_USER.id });
    expect(auth.clientTokens).toEqual([VALID_TOKEN]);
  });

  it('não exige token no /health', async () => {
    const response = await app.inject({ method: 'GET', url: '/health' });

    expect(response.statusCode).toBe(200);
  });
});
