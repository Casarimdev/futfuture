import { NETWORK_ERROR_MESSAGE, UNKNOWN_ERROR_MESSAGE } from './authErrors';

/** O que o Supabase devolve num erro de banco (`PostgrestError`): sem depender da biblioteca. */
export interface DbErrorLike {
  code?: string;
  hint?: string;
}

/** `hint` que o `create_school` usa quando o usuário já é dono de uma escola. */
export const ALREADY_OWNER_HINT = 'already_owner';

const CHECK_VIOLATION = '23514';

export function isAlreadyOwnerError(error: DbErrorLike): boolean {
  return error.hint === ALREADY_OWNER_HINT;
}

/**
 * Traduz um erro do `create_school` numa frase para o dono. `status` é o da resposta:
 * 0 quando a requisição nem chegou ao servidor.
 */
export function createSchoolErrorMessage(error: DbErrorLike, status?: number): string {
  if (status === 0) {
    return NETWORK_ERROR_MESSAGE;
  }
  // O formulário já valida; isto cobre o que só o banco pega (formato do telefone ou do estado).
  if (error.code === CHECK_VIOLATION) {
    return 'Confira o telefone (com DDD) e o estado (sigla, ex.: SP) e tente de novo.';
  }
  return UNKNOWN_ERROR_MESSAGE;
}
