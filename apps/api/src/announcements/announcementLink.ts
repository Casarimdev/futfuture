/** Quem recebe e qual comunicado: o link pessoal do responsável leva ao texto completo. */
export interface AnnouncementLinkInput {
  schoolId: string;
  guardianId: string;
  announcementId: string;
}

export type AnnouncementLinkFor = (input: AnnouncementLinkInput) => Promise<string | null>;

/**
 * Link que vai no aviso do comunicado. Hoje devolve `null` e o aviso sai na versão sem link:
 * a página do responsável (link pessoal com token seguro e expirável, que mostra os
 * comunicados) é da tarefa 17, que liga esta função, como o `paymentLinkFor`.
 */
export const announcementLinkFor: AnnouncementLinkFor = async () => null;
