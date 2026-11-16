import { describe, expect, it } from 'vitest';
import {
  NOTIFICATION_KINDS,
  NOTIFICATION_KIND_LABELS,
  NOTIFICATION_TEMPLATES,
  TEMPLATE_VARIABLES,
  addDays,
  channelsFor,
  daysBetween,
  fillTemplate,
  firstName,
  formatBRL,
  monthName,
  notificationKey,
  notificationKindFor,
  notificationsDue,
  overdueMessage,
  paidNoticeDue,
  reminderKindFor,
  renderNotification,
  schoolToday,
  templateIdFor,
  withinSendingHours,
  type NotificationData,
  type NotificationInvoice,
  type NotificationKind,
} from '../src';

const SP = 'America/Sao_Paulo';
const DUE = '2026-12-10';

const data: NotificationData = {
  guardianName: 'Maria Aparecida Souza',
  schoolName: 'Escolinha Fictícia FC',
  studentName: 'João Pedro Souza',
  dueDate: DUE,
  amountCents: 15000,
};

const LINK = 'https://futfuture.example/r/abc123';

describe('reminderKindFor: o lembrete de cada dia em volta do vencimento', () => {
  it.each([
    [-30, 'invoice_created'],
    [-4, 'invoice_created'],
    [-3, 'reminder_before'],
    [-1, 'reminder_before'],
    [0, 'due_today'],
    [1, 'overdue_1'],
    [6, 'overdue_1'],
    [7, 'overdue_7'],
    [14, 'overdue_7'],
    [15, 'overdue_15'],
    [21, 'overdue_15'],
    [22, null],
    [90, null],
  ] as const)('%i dias do vencimento → %s', (offset, kind) => {
    expect(reminderKindFor(DUE, addDays(DUE, offset))).toBe(kind);
  });

  it('conta dias de calendário através de mês e ano', () => {
    expect(daysBetween('2026-12-30', '2027-01-02')).toBe(3);
    expect(reminderKindFor('2027-01-02', '2026-12-30')).toBe('reminder_before');
    expect(reminderKindFor('2027-03-01', '2027-02-28')).toBe('reminder_before');
  });
});

describe('fuso da escola', () => {
  it('23h30 em São Paulo (02h30 UTC do dia seguinte) ainda é o dia de São Paulo', () => {
    const now = new Date('2026-12-11T02:30:00Z');
    const today = schoolToday(SP, now);
    expect(today).toBe('2026-12-10');
    expect(reminderKindFor(DUE, today)).toBe('due_today');
    // Em UTC já seria o dia seguinte.
    expect(reminderKindFor(DUE, schoolToday('UTC', now))).toBe('overdue_1');
  });

  it('meia-noite em São Paulo já é o dia seguinte', () => {
    const today = schoolToday(SP, new Date('2026-12-11T03:00:00Z'));
    expect(today).toBe('2026-12-11');
    expect(reminderKindFor(DUE, today)).toBe('overdue_1');
  });

  it('escola em outro fuso conta pelo relógio dela', () => {
    const now = new Date('2026-12-10T04:30:00Z'); // 00h30 em Manaus, 23h30 do dia 9 em Rio Branco
    expect(schoolToday('America/Manaus', now)).toBe('2026-12-10');
    expect(schoolToday('America/Rio_Branco', now)).toBe('2026-12-09');
    expect(reminderKindFor(DUE, schoolToday('America/Rio_Branco', now))).toBe('reminder_before');
  });
});

