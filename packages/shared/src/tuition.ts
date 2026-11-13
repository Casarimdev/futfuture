import { z } from 'zod';
import { monthName } from './attendance';
import { NETWORK_ERROR_MESSAGE, UNKNOWN_ERROR_MESSAGE } from './authErrors';
import type { DbErrorLike } from './schoolErrors';

// Mensalidade (tarefa 9). Regras puras, sem banco: o job generate-monthly-invoices decide aqui
// quem recebe cobrança, de quanto e com que vencimento. O banco confere de novo no gatilho
// invoices_check_insert (migração 20261113120000_tuition_plans_and_invoices).
//
// Dinheiro é sempre centavos inteiros. Nenhuma conta aqui passa por número com casa decimal.

/** De R$ 1,00 a R$ 10.000,00 (o mesmo check de tuition_plans.amount_cents). */
export const TUITION_MIN_CENTS = 100;
export const TUITION_MAX_CENTS = 1_000_000;
export const DUE_DAY_MIN = 1;
export const DUE_DAY_MAX = 31;

export const DISCOUNT_REASONS = ['sibling', 'scholarship', 'other'] as const;
export type DiscountReason = (typeof DISCOUNT_REASONS)[number];

/** Rótulos dos motivos de desconto (neutros: "Irmãos", não "Irmão"). */
export const DISCOUNT_REASON_LABELS: Record<DiscountReason, string> = {
  sibling: 'Irmãos',
  scholarship: 'Bolsa',
  other: 'Outro',
};

// ---------------------------------------------------------------------------
// Meses ("YYYY-MM-01") e vencimento
// ---------------------------------------------------------------------------

function parts(date: string): [year: number, month: number, day: number] {
  return date.split('-').map(Number) as [number, number, number];
}

