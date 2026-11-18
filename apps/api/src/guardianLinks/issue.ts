import { guardianPageUrl } from '@futfuture/shared';
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';

// Link pessoal do responsável (tarefa 17). O banco gera o token, guarda só o sha256 e devolve o
// token uma vez: aqui ele vira o endereço e segue direto para a mensagem. Nunca vai para o log.

export interface IssuedGuardianLink {
  url: string;
  expiresAt: string;
}

/** Erro do banco reduzido a códigos fixos (nada de `message` ou `details`). */
export class GuardianLinkError extends Error {
  constructor(
    readonly code: string,
    readonly hint: string | null,
  ) {
    super(hint ?? code);
    this.name = 'GuardianLinkError';
  }
}

const issuedSchema = z.array(z.object({ token: z.string(), expires_at: z.string() })).length(1);

/**
 * Emite um link novo (issue_guardian_link). `client`: o do usuário (dono ou admin, na rota) ou o
 * da service role (jobs e webhook, em system/). Quem chama escolhe; a função confere.
 */
export async function issueGuardianLink(
  client: SupabaseClient,
  guardianId: string,
  pageUrl: string,
): Promise<IssuedGuardianLink> {
  const { data, error } = await client.rpc('issue_guardian_link', { p_guardian_id: guardianId });
  if (error) {
    const hint = error.hint && /^[a-z_]{1,40}$/.test(error.hint) ? error.hint : null;
    throw new GuardianLinkError(error.code ?? 'unknown', hint);
  }
  const parsed = issuedSchema.safeParse(data);
  if (!parsed.success) throw new GuardianLinkError('unexpected_result', null);
  const [row] = parsed.data;
  return { url: guardianPageUrl(pageUrl, row!.token), expiresAt: row!.expires_at };
}
