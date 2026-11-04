import { describe, expect, it } from 'vitest';
import { readSupabaseEnv } from '../src/env';

describe('readSupabaseEnv', () => {
  it('lê só a URL e a publishable key', () => {
    const env = readSupabaseEnv({
      SUPABASE_URL: 'https://exemplo.supabase.co',
      SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_teste',
      SUPABASE_SECRET_KEY: 'sb_secret_nao_usar',
    });

    expect(env).toEqual({
      SUPABASE_URL: 'https://exemplo.supabase.co',
      SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_teste',
    });
  });

  it('explica o que falta', () => {
    expect(() => readSupabaseEnv({})).toThrow(/SUPABASE_PUBLISHABLE_KEY/);
  });
});
