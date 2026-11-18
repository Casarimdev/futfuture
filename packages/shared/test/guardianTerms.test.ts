import { describe, expect, it } from 'vitest';
import {
  GUARDIAN_PRIVACY_POLICY,
  GUARDIAN_TERMS_DRAFT,
  GUARDIAN_TERMS_OF_USE,
  GUARDIAN_TERMS_VERSION,
  GUARDIAN_WHATSAPP_CONSENT_TEXT,
  GUARDIAN_WHATSAPP_CONSENT_VERSION,
  fillSchoolName,
  guardianConsentRequestSchema,
} from '../src/guardianTerms';

const TOKEN = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJ0123_-9';

describe('textos dos termos (rascunho)', () => {
  it('versões no formato do banco e marcadas como rascunho', () => {
    for (const version of [GUARDIAN_TERMS_VERSION, GUARDIAN_WHATSAPP_CONSENT_VERSION]) {
      expect(version).toMatch(/^[a-z0-9.-]{1,40}$/);
      expect(version.startsWith('rascunho-')).toBe(true);
    }
    expect(GUARDIAN_TERMS_DRAFT).toBe(true);
  });

  it('põe o nome da escola em todos os textos', () => {
    const texts = [
      ...GUARDIAN_TERMS_OF_USE.paragraphs,
      ...GUARDIAN_PRIVACY_POLICY.paragraphs,
      GUARDIAN_WHATSAPP_CONSENT_TEXT,
    ].map((text) => fillSchoolName(text, ' Escolinha Fictícia '));
    expect(texts.join(' ')).not.toContain('{escola}');
    expect(fillSchoolName(GUARDIAN_WHATSAPP_CONSENT_TEXT, 'Escolinha Fictícia')).toContain(
      'da Escolinha Fictícia pelo WhatsApp',
    );
  });
});

describe('pedido do consentimento', () => {
  it('aceite, WhatsApp ou os dois; nunca vazio nem com campo a mais', () => {
    expect(
      guardianConsentRequestSchema.safeParse({ token: TOKEN, termsVersion: 'v1' }).success,
    ).toBe(true);
    expect(guardianConsentRequestSchema.safeParse({ token: TOKEN, whatsapp: false }).success).toBe(
      true,
    );
    expect(
      guardianConsentRequestSchema.safeParse({ token: TOKEN, termsVersion: 'v1', whatsapp: true })
        .success,
    ).toBe(true);
    expect(guardianConsentRequestSchema.safeParse({ token: TOKEN }).success).toBe(false);
    expect(
      guardianConsentRequestSchema.safeParse({ token: TOKEN, whatsapp: true, ip: 'x' }).success,
    ).toBe(false);
  });
});
