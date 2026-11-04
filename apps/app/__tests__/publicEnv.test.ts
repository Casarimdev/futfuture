import { pickPublicEnv } from '../app.config';

describe('pickPublicEnv (variáveis que vão para o app)', () => {
  const rootEnv = {
    SUPABASE_URL: 'https://exemplo.supabase.co',
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_teste',
    SUPABASE_SECRET_KEY: 'sb_secret_nunca_no_app',
    PAYMENT_WEBHOOK_SECRET: 'segredo',
    EXPO_PUBLIC_SUPABASE_URL: 'https://exemplo.supabase.co',
    EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_teste',
    EXPO_PUBLIC_API_URL: '',
  };

  it('só passa EXPO_PUBLIC_ com valor', () => {
    expect(pickPublicEnv(rootEnv)).toEqual({
      EXPO_PUBLIC_SUPABASE_URL: 'https://exemplo.supabase.co',
      EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_teste',
    });
  });

  it('nunca leva a SUPABASE_SECRET_KEY nem outro segredo', () => {
    const values = Object.values(pickPublicEnv(rootEnv, { SUPABASE_SECRET_KEY: 'outro' }));
    expect(values.join(' ')).not.toMatch(/sb_secret|segredo|outro/);
  });

  it('o ambiente (ex.: build na nuvem) tem prioridade sobre o arquivo', () => {
    expect(
      pickPublicEnv(rootEnv, { EXPO_PUBLIC_API_URL: 'https://api.futfuture.test' })
        .EXPO_PUBLIC_API_URL,
    ).toBe('https://api.futfuture.test');
  });
});
