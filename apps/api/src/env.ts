import { z } from 'zod';

const envSchema = z.object({
  SUPABASE_URL: z.url({ error: 'precisa ser a URL do projeto (Project Settings › API).' }),
  SUPABASE_PUBLISHABLE_KEY: z
    .string({ error: 'falta a chave publishable (sb_publishable_...).' })
    .min(1, 'falta a chave publishable (sb_publishable_...).'),
});

export type SupabaseEnv = z.infer<typeof envSchema>;

/** Variáveis da API para falar com o Supabase como o usuário. Não lê a SUPABASE_SECRET_KEY. */
export function readSupabaseEnv(env: NodeJS.ProcessEnv = process.env): SupabaseEnv {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `- ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(
      `Configuração do Supabase incompleta no .env da raiz (veja o .env.example):\n${problems}`,
    );
  }
  return result.data;
}
