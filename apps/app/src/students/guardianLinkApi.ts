import { GUARDIAN_TERMS_VERSION, guardianLinkErrorMessage } from '@futfuture/shared';
import { Linking } from 'react-native';
import { postApi } from '../lib/api';
import { supabase } from '../lib/supabase';
import type { Result } from '../classGroups/api';

// Link da página do responsável (tarefa 17), pela API com o token do usuário: o banco confere
// escola e papel (dono e admin).

export interface IssuedGuardianLink {
  /** Endereço com o token no fragmento. Vai direto para a mensagem; nunca é guardado. */
  url: string;
  expiresAt: string;
}

/** O que o responsável decidiu na página (tarefa 17, bloco 5), para a ficha do aluno. */
export interface GuardianConsentStatus {
  /** Quando aceitou os termos na versão atual; `null`: ainda não aceitou. */
  termsAcceptedAt: string | null;
  /** A última decisão sobre o WhatsApp automático; `null`: nunca decidiu (não autorizado). */
  whatsapp: { allowed: boolean; at: string } | null;
}

export interface GuardianLinkApi {
  /** Lê os consentimentos do responsável (dono e admin, pelo RLS de `consents`). */
  getConsentStatus?: (guardianId: string) => Promise<Result<GuardianConsentStatus>>;
  issueGuardianLink: (guardianId: string) => Promise<Result<IssuedGuardianLink>>;
  revokeGuardianLinks: (guardianId: string) => Promise<Result<{ revoked: number }>>;
  /** Abre o WhatsApp do próprio dono com a mensagem pronta. */
  openUrl: (url: string) => Promise<void>;
}

function errorCode(error: { status: number; code: string | null }): string | null {
  return error.status === 0 ? 'network' : error.code;
}

export const guardianLinkApi: GuardianLinkApi = {
  async getConsentStatus(guardianId) {
    const { data, error } = await supabase
      .from('consents')
      .select('kind, version, granted, created_at')
      .eq('guardian_id', guardianId)
      .order('created_at', { ascending: false })
      .limit(50);
    if (error) return { data: null, error: guardianLinkErrorMessage(null) };
    const rows = (data ?? []) as {
      kind: 'terms_privacy' | 'whatsapp_messages';
      version: string;
      granted: boolean;
      created_at: string;
    }[];
    const terms = rows.find(
      (row) => row.kind === 'terms_privacy' && row.version === GUARDIAN_TERMS_VERSION,
    );
    const whatsapp = rows.find((row) => row.kind === 'whatsapp_messages');
    return {
      data: {
        termsAcceptedAt: terms?.created_at ?? null,
        whatsapp: whatsapp ? { allowed: whatsapp.granted, at: whatsapp.created_at } : null,
      },
      error: null,
    };
  },
  async issueGuardianLink(guardianId) {
    const result = await postApi<IssuedGuardianLink>(`/guardians/${guardianId}/page-link`, {});
    if (result.error)
      return { data: null, error: guardianLinkErrorMessage(errorCode(result.error)) };
    return { data: result.data, error: null };
  },
  async revokeGuardianLinks(guardianId) {
    const result = await postApi<{ revoked: number }>(
      `/guardians/${guardianId}/page-link/revoke`,
      {},
    );
    if (result.error)
      return { data: null, error: guardianLinkErrorMessage(errorCode(result.error)) };
    return { data: result.data, error: null };
  },
  openUrl: async (url) => {
    await Linking.openURL(url);
  },
};
