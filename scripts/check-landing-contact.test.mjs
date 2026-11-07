import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { isBrazilPhone, landingContact } from './check-landing-contact.mjs';

const script = fileURLToPath(new URL('./check-landing-contact.mjs', import.meta.url));

describe('check-landing-contact', () => {
  it('aceita WhatsApp em qualquer formato brasileiro e prefere ele ao e-mail', () => {
    assert.equal(isBrazilPhone('(12) 99123-4567'), true);
    assert.equal(isBrazilPhone('+55 12 99123-4567'), true);
    assert.equal(isBrazilPhone('123'), false);
    assert.equal(
      landingContact({
        EXPO_PUBLIC_CONTACT_WHATSAPP: '12991234567',
        EXPO_PUBLIC_CONTACT_EMAIL: 'contato@futfuture.test',
      }),
      'whatsapp',
    );
  });

  it('sem WhatsApp válido, usa o e-mail', () => {
    assert.equal(
      landingContact({
        EXPO_PUBLIC_CONTACT_WHATSAPP: '123',
        EXPO_PUBLIC_CONTACT_EMAIL: 'a@b.test',
      }),
      'email',
    );
  });

  it('sem nenhum contato válido, não há destino', () => {
    assert.equal(landingContact({}), null);
    assert.equal(landingContact({ EXPO_PUBLIC_CONTACT_EMAIL: 'sem-arroba' }), null);
  });

  it('pela linha de comando, falha sem contato e passa com um', () => {
    const base = {
      ...process.env,
      EXPO_PUBLIC_CONTACT_WHATSAPP: ' ',
      EXPO_PUBLIC_CONTACT_EMAIL: ' ',
    };
    const fail = spawnSync(process.execPath, [script], { env: base, encoding: 'utf8' });
    assert.equal(fail.status, 1);
    assert.match(fail.stderr, /não pode ser publicada sem contato/);

    const ok = spawnSync(process.execPath, [script], {
      env: { ...base, EXPO_PUBLIC_CONTACT_EMAIL: 'contato@futfuture.test' },
      encoding: 'utf8',
    });
    assert.equal(ok.status, 0);
    assert.match(ok.stdout, /e-mail/);
  });
});
