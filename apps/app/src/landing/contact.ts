import { whatsAppLink } from '@futfuture/shared';
import type { PublicContact } from '../lib/env';

export interface ContactAction {
  kind: 'whatsapp' | 'email';
  label: string;
  href: string;
}

const MESSAGE = 'Olá! Quero ser uma escolinha piloto do FUTFuture.';

/**
 * Botão de contato da landing (decisão do Lucas, 06/11): WhatsApp se houver número; senão,
 * "Quero ser piloto" por e-mail; sem nenhum dos dois, nada (o botão some).
 */
export function contactAction(contact: PublicContact): ContactAction | null {
  if (contact.whatsapp) {
    return {
      kind: 'whatsapp',
      label: 'Chamar no WhatsApp',
      href: whatsAppLink(contact.whatsapp, MESSAGE),
    };
  }
  if (contact.email) {
    const subject = encodeURIComponent('Quero ser escolinha piloto');
    const body = encodeURIComponent(MESSAGE);
    return {
      kind: 'email',
      label: 'Quero ser piloto',
      href: `mailto:${contact.email}?subject=${subject}&body=${body}`,
    };
  }
  return null;
}
