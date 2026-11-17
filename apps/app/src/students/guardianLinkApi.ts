import { guardianLinkErrorMessage } from '@futfuture/shared';
import { Linking } from 'react-native';
import { postApi } from '../lib/api';
import type { Result } from '../classGroups/api';

// Link da página do responsável (tarefa 17), pela API com o token do usuário: o banco confere
// escola e papel (dono e admin).

export interface IssuedGuardianLink {
  /** Endereço com o token no fragmento. Vai direto para a mensagem; nunca é guardado. */
  url: string;
  expiresAt: string;
}

export interface GuardianLinkApi {
  issueGuardianLink: (guardianId: string) => Promise<Result<IssuedGuardianLink>>;
  revokeGuardianLinks: (guardianId: string) => Promise<Result<{ revoked: number }>>;
  /** Abre o WhatsApp do próprio dono com a mensagem pronta. */
  openUrl: (url: string) => Promise<void>;
}

function errorCode(error: { status: number; code: string | null }): string | null {
  return error.status === 0 ? 'network' : error.code;
}

export const guardianLinkApi: GuardianLinkApi = {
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
