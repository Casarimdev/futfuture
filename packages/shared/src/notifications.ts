import { addDays, monthName, schoolToday } from './attendance';
import { firstName } from './attendanceStreak';
import { schoolTime } from './home';
import { formatBRL } from './money';

// Notificações de cobrança (tarefa 14). Regras puras: o job send-reminders decide aqui que
// mensagem cada cobrança recebe hoje (no fuso da escola) e monta o texto. A trava que impede o
// mesmo lembrete de sair duas vezes fica no banco (notification_log, claim_notifications).

export const NOTIFICATION_KINDS = [
  'invoice_created',
  'reminder_before',
  'due_today',
  'overdue_1',
  'overdue_7',
  'overdue_15',
  'paid',
] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];
export type ReminderKind = Exclude<NotificationKind, 'paid'>;

export const NOTIFICATION_CHANNELS = ['whatsapp', 'email'] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

/** Rótulos do painel "quem não recebeu". */
export const NOTIFICATION_KIND_LABELS: Record<NotificationKind, string> = {
  invoice_created: 'Cobrança criada',
  reminder_before: 'Lembrete antes do vencimento',
  due_today: 'Vencimento hoje',
  overdue_1: '1 dia de atraso',
  overdue_7: '7 dias de atraso',
  overdue_15: '15 dias de atraso',
  paid: 'Pagamento confirmado',
};

export const NOTIFICATION_CHANNEL_LABELS: Record<NotificationChannel, string> = {
  whatsapp: 'WhatsApp',
  email: 'E-mail',
};

// ---------------------------------------------------------------------------
// Que mensagem vale hoje
// ---------------------------------------------------------------------------

const DAY_MS = 86_400_000;

/** `today − date` em dias de calendário (negativo antes). Datas "YYYY-MM-DD". */
export function daysBetween(date: string, today: string): number {
  return Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / DAY_MS);
}

/** Último dia (depois do vencimento) em que o lembrete de 15 dias ainda sai. */
export const LAST_REMINDER_DAY = 21;

/**
 * O lembrete do dia, com `today` no fuso da escola (`schoolToday`). Sai só o tipo do dia: um
 * tipo que ficou para trás não sai atrasado, e o de 15 dias tem uma semana de folga.
 *   até 4 dias antes → criada; 3 a 1 dia antes → antes do vencimento; no dia;
 *   1 a 6 depois → 1 dia; 7 a 14 → 7 dias; 15 a 21 → 15 dias; depois, nada.
 */
export function reminderKindFor(dueDate: string, today: string): ReminderKind | null {
  const d = daysBetween(dueDate, today);
  if (d <= -4) return 'invoice_created';
  if (d <= -1) return 'reminder_before';
  if (d === 0) return 'due_today';
  if (d <= 6) return 'overdue_1';
  if (d <= 14) return 'overdue_7';
  if (d <= LAST_REMINDER_DAY) return 'overdue_15';
  return null;
}

/** Dias (depois do dia do pagamento, no fuso da escola) em que o aviso de pago ainda sai. */
export const PAID_NOTICE_MAX_DAYS = 2;

/** O aviso de pagamento confirmado ainda vale: pago hoje ou até 2 dias atrás, no fuso da escola. */
export function paidNoticeDue(paidAt: string | Date, timeZone: string, today: string): boolean {
  const paidOn = schoolToday(timeZone, new Date(paidAt));
  const d = daysBetween(paidOn, today);
  return d >= 0 && d <= PAID_NOTICE_MAX_DAYS;
}

/** Horário em que o webhook pode mandar o aviso de pago na hora (no fuso da escola). */
export const SENDING_HOURS = { start: '08:00', end: '21:00' } as const;

/**
 * Entre 08:00 e 21:00 (inclusive, por hora e minuto) no fuso da escola. Fora disso o aviso do
 * webhook fica para o job seguinte, que ainda está dentro da janela do `paidNoticeDue`.
 */
export function withinSendingHours(timeZone: string, now: Date = new Date()): boolean {
  const time = schoolTime(timeZone, now).slice(0, 5);
  return time >= SENDING_HOURS.start && time <= SENDING_HOURS.end;
}

/** Milissegundos do relógio de parede de `timeZone` no instante `ms`, como se fosse UTC. */
function wallClockMs(ms: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(ms));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    get('hour'),
    get('minute'),
    get('second'),
  );
}

