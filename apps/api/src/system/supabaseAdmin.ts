import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';

// Único lugar da API que lê a SUPABASE_SECRET_KEY (service role). Ver ./README.md: só jobs
// agendados e webhooks usam este cliente, e toda consulta filtra school_id.

const adminEnvSchema = z.object({
  SUPABASE_URL: z.url({ error: 'precisa ser a URL do projeto (Project Settings › API).' }),
  SUPABASE_SECRET_KEY: z
    .string({ error: 'falta a chave secret (sb_secret_...), só para jobs e webhooks.' })
    .min(1, 'falta a chave secret (sb_secret_...), só para jobs e webhooks.'),
});

/** Cliente com a service role (ignora o RLS). Nunca para requisição de usuário. */
export function createAdminClient(env: NodeJS.ProcessEnv = process.env): SupabaseClient {
  const result = adminEnvSchema.safeParse(env);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `- ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Configuração do Supabase incompleta no .env da raiz:\n${problems}`);
  }
  return createClient(result.data.SUPABASE_URL, result.data.SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