describe('simulação: uma cobrança do nascimento até 30 dias depois do vencimento', () => {
  function simulate(
    invoice: (today: string) => NotificationInvoice,
    from: string,
    to: string,
    email: string | null = null,
  ): string[] {
    const logged = new Set<string>();
    const sent: string[] = [];
    for (let today = from; today <= to; today = addDays(today, 1)) {
      // O job roda duas vezes por dia: a segunda não acha nada (a trava é a chave).
      for (let run = 0; run < 2; run++) {
        for (const due of notificationsDue(invoice(today), { email }, SP, today, logged)) {
          logged.add(notificationKey(due.kind, due.channel));
          sent.push(`${today} ${due.kind}/${due.channel}`);
        }
      }
    }
    return sent;
  }

  const open = (): NotificationInvoice => ({ status: 'pending', dueDate: DUE, paidAt: null });

  it('sai cada lembrete uma vez, no seu dia', () => {
    expect(simulate(open, addDays(DUE, -10), addDays(DUE, 30))).toEqual([
      '2026-11-30 invoice_created/whatsapp',
      '2026-12-07 reminder_before/whatsapp',
      '2026-12-10 due_today/whatsapp',
      '2026-12-11 overdue_1/whatsapp',
      '2026-12-17 overdue_7/whatsapp',
      '2026-12-25 overdue_15/whatsapp',
    ]);
  });

  it('com e-mail, cada lembrete sai nos dois canais', () => {
    const sent = simulate(open, addDays(DUE, -10), addDays(DUE, 30), 'resp@example.test');
    expect(sent).toHaveLength(12);
    expect(sent.filter((s) => s.endsWith('/email'))).toHaveLength(6);
  });

  it('cobrança que nasce a 2 dias do vencimento começa pelo lembrete antes do vencimento', () => {
    expect(simulate(open, addDays(DUE, -2), addDays(DUE, 0))).toEqual([
      '2026-12-08 reminder_before/whatsapp',
      '2026-12-10 due_today/whatsapp',
    ]);
  });

  it('pagamento interrompe e manda o aviso de pago uma vez', () => {
    const paidOn = addDays(DUE, 2);
    const invoice = (today: string): NotificationInvoice =>
      today < paidOn ? open() : { status: 'paid', dueDate: DUE, paidAt: `${paidOn}T15:00:00Z` };
    expect(simulate(invoice, addDays(DUE, -1), addDays(DUE, 30))).toEqual([
      '2026-12-09 reminder_before/whatsapp',
      '2026-12-10 due_today/whatsapp',
      '2026-12-11 overdue_1/whatsapp',
      '2026-12-12 paid/whatsapp',
    ]);
  });

  it('cancelada interrompe sem aviso', () => {
    const invoice = (today: string): NotificationInvoice =>
      today < DUE ? open() : { status: 'cancelled', dueDate: DUE, paidAt: null };
    expect(simulate(invoice, addDays(DUE, -3), addDays(DUE, 30))).toEqual([
      '2026-12-07 reminder_before/whatsapp',
    ]);
  });

  it('baixa por fora desfeita volta a receber só o que falta', () => {
    // Pago por fora no dia 0, desfeito no dia 8.
    const invoice = (today: string): NotificationInvoice => {
      if (today >= DUE && today < addDays(DUE, 8)) {
        return { status: 'paid_manual', dueDate: DUE, paidAt: `${DUE}T13:00:00Z` };
      }
      return { status: today < DUE ? 'pending' : 'overdue', dueDate: DUE, paidAt: null };
    };
    expect(simulate(invoice, addDays(DUE, -1), addDays(DUE, 30))).toEqual([
      '2026-12-09 reminder_before/whatsapp',
      '2026-12-10 paid/whatsapp',
      '2026-12-18 overdue_7/whatsapp',
      '2026-12-25 overdue_15/whatsapp',
    ]);
  });
});

describe('aviso de pagamento confirmado', () => {
  it('vale do dia do pagamento até 2 dias depois, no fuso da escola', () => {
    const paidAt = '2026-12-11T02:30:00Z'; // 23h30 do dia 10 em São Paulo
    expect(paidNoticeDue(paidAt, SP, '2026-12-10')).toBe(true);
    expect(paidNoticeDue(paidAt, SP, '2026-12-12')).toBe(true);
    expect(paidNoticeDue(paidAt, SP, '2026-12-13')).toBe(false);
    expect(paidNoticeDue(paidAt, SP, '2026-12-09')).toBe(false);
  });

  it('baixa por fora com data antiga não gera aviso', () => {
    const invoice: NotificationInvoice = {
      status: 'paid_manual',
      dueDate: DUE,
      paidAt: '2026-11-20T15:00:00Z',
    };
    expect(notificationKindFor(invoice, SP, '2026-12-10')).toBeNull();
  });
});