function iso(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** Primeiro dia do mês de `YYYY-MM-DD`. */
export function monthStart(date: string): string {
  return `${date.slice(0, 7)}-01`;
}

/** `YYYY-MM-01` mais `months` meses (negativo volta). */
export function addMonths(month: string, months: number): string {
  const [year, m] = parts(month);
  const index = year * 12 + (m - 1) + months;
  return iso(Math.floor(index / 12), (index % 12) + 1, 1);
}

/** Dias do mês (`month` de 1 a 12). Fevereiro bissexto tem 29. */
export function daysInMonth(year: number, month: number): number {
  if (month === 2) {
    const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    return leap ? 29 : 28;
  }
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

/** Vencimento do mês para o dia `dueDay` (1 a 31): em mês mais curto, o último dia. */
export function dueDateFor(month: string, dueDay: number): string {
  const [year, m] = parts(month);
  return iso(year, m, Math.min(dueDay, daysInMonth(year, m)));
}

/**
 * Vencimento da cobrança do mês, criada em `today`: o do mês, ou o próprio dia se ela nasce
 * depois dele (aluno que entra no meio do mês). Cobrança nunca nasce atrasada.
 */
export function invoiceDueDate(month: string, dueDay: number, today: string): string {
  const due = dueDateFor(month, dueDay);
  return monthStart(today) === month && today > due ? today : due;
}

/** Atrasada: o vencimento já passou (no dia do vencimento ainda não). */
export function isOverdue(dueDate: string, today: string): boolean {
  return dueDate < today;
}

// ---------------------------------------------------------------------------
// Valor com desconto
// ---------------------------------------------------------------------------

/**
 * Valor com desconto, em centavos: `floor((amount × (100 − pct) + 50) / 100)`, o centavo meio
 * para cima. A mesma fórmula do gatilho invoices_check_insert; os dois lados são testados com
 * `test/fixtures/discountCases.ts`.
 */
export function discountedAmountCents(amountCents: number, discountPercent: number): number {
  if (!Number.isSafeInteger(amountCents) || amountCents < 0) {
    throw new RangeError(`discountedAmountCents espera centavos inteiros, recebeu ${amountCents}`);
  }
  if (!Number.isInteger(discountPercent) || discountPercent < 0 || discountPercent > 100) {
    throw new RangeError(`desconto de 0 a 100, recebeu ${discountPercent}`);
  }
  const scaled = amountCents * (100 - discountPercent) + 50;
  if (!Number.isSafeInteger(scaled)) throw new RangeError('valor grande demais');
  return Math.floor(scaled / 100);
}

// ---------------------------------------------------------------------------
// Versões da mensalidade
// ---------------------------------------------------------------------------

/** Uma versão de tuition_plans: vale a partir de `startMonth` até a próxima versão. */
export interface TuitionPlanVersion {
  id: string;
  studentId: string;
  startMonth: string;
  amountCents: number;
  dueDay: number;
  discountPercent: number;
  discountReason: DiscountReason | null;
}

/** A versão que vale no mês: a de maior `startMonth <= month`. */
export function planForMonth<T extends Pick<TuitionPlanVersion, 'startMonth'>>(
  versions: readonly T[],
  month: string,
): T | null {
  let found: T | null = null;
  for (const version of versions) {
    if (version.startMonth <= month && (!found || version.startMonth > found.startMonth)) {
      found = version;
    }
  }
  return found;
}

/** A versão mais recente (inclusive uma que ainda vai começar). */
export function latestPlan<T extends Pick<TuitionPlanVersion, 'startMonth'>>(
  versions: readonly T[],
): T | null {
  return planForMonth(versions, '9999-12-01');
}

export type TuitionStartRule =
  | { kind: 'fixed'; month: string }
  | { kind: 'choice'; options: readonly [current: string, next: string] };

/**
 * Quando uma mensalidade nova ou mudada começa a valer (a mesma regra do apply_tuition_plan):
 * - a versão que vale neste mês já foi cobrada (começou antes deste mês, ou já existe a cobrança
 *   deste mês): a mudança vale a partir do mês seguinte, sem escolha;
 * - se não, o dono escolhe este mês ou o próximo.
 */
export function tuitionStartRule(input: {
  today: string;
  versions: readonly Pick<TuitionPlanVersion, 'startMonth'>[];
  invoicedThisMonth: boolean;
}): TuitionStartRule {
  const current = monthStart(input.today);
  const next = addMonths(current, 1);
  const covering = planForMonth(input.versions, current);
  const billed = covering !== null && (covering.startMonth < current || input.invoicedThisMonth);
  return billed ? { kind: 'fixed', month: next } : { kind: 'choice', options: [current, next] };
}

// ---------------------------------------------------------------------------
// Cobranças do mês
// ---------------------------------------------------------------------------

export interface BillingStudent {
  id: string;
  active: boolean;
  /** Sempre preenchido hoje (students.guardian_id é obrigatório); nulo é tratado por segurança. */
  guardianId: string | null;
}

export interface NewInvoice {
  studentId: string;
  guardianId: string;
  tuitionPlanId: string;
  referenceMonth: string;
  amountCents: number;
  dueDate: string;
}

export type InvoiceSkipReason =
  'already_invoiced' | 'inactive' | 'no_guardian' | 'no_plan' | 'full_scholarship';

export interface MonthlyInvoicePlan {
  month: string;
  invoices: NewInvoice[];
  skipped: { studentId: string; reason: InvoiceSkipReason }[];
}

/**
 * As cobranças do mês de `today` (no fuso da escola): uma por aluno ativo, com responsável e com
 * mensalidade que vale no mês, que ainda não tem a cobrança do mês e não tem bolsa integral.
 * Rodar de novo com as cobranças já criadas em `invoicedStudentIds` não devolve nenhuma.
 */
export function planMonthlyInvoices(input: {
  today: string;
  students: readonly BillingStudent[];
  plans: readonly TuitionPlanVersion[];
  invoicedStudentIds: Iterable<string>;
}): MonthlyInvoicePlan {
  const month = monthStart(input.today);
  const invoiced = new Set(input.invoicedStudentIds);
  const plansByStudent = new Map<string, TuitionPlanVersion[]>();
  for (const plan of input.plans) {
    const list = plansByStudent.get(plan.studentId) ?? [];
    list.push(plan);
    plansByStudent.set(plan.studentId, list);
  }

  const result: MonthlyInvoicePlan = { month, invoices: [], skipped: [] };
  const skip = (studentId: string, reason: InvoiceSkipReason) =>
    result.skipped.push({ studentId, reason });

  for (const student of input.students) {
    if (invoiced.has(student.id)) {
      skip(student.id, 'already_invoiced');
      continue;
    }
    if (!student.active) {
      skip(student.id, 'inactive');
      continue;
    }
    if (!student.guardianId) {
      skip(student.id, 'no_guardian');
      continue;
    }
    const plan = planForMonth(plansByStudent.get(student.id) ?? [], month);
    if (!plan) {
      skip(student.id, 'no_plan');
      continue;
    }
    const amountCents = discountedAmountCents(plan.amountCents, plan.discountPercent);
    if (amountCents === 0) {
      skip(student.id, 'full_scholarship');
      continue;
    }
    result.invoices.push({
      studentId: student.id,
      guardianId: student.guardianId,
      tuitionPlanId: plan.id,
      referenceMonth: month,
      amountCents,
      dueDate: invoiceDueDate(month, plan.dueDay, input.today),
    });
  }
  return result;
}

// ---------------------------------------------------------------------------
// Dinheiro digitado ou vindo da planilha
// ---------------------------------------------------------------------------

const MAX_REAIS_DIGITS = 9;

function centsFrom(reais: string, fraction: string): number | null {
  const whole = reais.replace(/\./g, '');
  if (whole.length === 0 || whole.length > MAX_REAIS_DIGITS) return null;
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0') || '0');
  return Number.isSafeInteger(cents) ? cents : null;
}

/**
 * Valor em reais → centavos, lendo o texto (nunca multiplicando número com casa decimal).
 * Texto, como se digita no Brasil:
 * - vírgula é a casa decimal, com 1 ou 2 dígitos: "150,00", "1,5" (R$ 1,50), "R$ 1.250,50";
 * - ponto com grupos de 3 dígitos é milhar: "1.250" (R$ 1.250,00), "1.250.000";
 * - ponto com 1 ou 2 dígitos depois é casa decimal (texto vindo de outra planilha): "150.5".
 * Célula numérica do .xlsx (o Excel guarda 150,5 como 150.5): ponto é sempre casa decimal.
 * Vazio, negativo, texto por extenso, mais de 2 casas e notação científica: `null`.
 */
export function parseMoneyToCents(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0) return null;
    const text = String(value);
    const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(text);
    return match ? centsFrom(match[1]!, match[2] ?? '') : null;
  }

  const text = value.replace(/R\$/i, '').replace(/[\s\u00a0\u202f]/g, '');
  if (text === '') return null;
  const comma = /^(\d{1,3}(?:\.\d{3})+|\d+),(\d{1,2})$/.exec(text);
  if (comma) return centsFrom(comma[1]!, comma[2]!);
  if (/^\d{1,3}(?:\.\d{3})+$/.test(text)) return centsFrom(text, '');
  const dot = /^(\d+)(?:\.(\d{1,2}))?$/.exec(text);
  return dot ? centsFrom(dot[1]!, dot[2] ?? '') : null;
}

