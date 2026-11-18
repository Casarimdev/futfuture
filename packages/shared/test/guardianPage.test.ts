import { describe, expect, it } from 'vitest';
import { overdueMessage } from '../src/finance';
import {
  guardianAnnouncementMeta,
  guardianAttendanceLine,
  guardianAttendanceSummary,
  guardianAttendanceTitle,
  guardianAttendanceSchema,
  guardianNoAttendance,
  guardianDueLabel,
  guardianInvoiceMonth,
  guardianInvoicesSchema,
  guardianPaidLabel,
  pixPayable,
  guardianLinkErrorMessage,
  guardianLinkExpiryLabel,
  guidedLinkStartLabel,
  withoutConsentLabel,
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
      school: {
        name: 'Escolinha Fictícia',
        brandColor: '#FACC15',
        timezone: 'America/Sao_Paulo',
        logoUrl: null,
      },
      guardian: { firstName: 'Marta' },
      children: [{ id: '11111111-1111-4111-8111-111111111111', firstName: 'Ana' }],
      expiresAt: '2026-12-17T13:00:00Z',
      consent: {
        termsVersion: 'rascunho-2026-11-17',
        termsAccepted: true,
        whatsappVersion: 'rascunho-2026-11-17',
        whatsappAllowed: false,
      },
      invoices: { today: '2026-11-17', open: [], paid: [] },
      attendance: { month: '2026-11-01', today: '2026-11-17', children: [] },
      announcements: { items: [] },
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

describe('presença e comunicados da página', () => {
  it('título, resumo e linha da presença', () => {
    expect(guardianAttendanceTitle('2026-11-01')).toBe('Presença em novembro');
    expect(guardianNoAttendance('2026-11-01')).toBe('Nenhuma chamada em novembro ainda.');
    const p = { status: 'present' };
    const a = { status: 'absent' };
    const e = { status: 'excused' };
    expect(guardianAttendanceSummary([p])).toBe('1 presença em 1 treino');
    expect(guardianAttendanceSummary([p, p, a])).toBe('2 presenças em 3 treinos');
    expect(guardianAttendanceSummary([p, e, a, e])).toBe(
      '1 presença em 4 treinos, 2 faltas justificadas',
    );
    expect(guardianAttendanceSummary([e])).toBe('0 presenças em 1 treino, 1 falta justificada');
    expect(guardianAttendanceLine({ date: '2026-11-02', classGroupName: 'Sub-11' })).toBe(
      'Seg, 2 nov · Sub-11',
    );
  });

  it('para quem foi o comunicado e quando, no fuso da escola', () => {
    const tz = 'America/Sao_Paulo';
    expect(
      guardianAnnouncementMeta(
        { classGroupNames: ['Sub-11'], sentAt: '2026-11-13T02:00:00Z' },
        tz,
        '2026-11-17',
      ),
    ).toBe('Para a turma Sub-11 · 12 de novembro');
    expect(
      guardianAnnouncementMeta(
        { classGroupNames: [], sentAt: '2026-11-12T15:00:00Z' },
        tz,
        '2026-11-17',
      ),
    ).toBe('Para toda a escola · 12 de novembro');
    expect(
      guardianAnnouncementMeta(
        { classGroupNames: ['Sub-13', 'Sub-11'], sentAt: '2025-12-12T15:00:00Z' },
        tz,
        '2026-11-17',
      ),
    ).toBe('Para as turmas Sub-11 e Sub-13 · 12 de dezembro de 2025');
  });

  it('o schema da presença recusa situação desconhecida', () => {
    const attendance = {
      month: '2026-11-01',
      today: '2026-11-17',
      children: [
        {
          id: '11111111-1111-4111-8111-111111111111',
          firstName: 'Ana',
          entries: [{ date: '2026-11-03', classGroupName: 'Sub-11', status: 'present' }],
        },
      ],
    };
    expect(guardianAttendanceSchema.safeParse(attendance).success).toBe(true);
    attendance.children[0]!.entries[0]!.status = 'late';
    expect(guardianAttendanceSchema.safeParse(attendance).success).toBe(false);
  });
});

describe('ainda não autorizaram o WhatsApp', () => {
  it('contagem e o botão do envio guiado', () => {
    expect(withoutConsentLabel(1)).toBe('1 responsável ainda não autorizou o WhatsApp.');
    expect(withoutConsentLabel(3)).toBe('3 responsáveis ainda não autorizaram o WhatsApp.');
    expect(guidedLinkStartLabel(1)).toBe('Mandar o link da página');
    expect(guidedLinkStartLabel(3)).toBe('Mandar o link da página para os 3');
  });

  it('texto do link sem os nomes dos alunos: "da escola"', () => {
    expect(
      guardianLinkMessage({
        guardianName: 'Marta Souza',
        schoolName: 'Escolinha Fictícia',
        childrenNames: [],
        link: 'http://x.test/responsavel#t',
        expiresAt: '2026-12-18T02:30:00Z',
        timeZone: 'America/Sao_Paulo',
      }),
    ).toBe(
      'Oi, Marta! Aqui é da Escolinha Fictícia. Pela página abaixo você acompanha as ' +
        'mensalidades, a presença e os comunicados da escola: http://x.test/responsavel#t ' +
        '(vale até 17/12).',
    );
  });
});