describe('withinSendingHours: o aviso do webhook só entre 08:00 e 21:00 no fuso da escola', () => {
  // São Paulo é UTC−3 (sem horário de verão).
  it.each([
    ['07:59', '10:59', false],
    ['08:00', '11:00', true],
    ['12:30', '15:30', true],
    ['21:00', '00:00', true],
    ['21:01', '00:01', false],
    ['03:00', '06:00', false],
  ])('%s em São Paulo → %s', (_local, utc, expected) => {
    const day = utc.startsWith('00') ? '2026-12-11' : '2026-12-10';
    expect(withinSendingHours(SP, new Date(`${day}T${utc}:00Z`))).toBe(expected);
  });

  it('21:00:59 ainda conta como 21:00', () => {
    expect(withinSendingHours(SP, new Date('2026-12-11T00:00:59Z'))).toBe(true);
  });

  it('o mesmo instante vale diferente em outro fuso', () => {
    const now = new Date('2026-12-10T11:30:00Z'); // 08:30 em São Paulo, 06:30 em Rio Branco
    expect(withinSendingHours(SP, now)).toBe(true);
    expect(withinSendingHours('America/Rio_Branco', now)).toBe(false);
  });
});

describe('canais', () => {
  it('WhatsApp sempre; e-mail só quando há', () => {
    expect(channelsFor({ email: null })).toEqual(['whatsapp']);
    expect(channelsFor({ email: '  ' })).toEqual(['whatsapp']);
    expect(channelsFor({ email: 'a@example.test' })).toEqual(['whatsapp', 'email']);
  });

  it('o que já está no registro não volta', () => {
    const invoice: NotificationInvoice = { status: 'pending', dueDate: DUE, paidAt: null };
    const logged = new Set([notificationKey('due_today', 'whatsapp')]);
    expect(notificationsDue(invoice, { email: 'a@example.test' }, SP, DUE, logged)).toEqual([
      { kind: 'due_today', channel: 'email' },
    ]);
  });
});