/** Centavos para o campo de valor: 15000 → "150,00". */
export function centsToInput(cents: number): string {
  if (!Number.isSafeInteger(cents) || cents < 0) {
    throw new RangeError(`centsToInput espera centavos inteiros, recebeu ${cents}`);
  }
  return `${Math.floor(cents / 100)},${String(cents % 100).padStart(2, '0')}`;
}

export function isTuitionAmount(cents: number): boolean {
  return Number.isSafeInteger(cents) && cents >= TUITION_MIN_CENTS && cents <= TUITION_MAX_CENTS;
}

// ---------------------------------------------------------------------------
// Formulário e pedidos à API
// ---------------------------------------------------------------------------

export const TUITION_MESSAGES = {
  amountMissing: 'Informe o valor da mensalidade, ex.: 150,00.',
  amountInvalid: 'Valor não reconhecido. Use só números, ex.: 150,00.',
  amountRange: 'A mensalidade precisa ser de R$ 1,00 a R$ 10.000,00.',
  dueDayInvalid: 'O dia do vencimento vai de 1 a 31.',
  discountInvalid: 'O desconto vai de 0 a 100%. Deixe em branco se não tiver.',
  discountReasonMissing: 'Escolha o motivo do desconto.',
  startMonthMissing: 'Escolha o mês em que a cobrança começa.',
} as const;

const monthString = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])-01$/, { message: TUITION_MESSAGES.startMonthMissing });

const wholeNumber = (message: string, min: number, max: number) =>
  z
    .string()
    .trim()
    .regex(/^\d{1,3}$/, { message })
    .transform(Number)
    .refine((n) => n >= min && n <= max, { message });

/**
 * Formulário da mensalidade (campos de texto). Sai com centavos inteiros. `startMonth` só é
 * obrigatório quando a regra deixa escolher (o app manda `null` quando é fixo).
 */
