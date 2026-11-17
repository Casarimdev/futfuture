import { describe, expect, it } from 'vitest';
import { overdueMessage } from '../src/finance';
import {
  guardianDueLabel,
  guardianInvoiceMonth,
  guardianInvoicesSchema,
  guardianPaidLabel,
  pixPayable,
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
      invoices: { today: '2026-11-17', open: [], paid: [] },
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

describe('cobranças da página', () => {
  const TODAY = '2026-11-17';

  it('mês da mensalidade, com o ano só quando é outro', () => {
    expect(guardianInvoiceMonth('2026-11-01', TODAY)).toBe('Mensalidade de novembro');
    expect(guardianInvoiceMonth('2025-12-01', TODAY)).toBe('Mensalidade de dezembro de 2025');
  });

  it('vencimento: hoje, futuro e passado', () => {
    expect(guardianDueLabel(TODAY, TODAY)).toBe('Vence hoje');
    expect(guardianDueLabel('2026-12-10', TODAY)).toBe('Vence em 10 de dezembro');
    expect(guardianDueLabel('2026-11-10', TODAY)).toBe('Venceu em 10 de novembro');
    expect(guardianDueLabel('2025-12-10', TODAY)).toBe('Venceu em 10 de dezembro de 2025');
  });

  it('Pix pagável: existe e não venceu', () => {
    const now = new Date('2026-11-17T12:00:00Z');
    expect(pixPayable({ pixCopyPaste: 'PIX', pixExpiresAt: null }, now)).toBe(true);
    expect(pixPayable({ pixCopyPaste: 'PIX', pixExpiresAt: '2026-11-18T00:00:00Z' }, now)).toBe(
      true,
    );
    expect(pixPayable({ pixCopyPaste: 'PIX', pixExpiresAt: '2026-11-17T11:59:59Z' }, now)).toBe(
      false,
    );
    expect(pixPayable({ pixCopyPaste: null, pixExpiresAt: null }, now)).toBe(false);
  });

  it('data do pagamento no fuso da escola', () => {
    expect(guardianPaidLabel('2026-11-06T02:00:00Z', 'America/Sao_Paulo')).toBe('Pago em 05/11');
  });

  it('o schema recusa situação que não é em aberto', () => {
    const invoices = {
      today: TODAY,
      open: [
        {
          id: '11111111-1111-4111-8111-111111111111',
          studentFirstName: 'Ana',
          referenceMonth: '2026-11-01',
          dueDate: '2026-11-10',
          amountCents: 15000,
          status: 'pending',
          pixCopyPaste: 'FUTFUTURE-PIX-FICTICIO-1',
          pixExpiresAt: '2026-12-10T02:59:59+00:00',
        },
      ],
      paid: [],
    };
    expect(guardianInvoicesSchema.safeParse(invoices).success).toBe(true);
    expect(
      guardianInvoicesSchema.safeParse({
        ...invoices,
        open: [{ ...invoices.open[0], status: 'paid' }],
      }).success,
    ).toBe(false);
  });
});

describe('cobrança com o link (dono)', () => {
  it('overdueMessage sem link e com link', () => {
    const input = {
      guardianName: 'Marta Souza',
      schoolName: 'Escolinha Fictícia',
      studentName: 'Ana Souza',
      dueDate: '2026-11-10',
      amountCents: 15000,
    };
    const link = 'http://localhost:8081/responsavel#abc';
    expect(overdueMessage(input)).not.toContain(link);
    expect(overdueMessage(input, link)).toContain(link);
  });
});
