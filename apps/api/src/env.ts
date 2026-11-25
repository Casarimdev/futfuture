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

/** "http://localhost:8081" sim; "*", sem esquema, com caminho ou barra no fim, não. */
function isOrigin(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.origin === value;
  } catch {
    return false;
  }
}

/**
 * Origens que podem chamar a API pelo navegador (o app na web). Lista separada por vírgula em
 * API_CORS_ORIGINS. Vazia: nenhuma (o app no celular não precisa de CORS). Nunca "*".
 */
export function readCorsOrigins(env: NodeJS.ProcessEnv = process.env): string[] {
  const origins = (env.API_CORS_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  const invalid = origins.filter((origin) => !isOrigin(origin));
  if (invalid.length > 0) {
    throw new Error(
      `API_CORS_ORIGINS no .env da raiz tem origem inválida (${invalid.join(', ')}): ` +
        'use só a origem, sem caminho nem barra no fim, ex.: http://localhost:8081.',
    );
  }
  return origins;
}

/**
 * Onde a API escuta. Padrão: só o próprio computador. Para testar no celular (Expo Go), ponha
 * API_HOST=0.0.0.0 no .env (só em desenvolvimento; ver docs/setup-windows.md).
 */
export function readApiHost(env: NodeJS.ProcessEnv = process.env): string {
  return env.API_HOST?.trim() || '127.0.0.1';
}

/**
 * Endereço da página do responsável (GUARDIAN_PAGE_URL, ex.: http://localhost:8081/responsavel).
 * O link pessoal é esse endereço com o token no fragmento (`#<token>`). Sem `#` nem query.
 */
export function readGuardianPageUrl(env: NodeJS.ProcessEnv = process.env): string {
  const value = env.GUARDIAN_PAGE_URL?.trim() ?? '';
  let url: URL | null;
  try {
    url = new URL(value);
  } catch {
    url = null;
  }
  if (
    !url ||
    (url.protocol !== 'http:' && url.protocol !== 'https:') ||
    url.hash !== '' ||
    url.search !== '' ||
    value.includes('#')
  ) {
    throw new Error(
      'GUARDIAN_PAGE_URL no .env da raiz precisa ser o endereço da página do responsável, ' +
        'sem # nem ?, ex.: http://localhost:8081/responsavel (veja o .env.example).',
    );
  }
  return value.replace(/\/+$/, '');
}

/**
 * Atrás de proxy (TRUST_PROXY=true, ex.: a demonstração no Render): o Fastify lê o IP de quem
 * chamou no X-Forwarded-For, e o limite de tentativas da página do responsável conta cada pessoa,
 * não o proxy. Vazio: desligado (o IP é o da conexão). Sem proxy na frente, nunca ligar: qualquer
 * um mandaria o cabeçalho e escolheria o próprio IP.
 */
export function readTrustProxy(env: NodeJS.ProcessEnv = process.env): boolean {
  const value = env.TRUST_PROXY?.trim() ?? '';
  if (value === '') return false;
  if (value === 'true') return true;
  throw new Error(
    'TRUST_PROXY no .env da raiz aceita só "true" (atrás de proxy) ou vazio (veja o .env.example).',
  );
}
