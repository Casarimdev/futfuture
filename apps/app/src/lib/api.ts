import { readApiUrl } from './env';
import { supabase } from './supabase';

/** Resposta da API: os dados, ou o status (0 = não chegou ao servidor) e o código de erro. */
export type ApiResult<T> =
  { data: T; error: null } | { data: null; error: { status: number; code: string | null } };

/**
 * POST na API com o token do usuário logado. O corpo de erro da API traz só um código
 * (`{ error: 'forbidden' }`); quem chama traduz o código numa frase.
 */
export function postApi<T>(path: string, body: unknown): Promise<ApiResult<T>> {
  return sendApi<T>('POST', path, body);
}

/** PUT na API (gravar a configuração de algo, ex.: a mensalidade), como o `postApi`. */
export function putApi<T>(path: string, body: unknown): Promise<ApiResult<T>> {
  return sendApi<T>('PUT', path, body);
}

async function sendApi<T>(
  method: 'POST' | 'PUT',
  path: string,
  body: unknown,
): Promise<ApiResult<T>> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { data: null, error: { status: 401, code: 'unauthorized' } };

  let response: Response;
  try {
    response = await fetch(`${readApiUrl()}${path}`, {
      method,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
  } catch {
    return { data: null, error: { status: 0, code: null } };
  }

  let json: unknown = null;
  try {
    json = await response.json();
  } catch {
    // Resposta sem JSON (ex.: proxy no meio do caminho): fica só o status.
  }
  if (!response.ok) {
    const code =
      typeof json === 'object' && json !== null && 'error' in json && typeof json.error === 'string'
        ? json.error
        : null;
    return { data: null, error: { status: response.status, code } };
  }
  return { data: json as T, error: null };
}