/** O instante em que o relógio de `timeZone` marca `time` ("HH:MM") no dia `date` (YYYY-MM-DD). */
export function zonedDateTime(date: string, time: string, timeZone: string): Date {
  const [year = 0, month = 1, day = 1] = date.split('-').map(Number);
  const [hour = 0, minute = 0] = time.split(':').map(Number);
  const wall = Date.UTC(year, month - 1, day, hour, minute);
  let guess = wall;
  // Duas voltas acertam o deslocamento do fuso (e a troca de horário de verão, onde houver).
  for (let i = 0; i < 2; i += 1) guess = wall - (wallClockMs(guess, timeZone) - guess);
  return new Date(guess);
}

/**
 * Quando a mensagem automática de um comunicado pode sair (tarefa 16): agora, se está entre
 * 08:00 e 21:00 no fuso da escola; antes das 08:00, hoje às 08:00; depois das 21:00, amanhã às
 * 08:00. A mesma regra está no banco (`announcement_send_at`), testada com os mesmos casos
 * (`test/fixtures/sendingTimeCases.ts`).
 */
export function nextSendingTime(timeZone: string, now: Date = new Date()): Date {
  if (withinSendingHours(timeZone, now)) return now;
  const today = schoolToday(timeZone, now);
  const beforeStart = schoolTime(timeZone, now).slice(0, 5) < SENDING_HOURS.start;
  return zonedDateTime(beforeStart ? today : addDays(today, 1), SENDING_HOURS.start, timeZone);
}

export type NotificationInvoiceStatus =
  'pending' | 'overdue' | 'paid' | 'paid_manual' | 'cancelled';

export interface NotificationInvoice {
  status: NotificationInvoiceStatus;
  /** "YYYY-MM-DD". */
  dueDate: string;
  /** ISO, só nas pagas. */
  paidAt: string | null;
}

/**
 * A mensagem que a cobrança pede hoje: lembrete do dia se está em aberto, aviso de pago se foi
 * paga (pelo provedor ou por fora) há até 2 dias, nada se foi cancelada.
 */
export function notificationKindFor(
  invoice: NotificationInvoice,
  timeZone: string,
  today: string,
): NotificationKind | null {
  if (invoice.status === 'pending' || invoice.status === 'overdue') {
    return reminderKindFor(invoice.dueDate, today);
  }
  if (invoice.status === 'paid' || invoice.status === 'paid_manual') {
    return invoice.paidAt && paidNoticeDue(invoice.paidAt, timeZone, today) ? 'paid' : null;
  }
  return null;
}

/** WhatsApp sempre (o telefone é obrigatório); e-mail também quando o responsável tem. */
export function channelsFor(guardian: { email: string | null }): NotificationChannel[] {
  return guardian.email?.trim() ? ['whatsapp', 'email'] : ['whatsapp'];
}

/** Chave de um envio dentro da cobrança, como na trava do banco (tipo e canal). */
export function notificationKey(kind: NotificationKind, channel: NotificationChannel): string {
  return `${kind}/${channel}`;
}

/** Envios que a cobrança pede hoje, tirando os que já estão no registro (`logged`, por chave). */
export function notificationsDue(
  invoice: NotificationInvoice,
  guardian: { email: string | null },
  timeZone: string,
  today: string,
  logged: ReadonlySet<string> = new Set(),
): { kind: NotificationKind; channel: NotificationChannel }[] {
  const kind = notificationKindFor(invoice, timeZone, today);
  if (!kind) return [];
  return channelsFor(guardian)
    .filter((channel) => !logged.has(notificationKey(kind, channel)))
    .map((channel) => ({ kind, channel }));
}

// ---------------------------------------------------------------------------
// Textos (aprovados pelo Lucas na tarefa 14)
// ---------------------------------------------------------------------------

export type NotificationTemplateId =
  'invoice_created' | 'reminder_before' | 'due_today' | 'overdue' | 'paid';

export interface NotificationTemplate {
  /** Texto quando ainda não há link de pagamento (até a tarefa 17). */
  withoutLink: string;
  /** Texto com `{link}` no fim (nenhuma pontuação gruda no link). */
  withLink: string;
  /** Assunto do e-mail; o corpo é o mesmo texto. */
  subject: string;
}

const GREETING = 'Oi, {responsavel}! Aqui é da {escola}.';
const DISREGARD = 'Se já pagou, pode desconsiderar.';
const QUESTIONS = 'Qualquer dúvida, é só falar.';
const PAY_LINK = 'Para pagar pelo Pix, acesse: {link}';