export const tuitionPlanFormSchema = z
  .object({
    amount: z
      .string()
      .trim()
      .min(1, TUITION_MESSAGES.amountMissing)
      .transform((text, ctx) => {
        const cents = parseMoneyToCents(text);
        if (cents === null) {
          ctx.addIssue({ code: 'custom', message: TUITION_MESSAGES.amountInvalid });
          return z.NEVER;
        }
        if (!isTuitionAmount(cents)) {
          ctx.addIssue({ code: 'custom', message: TUITION_MESSAGES.amountRange });
          return z.NEVER;
        }
        return cents;
      }),
    dueDay: wholeNumber(TUITION_MESSAGES.dueDayInvalid, DUE_DAY_MIN, DUE_DAY_MAX),
    discountPercent: z
      .string()
      .transform((text) => text.replace('%', '').trim() || '0')
      .pipe(wholeNumber(TUITION_MESSAGES.discountInvalid, 0, 100)),
    discountReason: z.enum(DISCOUNT_REASONS).nullable(),
    startMonth: monthString.nullable(),
  })
  .transform(({ amount, discountPercent, discountReason, ...rest }) => ({
    ...rest,
    amountCents: amount,
    discountPercent,
    // Sem desconto não há motivo.
    discountReason: discountPercent === 0 ? null : discountReason,
  }))
  .refine((data) => data.discountPercent === 0 || data.discountReason !== null, {
    message: TUITION_MESSAGES.discountReasonMissing,
    path: ['discountReason'],
  });

export type TuitionPlanFormInput = z.input<typeof tuitionPlanFormSchema>;
export type TuitionPlanFormData = z.output<typeof tuitionPlanFormSchema>;

const amountCents = z.number().int().min(TUITION_MIN_CENTS).max(TUITION_MAX_CENTS);
const dueDay = z.number().int().min(DUE_DAY_MIN).max(DUE_DAY_MAX);

/** Corpo do `PUT /students/:id/tuition-plan`. */
export const tuitionPlanRequestSchema = z
  .strictObject({
    amountCents,
    dueDay,
    discountPercent: z.number().int().min(0).max(100),
    discountReason: z.enum(DISCOUNT_REASONS).nullable(),
    startMonth: monthString.nullable(),
  })
  .refine((body) => (body.discountPercent === 0) === (body.discountReason === null), {
    message: 'discount_reason',
  });

export type TuitionPlanRequest = z.input<typeof tuitionPlanRequestSchema>;

/** Corpo do `PUT /class-groups/:id/tuition-plan`. */
export const classGroupTuitionRequestSchema = z.strictObject({
  amountCents,
  dueDay,
  startMonth: monthString.nullable(),
});

export type ClassGroupTuitionRequest = z.input<typeof classGroupTuitionRequestSchema>;

export interface ClassGroupTuitionResponse {
  students: number;
  fromCurrentMonth: number;
  fromNextMonth: number;
}

// ---------------------------------------------------------------------------
// Textos
// ---------------------------------------------------------------------------

/** "Vence todo dia 10" e, para 29 a 31, avisa do mês mais curto. */
export function dueDayLabel(day: number): string {
  return day >= 29
    ? `Vence todo dia ${day} (ou no último dia, nos meses mais curtos)`
    : `Vence todo dia ${day}`;
}

/** "novembro" a partir de "2026-11-01". */
export function monthLabel(month: string): string {
  return monthName(month);
}

const HINT_MESSAGES: Record<string, string> = {
  tuition_amount_invalid: TUITION_MESSAGES.amountRange,
  tuition_due_day_invalid: TUITION_MESSAGES.dueDayInvalid,
  tuition_discount_invalid: TUITION_MESSAGES.discountInvalid,
  tuition_discount_reason_invalid: TUITION_MESSAGES.discountReasonMissing,
  tuition_start_month_invalid:
    'O mês de início mudou. Recarregue a tela e escolha de novo quando a cobrança começa.',
  student_inactive: 'Este aluno está inativo. Reative o aluno para definir a mensalidade.',
  student_not_found: 'Não encontramos esse aluno. Volte para a lista e tente de novo.',
  class_group_not_found: 'Não encontramos essa turma. Ela pode ter sido arquivada.',
  class_group_empty: 'Esta turma ainda não tem alunos ativos.',
};

/** Erro de banco ou da API (só `code` e `hint`) em português. */
export function tuitionErrorMessage(error: DbErrorLike, status?: number): string {
  if (status === 0) return NETWORK_ERROR_MESSAGE;
  if (status === 401) return 'Sua sessão expirou. Entre de novo.';
  const byHint = error.hint ? HINT_MESSAGES[error.hint] : undefined;
  if (byHint) return byHint;
  if (error.code === '42501' || error.code === 'forbidden') {
    return 'Só o dono ou um administrador pode mexer nas mensalidades.';
  }
  return UNKNOWN_ERROR_MESSAGE;
}
