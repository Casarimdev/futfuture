import { describe, expect, it } from 'vitest';
import {
  guardianLinkErrorMessage,
  guardianLinkExpiryLabel,
  guardianLinkMessage,
  guardianPageRequestSchema,
  guardianPageSchema,
  guardianPageUrl,
  isGuardianLinkToken,
  tokenFromHash,
} from '../src/guardianPage';

const TOKEN = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJ0123_-9';

describe('token e endereço', () => {
  it('aceita só 43 caracteres de base64url', () => {
    expect(isGuardianLinkToken(TOKEN)).toBe(true);
    expect(isGuardianLinkToken(TOKEN.slice(1))).toBe(false);
    expect(isGuardianLinkToken(`${TOKEN}a`)).toBe(false);
    expect(isGuardianLinkToken(TOKEN.replace('a', '+'))).toBe(false);
    expect(isGuardianLinkToken(null)).toBe(false);
  });

  it('o token vai no fragmento, nunca no caminho ou na query', () => {
    expect(guardianPageUrl('http://localhost:8081/responsavel', TOKEN)).toBe(
      `http://localhost:8081/responsavel#${TOKEN}`,
    );
    expect(guardianPageUrl('https://site.test/responsavel#velho', TOKEN)).toBe(
      `https://site.test/responsavel#${TOKEN}`,
    );
  });

  it('lê o token do location.hash', () => {
    expect(tokenFromHash(`#${TOKEN}`)).toBe(TOKEN);
    expect(tokenFromHash(TOKEN)).toBe(TOKEN);
    expect(tokenFromHash('')).toBeNull();
    expect(tokenFromHash('#curto')).toBeNull();
  });

  it('o corpo do pedido só tem o token', () => {
    expect(guardianPageRequestSchema.safeParse({ token: TOKEN }).success).toBe(true);
    expect(guardianPageRequestSchema.safeParse({ token: TOKEN, extra: 1 }).success).toBe(false);
    expect(guardianPageRequestSchema.safeParse({ token: 'x'.repeat(129) }).success).toBe(false);
  });
});

describe('resposta da página', () => {
  it('confere o formato', () => {
    const page = {
      school: { name: 'Escolinha Fictícia', brandColor: '#FACC15', timezone: 'America/Sao_Paulo' },
      guardian: { firstName: 'Marta' },
      children: [{ id: '11111111-1111-4111-8111-111111111111', firstName: 'Ana' }],
      expiresAt: '2026-12-17T13:00:00Z',
    };
    expect(guardianPageSchema.parse(page)).toEqual(page);
    expect(
      guardianPageSchema.safeParse({ ...page, school: { ...page.school, brandColor: 'red' } })
        .success,
    ).toBe(false);
  });
});

describe('texto do "Enviar link da página"', () => {
  it('usa primeiros nomes e a validade no fuso da escola', () => {
    expect(
      guardianLinkMessage({
        guardianName: '  Marta Fictícia Souza ',
        schoolName: 'Escolinha Fictícia',
        childrenNames: ['Ana Clara Souza', 'Bruno Souza'],
        link: `http://localhost:8081/responsavel#${TOKEN}`,
        // 02:30 UTC do dia 18 ainda é dia 17 em São Paulo.
        expiresAt: '2026-12-18T02:30:00Z',
        timeZone: 'America/Sao_Paulo',
      }),
    ).toBe(
      'Oi, Marta! Aqui é da Escolinha Fictícia. Pela página abaixo você acompanha as ' +
        'mensalidades, a presença e os comunicados de Ana e Bruno: ' +
        `http://localhost:8081/responsavel#${TOKEN} (vale até 17/12).`,
    );
  });

  it('a data muda com o fuso', () => {
    expect(guardianLinkExpiryLabel('2026-12-18T02:30:00Z', 'America/Sao_Paulo')).toBe('17/12');
    expect(guardianLinkExpiryLabel('2026-12-18T02:30:00Z', 'UTC')).toBe('18/12');
  });

  it('erros com o que fazer', () => {
    expect(guardianLinkErrorMessage('forbidden')).toMatch(/dono e o administrador/);
    expect(guardianLinkErrorMessage('network')).toMatch(/conexão/);
    expect(guardianLinkErrorMessage(null)).toMatch(/Tente de novo/);
  });
});
