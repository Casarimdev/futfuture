import { afterAll, describe, expect, it } from 'vitest';
import { healthResponseSchema } from '@futfuture/shared';
import { buildApp } from '../src/app';
import { fakeAuth } from './fakeAuth';

describe('GET /health', () => {
  const app = buildApp({ auth: fakeAuth() });

  afterAll(async () => {
    await app.close();
  });

  it('responde 200 com status ok', async () => {
    const response = await app.inject({ method: 'GET', url: '/health' });

    expect(response.statusCode).toBe(200);
    expect(healthResponseSchema.parse(response.json())).toEqual({ status: 'ok' });
  });
});
