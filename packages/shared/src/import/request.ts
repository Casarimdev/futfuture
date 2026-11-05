import { z } from 'zod';
import { BIRTH_DATE_MIN_YEAR, calendarDate } from '../student';
import { IMPORT_MAX_ROWS } from './errors';
import { cleanPersonName, isValidPersonName } from './names';
import type { PreviewRow } from './validate';

export const IMPORT_SOURCES = ['csv', 'xlsx', 'paste'] as const;
export type ImportSource = (typeof IMPORT_SOURCES)[number];

const line = z.number().int().positive().max(9_999_999);
const personName = z
  .string()
  .transform(cleanPersonName)
  .refine(isValidPersonName, { message: 'invalid_name' });

/**
 * Corpo do `POST /imports/students`. A API valida de novo tudo o que a prévia validou: o app
 * pode estar desatualizado e o corpo pode ser montado à mão. `today` ("YYYY-MM-DD") é o dia no
 * fuso da escola, para "não no futuro".
 */
export function importStudentsRequestSchema(today: string) {
  const birthDate = z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .refine(
      (iso) => {
        const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
        return calendarDate(y, m, d) === iso && y >= BIRTH_DATE_MIN_YEAR && iso <= today;
      },
      { message: 'invalid_birth_date' },
    )
    .nullable();

  const row = z.strictObject({
    line,
    name: personName,
    guardianName: personName,
    // Já em E.164 brasileiro (o app converte com toBrazilE164).
    guardianPhone: z.string().regex(/^\+55[1-9][1-9]\d{8,9}$/),
    classGroupId: z.uuid().nullable(),
    birthDate,
  });

  const rejected = z.strictObject({ line, code: z.string().regex(/^[a-z_]{1,40}$/) });

  return z
    .strictObject({
      schoolId: z.uuid(),
      source: z.enum(IMPORT_SOURCES),
      rows: z.array(row).max(IMPORT_MAX_ROWS),
      rejected: z.array(rejected).max(IMPORT_MAX_ROWS),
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
}

export type ImportStudentsRequest = z.input<ReturnType<typeof importStudentsRequestSchema>>;

export type ImportRowStatus = 'created' | 'already_registered' | 'error';

export interface ImportStudentsResponse {
  importId: string;
  results: { line: number; status: ImportRowStatus; code?: string }[];
}

/**
 * Monta o pedido a partir da prévia. Vão para o banco as linhas que entram e as "já cadastradas"
 * e repetidas (o banco confere de novo e conta como puladas); as com erro vão só como linha e
 * código. As de exemplo do modelo não vão, nem as puladas que têm outro erro (não entrariam de
 * qualquer jeito e a API recusaria o campo errado).
 */
export function buildImportRequest(
  preview: readonly PreviewRow[],
  { schoolId, source }: { schoolId: string; source: ImportSource },
): ImportStudentsRequest {
  const rows: ImportStudentsRequest['rows'] = [];
  const rejected: ImportStudentsRequest['rejected'] = [];
  for (const row of preview) {
    if (row.status === 'template_example') continue;
    if (row.status === 'error') {
      rejected.push({ line: row.line, code: row.errors[0] ?? 'invalid_data' });
      continue;
    }
    if (row.errors.length > 0) continue;
    rows.push({
      line: row.line,
      name: row.value.name,
      guardianName: row.value.guardianName,
      guardianPhone: row.value.guardianPhone!,
      classGroupId: row.value.classGroupId,
      birthDate: row.value.birthDate,
    });
  }
  return { schoolId, source, rows, rejected };
}
