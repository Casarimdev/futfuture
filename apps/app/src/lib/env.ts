import Constants from 'expo-constants';
import { z } from 'zod';

// Vem do app.config.ts, que copia só as variáveis EXPO_PUBLIC_ do .env da raiz.
const publicEnvSchema = z.object({
  EXPO_PUBLIC_SUPABASE_URL: z.url({ error: 'precisa ser a URL do projeto Supabase.' }),
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z
    .string({ error: 'falta a chave publishable (sb_publishable_...).' })
    .min(1, 'falta a chave publishable (sb_publishable_...).'),
});

export type PublicEnv = z.infer<typeof publicEnvSchema>;

export function readPublicEnv(extra: unknown = Constants.expoConfig?.extra): PublicEnv {
  const source =
    typeof extra === 'object' && extra !== null && 'publicEnv' in extra ? extra.publicEnv : {};
  const result = publicEnvSchema.safeParse(source);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `- ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(
      `Faltam variáveis do app no .env da raiz (veja o .env.example) e reinicie o Expo:\n${problems}`,
    );
  }
  return result.data;
}

const apiUrlSchema = z.url({ error: 'precisa ser a URL da API, ex.: http://localhost:3333.' });

/**
 * Endereço da API (EXPO_PUBLIC_API_URL). Lido só quando uma tela chama a API: sem ele, só a
 * importação deixa de funcionar, com uma mensagem clara, e o resto do app abre normalmente.
 */
export function readApiUrl(extra: unknown = Constants.expoConfig?.extra): string {
  const source =
    typeof extra === 'object' && extra !== null && 'publicEnv' in extra ? extra.publicEnv : {};
  const value =
    typeof source === 'object' && source !== null && 'EXPO_PUBLIC_API_URL' in source
      ? source.EXPO_PUBLIC_API_URL
      : undefined;
  const result = apiUrlSchema.safeParse(value);
  if (!result.success) {
    throw new Error(
      'Falta EXPO_PUBLIC_API_URL no .env da raiz (veja o .env.example) e reinicie o Expo.',
    );
  }
  return result.data.replace(/\/+$/, '');
}

/**
 * Modo demonstração (EXPO_PUBLIC_DEMO_MODE=true no .env de desenvolvimento): o início mostra o
 * financeiro fictício e some o que é só de desenvolvedor (catálogo de componentes). Desligado
 * por padrão; nunca em produção (tarefa 25).
 */
export function isDemoMode(extra: unknown = Constants.expoConfig?.extra): boolean {
  const source =
    typeof extra === 'object' && extra !== null && 'publicEnv' in extra ? extra.publicEnv : {};
  return (
    typeof source === 'object' &&
    source !== null &&
    'EXPO_PUBLIC_DEMO_MODE' in source &&
    source.EXPO_PUBLIC_DEMO_MODE === 'true'
  );
}
