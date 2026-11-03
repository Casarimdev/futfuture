import { describe, expect, it } from 'vitest';
import { healthResponseSchema } from '../src';

describe('healthResponseSchema', () => {
  it('aceita a resposta esperada da API', () => {
    expect(healthResponseSchema.parse({ status: 'ok' })).toEqual({ status: 'ok' });
  });

  it('recusa um status diferente', () => {
    expect(healthResponseSchema.safeParse({ status: 'down' }).success).toBe(false);
  });
});
