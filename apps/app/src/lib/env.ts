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