describe('textos', () => {
  const kinds = NOTIFICATION_KINDS as readonly NotificationKind[];
  const EMOJI = /\p{Extended_Pictographic}/u;
  const SHORTENERS = /bit\.ly|tinyurl|goo\.gl|t\.co\/|is\.gd|cutt\.ly|encurtador/i;

  it('o texto aprovado, letra por letra', () => {
    expect(renderNotification('invoice_created', data, null).text).toBe(
      'Oi, Maria! Aqui é da Escolinha Fictícia FC. A mensalidade de dezembro de João já está disponível, no valor de R$\u00a0150,00, com vencimento no dia 10. Qualquer dúvida, é só falar.',
    );
    expect(renderNotification('reminder_before', data, LINK).text).toBe(
      `Oi, Maria! Aqui é da Escolinha Fictícia FC. A mensalidade de dezembro de João vence no dia 10, no valor de R$\u00a0150,00. Se já pagou, pode desconsiderar. Para pagar pelo Pix, acesse: ${LINK}`,
    );
    expect(renderNotification('due_today', data, null).text).toBe(
      'Oi, Maria! Aqui é da Escolinha Fictícia FC. A mensalidade de dezembro de João vence hoje, no valor de R$\u00a0150,00. Se já pagou, pode desconsiderar. Qualquer dúvida, é só falar.',
    );
    expect(renderNotification('paid', data, LINK).text).toBe(
      'Oi, Maria! Aqui é da Escolinha Fictícia FC. Recebemos o pagamento da mensalidade de dezembro de João, no valor de R$\u00a0150,00. Agradecemos!',
    );
  });

  it('o atraso sem link é a mensagem de cobrança já aprovada', () => {
    // O texto aprovado na tarefa 10, como era montado antes.
    const approved = (d: NotificationData) =>
      `Oi, ${firstName(d.guardianName)}! Aqui é da ${d.schoolName.trim()}. ` +
      `A mensalidade de ${monthName(d.dueDate)} de ${firstName(d.studentName)} ` +
      `venceu no dia ${Number(d.dueDate.slice(8, 10))}, no valor de ${formatBRL(d.amountCents)}. ` +
      'Se já pagou, pode desconsiderar. Qualquer dúvida, é só falar.';
    for (const d of [
      data,
      { ...data, dueDate: '2026-02-01', amountCents: 9990 },
      { ...data, schoolName: ' Escola Fictícia ', guardianName: 'Ana', studentName: 'Bia' },
    ]) {
      for (const kind of ['overdue_1', 'overdue_7', 'overdue_15'] as const) {
        expect(renderNotification(kind, d, null).text).toBe(approved(d));
      }
      expect(overdueMessage(d)).toBe(approved(d));
    }
  });

  it('com link, o link é o fim do texto; sem link, nenhum link', () => {
    for (const kind of kinds) {
      const withLink = renderNotification(kind, data, LINK).text;
      const without = renderNotification(kind, data, null).text;
      if (kind === 'paid') {
        expect(withLink).toBe(without);
      } else {
        expect(withLink.endsWith(`acesse: ${LINK}`)).toBe(true);
      }
      expect(without).not.toMatch(/https?:/);
    }
  });

  it('nenhum template sem variável, com emoji, encurtador, quebra de linha ou chave sobrando', () => {
    for (const template of Object.values(NOTIFICATION_TEMPLATES)) {
      for (const text of [template.withLink, template.withoutLink, template.subject]) {
        expect(text).not.toMatch(EMOJI);
        expect(text).not.toMatch(SHORTENERS);
        expect(text).not.toMatch(/\n/);
        for (const [, name] of text.matchAll(/\{([^}]*)\}/g)) {
          expect(TEMPLATE_VARIABLES as readonly string[]).toContain(name);
        }
      }
      expect(template.withoutLink).not.toContain('{link}');
    }
    for (const kind of kinds) {
      for (const link of [LINK, null]) {
        const { text, subject } = renderNotification(kind, data, link);
        expect(text).not.toMatch(/[{}]/);
        expect(subject).not.toMatch(/[{}]/);
        expect(text.length).toBeLessThanOrEqual(1024);
      }
    }
  });

  it('nomes com espaços e quebras viram uma linha; chaves num nome não viram variável', () => {
    const { text } = renderNotification(
      'due_today',
      { ...data, schoolName: '  Escola\n  {link}  FC ', guardianName: '\n Ana  Maria' },
      null,
    );
    expect(text.startsWith('Oi, Ana! Aqui é da Escola {link} FC. ')).toBe(true);
  });

  it('variável sem valor é erro', () => {
    expect(() => fillTemplate('Oi, {responsavel}', {})).toThrow();
    expect(() => fillTemplate('Oi, {desconhecida}', { responsavel: 'A' })).toThrow();
  });

  it('assunto do e-mail de cada tipo', () => {
    expect(kinds.map((k) => renderNotification(k, data, null).subject)).toEqual([
      'Mensalidade de dezembro de João',
      'A mensalidade de dezembro vence no dia 10',
      'A mensalidade de dezembro vence hoje',
      'A mensalidade de dezembro está em aberto',
      'A mensalidade de dezembro está em aberto',
      'A mensalidade de dezembro está em aberto',
      'Pagamento recebido: mensalidade de dezembro',
    ]);
  });

  it('1, 7 e 15 dias usam o mesmo template; todo tipo tem rótulo', () => {
    expect(templateIdFor('overdue_7')).toBe('overdue');
    expect(templateIdFor('due_today')).toBe('due_today');
    for (const kind of kinds) expect(NOTIFICATION_KIND_LABELS[kind]).toBeTruthy();
  });
});
