import { z } from 'zod';
import { toBrazilE164 } from '../school';
import { normalizeForSearch } from '../student';
import { DUE_DAY_MAX, DUE_DAY_MIN, isTuitionAmount, parseMoneyToCents } from '../tuition';
import type { RawTuitionRow } from './columns';
import { IMPORT_MAX_ROWS } from './errors';
import { cleanPersonName, isValidPersonName, personNameProblem } from './names';
import { isTemplateExample } from './template';

// Importação dos valores de mensalidade (tarefa 9): a mesma planilha da tarefa 8, casando cada
// linha com um aluno que já existe pelo nome (sem acento nem maiúsculas) e pelo telefone do
// responsável. O banco (import_tuition_plans) casa de novo do mesmo jeito.

export type TuitionRowError =
  | 'name_missing'
  | 'name_invalid'
  | 'name_too_long'
  | 'phone_missing'
  | 'phone_invalid'
  | 'amount_missing'
  | 'amount_invalid'
  | 'amount_out_of_range'
  | 'student_not_found'
  | 'student_ambiguous'
  | 'student_inactive'
  | 'amount_conflict';

/**
 * - `ok`: aluno encontrado, valor novo;
 * - `unchanged`: o valor é o mesmo da mensalidade mais recente (não muda nada);
 * - `error`: não entra (ver `errors`);
 * - `duplicate_in_file`: o mesmo aluno com o mesmo valor numa linha anterior;
 * - `template_example`: linha de exemplo do modelo.
 */
export type TuitionPreviewStatus =
  'ok' | 'unchanged' | 'error' | 'duplicate_in_file' | 'template_example';

/** Aluno da escola para casar com a planilha (ativo ou inativo). */
export interface TuitionImportStudent {
  id: string;
  name: string;
  /** E.164. */
  guardianPhone: string;
  active: boolean;
  /** Valor cheio da versão mais recente da mensalidade; `null` se ainda não tem. */
  latestAmountCents: number | null;
}

export interface TuitionPreviewRow {
  line: number;
  status: TuitionPreviewStatus;
  errors: TuitionRowError[];
  /** Em `duplicate_in_file` e `amount_conflict`: a linha que veio antes. */
  duplicateOfLine?: number;
  studentId: string | null;
  name: string;
  /** E.164, ou `null` se não deu para ler. */
  guardianPhone: string | null;
  amountCents: number | null;
  raw: RawTuitionRow;
}

function studentKey(name: string, phone: string): string {
  return `${normalizeForSearch(name)}|${phone}`;
}

function amountFromCell(cell: RawTuitionRow['amount']): {
  cents: number | null;
  error: TuitionRowError | null;
} {
  if (
    cell === null ||
    typeof cell === 'boolean' ||
    (typeof cell === 'string' && cell.trim() === '')
  ) {
    return { cents: null, error: 'amount_missing' };
  }
  const cents = parseMoneyToCents(cell);
  if (cents === null) return { cents: null, error: 'amount_invalid' };
  if (!isTuitionAmount(cents)) return { cents, error: 'amount_out_of_range' };
  return { cents, error: null };
}

