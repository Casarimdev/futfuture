import { contactAction } from '../src/landing/contact';
import { readContact } from '../src/lib/env';

const extra = (env: Record<string, string>) => ({ publicEnv: env });

describe('readContact', () => {
  it('normaliza o WhatsApp para E.164 e aceita o e-mail', () => {
    expect(
      readContact(
        extra({
          EXPO_PUBLIC_CONTACT_WHATSAPP: '(12) 99123-4567',
          EXPO_PUBLIC_CONTACT_EMAIL: 'contato@futfuture.test',
        }),
      ),
    ).toEqual({ whatsapp: '+5512991234567', email: 'contato@futfuture.test' });
  });

  it('vazio ou inválido vira null, sem erro', () => {
    expect(readContact(extra({}))).toEqual({ whatsapp: null, email: null });
    expect(
      readContact(
        extra({ EXPO_PUBLIC_CONTACT_WHATSAPP: '123', EXPO_PUBLIC_CONTACT_EMAIL: 'sem-arroba' }),
      ),
    ).toEqual({ whatsapp: null, email: null });
  });
});

describe('contactAction', () => {
  it('com WhatsApp: "Chamar no WhatsApp" com a mensagem pronta', () => {
    const action = contactAction({ whatsapp: '+5512991234567', email: 'contato@futfuture.test' });
    expect(action?.kind).toBe('whatsapp');
    expect(action?.label).toBe('Chamar no WhatsApp');
    expect(action?.href).toMatch(/^https:\/\/wa\.me\/5512991234567\?text=Ol%C3%A1/);
  });

  it('só com e-mail: "Quero ser piloto" abre o e-mail', () => {
    const action = contactAction({ whatsapp: null, email: 'contato@futfuture.test' });
    expect(action).toEqual({
      kind: 'email',
      label: 'Quero ser piloto',
      href: expect.stringMatching(/^mailto:contato@futfuture\.test\?subject=Quero%20ser/),
    });
  });

  it('sem nenhum dos dois: nada', () => {
    expect(contactAction({ whatsapp: null, email: null })).toBeNull();
  });
});
