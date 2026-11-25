import { describe, expect, it } from 'vitest';
import { readApiHost, readCorsOrigins, readSupabaseEnv, readTrustProxy } from '../src/env';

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

describe('readCorsOrigins', () => {
  it('lê a lista separada por vírgula; vazia é nenhuma', () => {
    expect(
      readCorsOrigins({ API_CORS_ORIGINS: 'http://localhost:8081, http://192.168.0.10:8081' }),
    ).toEqual(['http://localhost:8081', 'http://192.168.0.10:8081']);
    expect(readCorsOrigins({})).toEqual([]);
  });

  it.each(['*', 'localhost:8081', 'http://localhost:8081/', 'http://localhost:8081/app'])(
    'recusa %j',
    (value) => {
      expect(() => readCorsOrigins({ API_CORS_ORIGINS: value })).toThrow(/API_CORS_ORIGINS/);
    },
  );
});

describe('readApiHost', () => {
  it('padrão: só o próprio computador; 0.0.0.0 quando pedido no .env', () => {
    expect(readApiHost({})).toBe('127.0.0.1');
    expect(readApiHost({ API_HOST: '0.0.0.0' })).toBe('0.0.0.0');
  });
});

describe('readTrustProxy', () => {
  it('padrão: desligado; "true" liga', () => {
    expect(readTrustProxy({})).toBe(false);
    expect(readTrustProxy({ TRUST_PROXY: '' })).toBe(false);
    expect(readTrustProxy({ TRUST_PROXY: 'true' })).toBe(true);
  });

  it.each(['1', 'yes', 'TRUE', 'false', '10.0.0.0/8'])('recusa %j', (value) => {
    expect(() => readTrustProxy({ TRUST_PROXY: value })).toThrow(/TRUST_PROXY/);
  });
});