/** Valida cada linha e casa com os alunos da escola. Roda inteira de novo a cada mudança. */
export function validateTuitionRows(
  rows: readonly RawTuitionRow[],
  context: { students: readonly TuitionImportStudent[] },
): TuitionPreviewRow[] {
  const byKey = new Map<string, TuitionImportStudent[]>();
  for (const student of context.students) {
    const key = studentKey(student.name, student.guardianPhone);
    byKey.set(key, [...(byKey.get(key) ?? []), student]);
  }
  // Primeira linha que entrou de cada aluno, com o valor dela.
  const seen = new Map<string, { line: number; cents: number }>();

  return rows.map((raw): TuitionPreviewRow => {
    const errors: TuitionRowError[] = [];
    const name = cleanPersonName(raw.name);
    const problem = personNameProblem(name);
    if (problem) errors.push(`name_${problem}` as TuitionRowError);

    const phoneText = raw.guardianPhone.trim();
    const guardianPhone = phoneText === '' ? null : toBrazilE164(phoneText);
    if (phoneText === '') errors.push('phone_missing');
    else if (!guardianPhone) errors.push('phone_invalid');

    const amount = amountFromCell(raw.amount);
    if (amount.error) errors.push(amount.error);

    const result = (
      status: TuitionPreviewStatus,
      extra: Partial<TuitionPreviewRow> = {},
    ): TuitionPreviewRow => ({
      line: raw.line,
      status,
      errors,
      studentId: null,
      name,
      guardianPhone,
      amountCents: amount.cents,
      raw,
      ...extra,
    });

    if (!problem && guardianPhone && isTemplateExample(name, guardianPhone)) {
      return result('template_example');
    }
    if (errors.length > 0) return result('error');

    const phone = guardianPhone!;
    const cents = amount.cents!;
    const matches = byKey.get(studentKey(name, phone)) ?? [];
    if (matches.length === 0) {
      errors.push('student_not_found');
      return result('error');
    }
    if (matches.length > 1) {
      errors.push('student_ambiguous');
      return result('error');
    }
    const student = matches[0]!;
    if (!student.active) {
      errors.push('student_inactive');
      return result('error', { studentId: student.id });
    }

    const first = seen.get(student.id);
    if (first) {
      if (first.cents === cents) {
        return result('duplicate_in_file', { studentId: student.id, duplicateOfLine: first.line });
      }
      errors.push('amount_conflict');
      return result('error', { studentId: student.id, duplicateOfLine: first.line });
    }
    seen.set(student.id, { line: raw.line, cents });

    if (student.latestAmountCents === cents) return result('unchanged', { studentId: student.id });
    return result('ok', { studentId: student.id });
  });
}

export interface TuitionPreviewSummary {
  ready: number;
  unchanged: number;
  errors: number;
  duplicates: number;
  templateExamples: number;
}

export function summarizeTuitionPreview(rows: readonly TuitionPreviewRow[]): TuitionPreviewSummary {
  const count = (status: TuitionPreviewStatus) =>
    rows.filter((row) => row.status === status).length;
  return {
    ready: count('ok'),
    unchanged: count('unchanged'),
    errors: count('error'),
    duplicates: count('duplicate_in_file'),
    templateExamples: count('template_example'),
  };
}

const STATUS_ORDER: Record<TuitionPreviewStatus, number> = {
  error: 0,
  ok: 1,
  unchanged: 2,
  duplicate_in_file: 3,
  template_example: 4,
};

