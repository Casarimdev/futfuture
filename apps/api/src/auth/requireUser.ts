import type { SupabaseClient } from '@supabase/supabase-js';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { AuthUser, UserAuth } from './userAuth';

declare module 'fastify' {
  interface FastifyRequest {
    /** Usuário logado. Só existe nas rotas protegidas (depois do `requireUser`). */
    user: AuthUser | null;
    /** Cliente do Supabase com o token do usuário. Nunca a service role. */
    supabase: SupabaseClient | null;
  }
}

export const UNAUTHORIZED_BODY = {
  error: 'unauthorized',
  message: 'Sua sessão expirou. Entre de novo.',
} as const;

function bearerToken(header: string | undefined): string | null {
  const match = header?.match(/^Bearer\s+(\S+)\s*$/i);
  return match?.[1] ?? null;
}

/** `preHandler` das rotas protegidas: sem token válido, responde 401. */
export function requireUser(auth: UserAuth) {
  return async function (request: FastifyRequest, reply: FastifyReply) {
    const token = bearerToken(request.headers.authorization);
    const user = token ? await auth.verifyToken(token) : null;
    if (!token || !user) {
      return reply.code(401).send(UNAUTHORIZED_BODY);
    }
    request.user = user;
    request.supabase = auth.clientFor(token);
  };
}

/** Usuário da requisição numa rota protegida. */
export function authedUser(request: FastifyRequest): AuthUser {
  if (!request.user) {
    throw new Error('Rota protegida registrada sem o requireUser.');
  }
  return request.user;
}