function pair(body: string, subject: string, closing = QUESTIONS): NotificationTemplate {
  return {
    withoutLink: `${GREETING} ${body} ${closing}`,
    withLink: `${GREETING} ${body} ${PAY_LINK}`,
    subject,
  };
}

/**
 * Templates no estilo do WhatsApp: texto fixo, variáveis entre chaves, sem emoji, sem link
 * encurtado, sem quebra de linha. Base: a mensagem de cobrança aprovada (`overdueMessage`).
 */
export const NOTIFICATION_TEMPLATES: Record<NotificationTemplateId, NotificationTemplate> = {
  invoice_created: pair(
    'A mensalidade de {mes} de {aluno} já está disponível, no valor de {valor}, com vencimento no dia {dia}.',
    'Mensalidade de {mes} de {aluno}',
  ),
  reminder_before: pair(
    `A mensalidade de {mes} de {aluno} vence no dia {dia}, no valor de {valor}. ${DISREGARD}`,
    'A mensalidade de {mes} vence no dia {dia}',
  ),
  due_today: pair(
    `A mensalidade de {mes} de {aluno} vence hoje, no valor de {valor}. ${DISREGARD}`,
    'A mensalidade de {mes} vence hoje',
  ),
  overdue: pair(
    `A mensalidade de {mes} de {aluno} venceu no dia {dia}, no valor de {valor}. ${DISREGARD}`,
    'A mensalidade de {mes} está em aberto',
  ),
  paid: {
    withoutLink: `${GREETING} Recebemos o pagamento da mensalidade de {mes} de {aluno}, no valor de {valor}. Agradecemos!`,
    withLink: `${GREETING} Recebemos o pagamento da mensalidade de {mes} de {aluno}, no valor de {valor}. Agradecemos!`,
    subject: 'Pagamento recebido: mensalidade de {mes}',
  },
};

/** 1, 7 e 15 dias depois usam o mesmo texto. */
export function templateIdFor(kind: NotificationKind): NotificationTemplateId {
  return kind === 'overdue_1' || kind === 'overdue_7' || kind === 'overdue_15' ? 'overdue' : kind;
}

export const TEMPLATE_VARIABLES = [
  'responsavel',
  'escola',
  'aluno',
  'mes',
  'dia',
  'valor',
  'titulo',
  'turma',
  'link',
] as const;
export type TemplateVariable = (typeof TEMPLATE_VARIABLES)[number];

/**
 * Troca `{variavel}` pelo valor, numa passada só (um valor com chaves não vira variável).
 * Variável sem valor ou desconhecida é erro: a mensagem nunca sai com chave sobrando.
 */
export function fillTemplate(
  template: string,
  values: Partial<Record<TemplateVariable, string>>,
): string {
  return template.replace(/\{([a-z_]+)\}/g, (_match, name: string) => {
    const value = values[name as TemplateVariable];
    if (value === undefined) throw new Error(`Variável sem valor no template: ${name}`);
    return value;
  });
}

/** Junta espaços e quebras de linha (o WhatsApp recusa quebra de linha em variável). */
export function oneLine(text: string): string {
  return text.trim().replace(/\s+/g, ' ');
}

export interface NotificationData {
  guardianName: string;
  schoolName: string;
  studentName: string;
  /** Vencimento, "YYYY-MM-DD". */
  dueDate: string;
  /** No aviso de pago, o valor pago. */
  amountCents: number;
}

export function templateValues(
  data: NotificationData,
): Record<'responsavel' | 'escola' | 'aluno' | 'mes' | 'dia' | 'valor', string> {
  return {
    responsavel: oneLine(firstName(data.guardianName)),
    escola: oneLine(data.schoolName),
    aluno: oneLine(firstName(data.studentName)),
    mes: monthName(data.dueDate),
    dia: String(Number(data.dueDate.slice(8, 10))),
    valor: formatBRL(data.amountCents),
  };
}

/** Texto e assunto de uma mensagem. Sem link (`null`), sai a versão sem link. */
export function renderNotification(
  kind: NotificationKind,
  data: NotificationData,
  link: string | null,
): { text: string; subject: string } {
  const template = NOTIFICATION_TEMPLATES[templateIdFor(kind)];
  const values = { ...templateValues(data), ...(link ? { link: link.trim() } : {}) };
  return {
    text: fillTemplate(link ? template.withLink : template.withoutLink, values),
    subject: fillTemplate(template.subject, values),
  };
}