/** Ordem da prévia: com problema primeiro, depois as que mudam, depois as que ficam; por linha. */
export function sortTuitionPreview(rows: readonly TuitionPreviewRow[]): TuitionPreviewRow[] {
  return [...rows].sort(
    (a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || a.line - b.line,
  );
}

// ---------------------------------------------------------------------------
// Pedido à API
// ---------------------------------------------------------------------------

const line = z.number().int().positive().max(9_999_999);

/**
 * Corpo do `POST /imports/tuition`. A API valida de novo tudo o que a prévia validou e
 * normaliza o telefone para E.164 com o mesmo `toBrazilE164` da tarefa 8: o banco compara o
 * telefone exatamente como está gravado.
 */
export const importTuitionRequestSchema = z
  .strictObject({
    schoolId: z.uuid(),
    source: z.enum(['csv', 'xlsx']),
    /** Para quem ainda não tem mensalidade. */
    dueDay: z.number().int().min(DUE_DAY_MIN).max(DUE_DAY_MAX).nullable(),
    startMonth: z
      .string()
      .regex(/^\d{4}-(0[1-9]|1[0-2])-01$/)
      .nullable(),
    rows: z
      .array(
        z.strictObject({
          line,
          name: z
            .string()
            .transform(cleanPersonName)
            .refine(isValidPersonName, { message: 'invalid_name' }),
          guardianPhone: z.string().transform((phone, ctx) => {
            const e164 = toBrazilE164(phone);
            if (!e164) {
              ctx.addIssue({ code: 'custom', message: 'invalid_phone' });
              return z.NEVER;
            }
            return e164;
          }),
          amountCents: z.number().int().refine(isTuitionAmount, { message: 'invalid_amount' }),
        }),
      )
      .max(IMPORT_MAX_ROWS),
    rejected: z
      .array(z.strictObject({ line, code: z.string().regex(/^[a-z_]{1,40}$/) }))
      .max(IMPORT_MAX_ROWS),
  })
  .refine(
    ({ rows, rejected }) => {
      const total = rows.length + rejected.length;
      return total >= 1 && total <= IMPORT_MAX_ROWS;
    },
    { message: 'row_count' },
  )
  .refine(
    ({ rows, rejected }) => {
      const lines = [...rows, ...rejected].map((item) => item.line);
      return new Set(lines).size === lines.length;
    },
    { message: 'duplicate_line' },
  );

export type ImportTuitionRequest = z.input<typeof importTuitionRequestSchema>;
export type ImportTuitionRequestData = z.output<typeof importTuitionRequestSchema>;

export type TuitionImportRowStatus = 'updated' | 'unchanged' | 'error';

export interface ImportTuitionResponse {
  importId: string;
  results: { line: number; status: TuitionImportRowStatus; code?: string }[];
}

/**
 * Monta o pedido a partir da prévia. Vão as linhas que mudam e as de mesmo valor (o banco confere
 * de novo e conta como iguais); as com erro vão só como linha e código. Repetidas e de exemplo
 * não vão.
 */
export function buildTuitionImportRequest(
  preview: readonly TuitionPreviewRow[],
  options: {
    schoolId: string;
    source: 'csv' | 'xlsx';
    dueDay: number | null;
    startMonth: string | null;
  },
): ImportTuitionRequest {
  const rows: ImportTuitionRequest['rows'] = [];
  const rejected: ImportTuitionRequest['rejected'] = [];
  for (const row of preview) {
    if (row.status === 'template_example' || row.status === 'duplicate_in_file') continue;
    if (row.status === 'error') {
      rejected.push({ line: row.line, code: row.errors[0] ?? 'invalid_data' });
      continue;
    }
    rows.push({
      line: row.line,
      name: row.name,
      guardianPhone: row.guardianPhone!,
      amountCents: row.amountCents!,
    });
  }
  return { ...options, rows, rejected };
}

const ROW_ERROR_MESSAGES: Record<TuitionRowError, string> = {
  name_missing: 'Falta o nome do aluno.',
  name_invalid:
    'O nome do aluno tem número ou símbolo. Use só letras, espaço, hífen, apóstrofo e ponto.',
  name_too_long: 'O nome do aluno está grande demais. Confira a coluna.',
  phone_missing: 'Falta o telefone do responsável, que é como achamos o aluno.',
  phone_invalid: 'Telefone não reconhecido. Use o DDD, ex.: (12) 99123-4567.',
  amount_missing: 'Falta o valor da mensalidade.',
  amount_invalid: 'Valor não reconhecido. Use só números, ex.: 150,00 ou 1.250,00.',
  amount_out_of_range: 'A mensalidade precisa ser de R$ 1,00 a R$ 10.000,00.',
  student_not_found:
    'Não achamos este aluno com este telefone de responsável. Confira o nome e o telefone, ou cadastre o aluno antes.',
  student_ambiguous:
    'Há mais de um aluno com este nome e este telefone. Defina a mensalidade pela ficha de cada um.',
  student_inactive: 'O aluno está inativo. Reative o aluno pela lista para definir a mensalidade.',
  amount_conflict: 'Este aluno aparece numa linha anterior com outro valor. Deixe só uma linha.',
};

/** Frase de um erro de linha, da prévia ou do banco. */
export function tuitionRowErrorMessage(code: string): string {
  return (
    ROW_ERROR_MESSAGES[code as TuitionRowError] ??
    (code === 'tuition_due_day_invalid'
      ? 'Este aluno ainda não tem mensalidade: escolha o dia do vencimento.'
      : code === 'tuition_start_month_invalid'
        ? 'Escolha o mês em que a cobrança começa.'
        : 'Não deu para salvar esta linha. Tente importar de novo.')
  );
}
