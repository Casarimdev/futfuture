import type { SupabaseClient } from '@supabase/supabase-js';
import { GuardianLinkError, issueGuardianLink } from '../guardianLinks/issue';

/** Quem recebe e qual comunicado: o link pessoal do responsável leva ao texto completo. */
export interface AnnouncementLinkInput {
  schoolId: string;
  guardianId: string;
  announcementId: string;
}

export type AnnouncementLinkFor = (input: AnnouncementLinkInput) => Promise<string | null>;

/** Sem link: o aviso sai na versão sem link. Padrão quando ninguém liga o link. */
export const announcementLinkFor: AnnouncementLinkFor = async () => null;

/**
 * Link do aviso do comunicado (tarefa 17): um link pessoal novo por mensagem
 * (issue_guardian_link), para a página do responsável, que mostra o comunicado inteiro.
 * `client`: o do dono ou admin (rota do comunicado) ou o da service role (job). Se a emissão
 * falhar, devolve `null` (o aviso sai na versão sem link) e `onError` recebe só o código.
 */
export function createAnnouncementLinkFor(
  client: SupabaseClient,
  pageUrl: string,
  onError: (input: AnnouncementLinkInput, code: string) => void = () => undefined,
): AnnouncementLinkFor {
  return async (input) => {
    try {
      return (await issueGuardianLink(client, input.guardianId, pageUrl)).url;
    } catch (error) {
      onError(input, error instanceof GuardianLinkError ? (error.hint ?? error.code) : 'unknown');
      return null;
    }
  };
}
