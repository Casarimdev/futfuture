import {
  guardianConsentResultSchema,
  guardianPageSchema,
  type GuardianConsentResult,
  type GuardianPage,
} from '@futfuture/shared';
import { readApiUrl } from '../lib/env';

// Página do responsável (tarefa 17). Sem login e sem o cliente do Supabase: o token vai no corpo
// do POST /guardian-page da API, nunca na URL. Sem cookie, sem cache e sem referrer.

export type GuardianPageLoad =
  | { status: 'ready'; page: GuardianPage }
  | { status: 'invalid' }
  | { status: 'limited' }
  | { status: 'network' }
  | { status: 'error' };

export type FetchGuardianPage = (token: string) => Promise<GuardianPageLoad>;

export const fetchGuardianPage: FetchGuardianPage = async (token) => {
  let url: string;
  try {
    url = `${readApiUrl()}/guardian-page`;
  } catch {
    // .env sem EXPO_PUBLIC_API_URL: não é falta de internet.
    return { status: 'error' };
  }
  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token }),
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
    });
  } catch {
    return { status: 'network' };
  }
  if (response.status === 404) return { status: 'invalid' };
  if (response.status === 429) return { status: 'limited' };
  if (!response.ok) return { status: 'error' };
  try {
    const parsed = guardianPageSchema.safeParse(await response.json());
    return parsed.success ? { status: 'ready', page: parsed.data } : { status: 'error' };
  } catch {
    return { status: 'error' };
  }
};

export type GuardianConsentOutcome =
  | { status: 'ok'; result: GuardianConsentResult }
  | { status: 'invalid' }
  | { status: 'limited' }
  | { status: 'outdated' }
  | { status: 'network' }
  | { status: 'error' };

export type PostGuardianConsent = (
  token: string,
  input: { termsVersion?: string; whatsapp?: boolean },
) => Promise<GuardianConsentOutcome>;

/** O aceite dos termos e a decisão do WhatsApp (POST /guardian-page/consent), como a leitura. */
export const postGuardianConsent: PostGuardianConsent = async (token, input) => {
  let url: string;
  try {
    url = `${readApiUrl()}/guardian-page/consent`;
  } catch {
    return { status: 'error' };
  }
  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token, ...input }),
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
    });
  } catch {
    return { status: 'network' };
  }
  if (response.status === 404) return { status: 'invalid' };
  if (response.status === 429) return { status: 'limited' };
  if (response.status === 409) return { status: 'outdated' };
  if (!response.ok) return { status: 'error' };
  try {
    const parsed = guardianConsentResultSchema.safeParse(await response.json());
    return parsed.success ? { status: 'ok', result: parsed.data } : { status: 'error' };
  } catch {
    return { status: 'error' };
  }
};
