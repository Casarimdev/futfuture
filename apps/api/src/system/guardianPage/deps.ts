import { createAdminClient } from '../supabaseAdmin';
import type { GuardianPageDeps } from './route';
import { supabaseGuardianPageStore } from './store';

/**
 * Leitura da página do responsável com a service role. Só o server.ts chama isto; sem
 * SUPABASE_SECRET_KEY a API não sobe e diz o que falta.
 */
export function createGuardianPageDeps(env: NodeJS.ProcessEnv = process.env): GuardianPageDeps {
  // Escudo que não deu para assinar: a página abre com as iniciais; o log leva só o código.
  const onLogoError = (code: string) =>
    console.warn(JSON.stringify({ event: 'guardian_page_logo_failed', code }));
  return { store: supabaseGuardianPageStore(createAdminClient(env), onLogoError) };
}
