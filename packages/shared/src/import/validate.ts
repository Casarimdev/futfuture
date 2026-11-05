import { toBrazilE164 } from '../school';
import { normalizeForSearch } from '../student';
import type { RawStudentRow } from './columns';
import { parseImportBirthDate } from './dates';
import { IMPORT_MAX_ROWS, ImportFileError } from './errors';
import { cleanPersonName, personNameProblem } from './names';
import { isTemplateExample } from './template';

/** Erros impedem a linha de entrar. */
export type ImportRowError =
  | 'name_missing'
  | 'name_invalid'
  | 'name_too_long'
  | 'guardian_name_missing'
  | 'guardian_name_invalid'
  | 'guardian_name_too_long'
  | 'phone_missing'
  | 'phone_invalid'
  | 'birth_date_invalid'
  | 'birth_date_future'
  | 'class_group_unresolved';

/** Avisos não impedem. */
export type ImportRowWarning =
  'name_first_only' | 'guardian_name_conflict' | 'guardian_existing_name';

export type PreviewStatus =
  'ok' | 'error' | 'already_registered' | 'duplicate_in_file' | 'template_example';

/** Turma ativa da escola, para casar com o nome escrito na planilha. */
export interface ImportClassGroup {
  id: string;
  name: string;
  category: string | null;
}

/** Aluno já cadastrado na escola (ativo ou inativo), para "já cadastrado". */
export interface ExistingStudent {
  name: string;
  guardianName: string;
  /** E.164. */
  guardianPhone: string;
}

export interface ValidationContext {
  /** Só as turmas ativas. */
  classGroups: readonly ImportClassGroup[];
  existing: readonly ExistingStudent[];
  /** "YYYY-MM-DD", para "não no futuro". */
  today: string;
  date1904?: boolean;
  /** Turma escolhida pelo dono para cada nome que não casou (chave de `classGroupKey`). `null` = sem turma. */
  classChoices?: Readonly<Record<string, string | null>>;
  /** Origem sem coluna de turma: a turma de todos (`null` = sem turma). */
  defaultClassGroupId?: string | null;
}

export interface PreviewValue {
  name: string;
  guardianName: string;
  /** E.164, ou `null` se não deu para ler. */
  guardianPhone: string | null;
  birthDate: string | null;
  classGroupId: string | null;
}

export interface PreviewRow {
  line: number;
  status: PreviewStatus;
  errors: ImportRowError[];
  warnings: ImportRowWarning[];
  /** Em `duplicate_in_file`: a linha que veio antes. */
  duplicateOfLine?: number;
  value: PreviewValue;
  raw: RawStudentRow;
}

/** Chave para casar nomes de turma: sem acento, maiúsculas nem espaços repetidos. */
export function classGroupKey(name: string): string {
  return normalizeForSearch(name);
}

function studentKey(name: string, phone: string): string {
  return `${normalizeForSearch(name)}|${phone}`;
}

export interface UnknownClassGroup {
  key: string;
  /** Como apareceu primeiro na planilha. */
  label: string;
  count: number;
  /** Única turma ativa com a mesma categoria: sugerida, o dono confirma. */
  suggestedId: string | null;
}

/** Nomes de turma da planilha que não casam com nenhuma turma ativa (sem as linhas de exemplo). */
export function unknownClassGroups(
  rows: readonly RawStudentRow[],
  classGroups: readonly ImportClassGroup[],
): UnknownClassGroup[] {
  const known = new Set(classGroups.map((group) => classGroupKey(group.name)));
  const unknown = new Map<string, UnknownClassGroup>();
  for (const row of rows) {
    if (row.classGroupName === null) continue;
    // As linhas de exemplo do modelo são ignoradas: a turma delas não interessa.
    if (isTemplateExample(cleanPersonName(row.name), toBrazilE164(row.guardianPhone))) continue;
    const key = classGroupKey(row.classGroupName);
    if (key === '' || known.has(key)) continue;
    const entry = unknown.get(key);
    if (entry) {
      entry.count += 1;
      continue;
    }
    const sameCategory = classGroups.filter(
      (group) => group.category !== null && classGroupKey(group.category) === key,
    );
    unknown.set(key, {
      key,
      label: row.classGroupName.trim(),
      count: 1,
      suggestedId: sameCategory.length === 1 ? sameCategory[0]!.id : null,
    });
  }
  return [...unknown.values()];
}

/** Linhas de dados que contam para o limite (as de exemplo do modelo não contam). */
export function countImportRows(rows: readonly RawStudentRow[]): number {
  return rows.filter(
    (row) => !isTemplateExample(cleanPersonName(row.name), toBrazilE164(row.guardianPhone)),
  ).length;
}

/** Mais de 500 linhas: não corta, avisa quantas são para o dono dividir a planilha. */
export function assertRowLimit(rows: readonly RawStudentRow[]): void {
  const count = countImportRows(rows);
  if (count > IMPORT_MAX_ROWS) throw new ImportFileError('too_many_rows', count);
}

function nameError(value: string, prefix: '' | 'guardian_'): ImportRowError | null {
  const problem = personNameProblem(value);
  if (!problem) return null;
  return `${prefix}name_${problem}` as ImportRowError;
}

/**
 * Valida cada linha com as mesmas regras do cadastro e mais as da importação. Roda inteira de
 * novo a cada correção na prévia (centenas de linhas levam milissegundos).
 */
export function validateImportRows(
  rows: readonly RawStudentRow[],
  context: ValidationContext,
): PreviewRow[] {
  const groupsByKey = new Map(
    context.classGroups.map((group) => [classGroupKey(group.name), group.id]),
  );
  const validGroupIds = new Set(context.classGroups.map((group) => group.id));
  const existingKeys = new Set(context.existing.map((s) => studentKey(s.name, s.guardianPhone)));
  const existingGuardianNames = new Map(
    context.existing.map((s) => [s.guardianPhone, normalizeForSearch(s.guardianName)]),
  );
  const seen = new Map<string, number>();
  // Primeiro nome de responsável de cada telefone nas linhas que vão entrar.
  const guardianByPhone = new Map<string, string>();

  return rows.map((raw): PreviewRow => {
    const errors: ImportRowError[] = [];
    const warnings: ImportRowWarning[] = [];

    const name = cleanPersonName(raw.name);
    const guardianName = cleanPersonName(raw.guardianName);
    const studentNameError = nameError(name, '');
    if (studentNameError) errors.push(studentNameError);
    const guardianNameError = nameError(guardianName, 'guardian_');
    if (guardianNameError) errors.push(guardianNameError);

    const phoneText = raw.guardianPhone.trim();
    const guardianPhone = phoneText === '' ? null : toBrazilE164(phoneText);
    if (phoneText === '') errors.push('phone_missing');
    else if (!guardianPhone) errors.push('phone_invalid');

    const birth = parseImportBirthDate(raw.birthDate, {
      today: context.today,
      date1904: context.date1904 ?? false,
    });
    if (!birth.ok) errors.push(birth.code);

    let classGroupId: string | null = null;
    if (raw.classGroupName === null) {
      const fallback = context.defaultClassGroupId ?? null;
      classGroupId = fallback !== null && validGroupIds.has(fallback) ? fallback : null;
    } else {
      const key = classGroupKey(raw.classGroupName);
      if (key !== '') {
        const matched = groupsByKey.get(key);
        const choice = context.classChoices?.[key];
        if (matched) classGroupId = matched;
        else if (choice === null) classGroupId = null;
        else if (choice !== undefined && validGroupIds.has(choice)) classGroupId = choice;
        else errors.push('class_group_unresolved');
      }
    }

    const value: PreviewValue = {
      name,
      guardianName,
      guardianPhone,
      birthDate: birth.ok ? birth.value : null,
      classGroupId,
    };
    const result = (status: PreviewStatus, extra: Partial<PreviewRow> = {}): PreviewRow => ({
      line: raw.line,
      status,
      errors,
      warnings,
      value,
      raw,
      ...extra,
    });

    // Repetição só se confere com nome e telefone legíveis.
    if (!studentNameError && guardianPhone) {
      if (isTemplateExample(name, guardianPhone)) return result('template_example');
      const key = studentKey(name, guardianPhone);
      if (existingKeys.has(key)) return result('already_registered');
      const first = seen.get(key);
      if (first !== undefined) return result('duplicate_in_file', { duplicateOfLine: first });
    }
    if (errors.length > 0) return result('error');

    // A partir daqui a linha entra.
    const phone = guardianPhone!;
    seen.set(studentKey(name, phone), raw.line);
    if (!name.includes(' ')) warnings.push('name_first_only');
    const normalizedGuardian = normalizeForSearch(guardianName);
    const existingGuardian = existingGuardianNames.get(phone);
    if (existingGuardian !== undefined) {
      if (existingGuardian !== normalizedGuardian) warnings.push('guardian_existing_name');
    } else {
      const firstGuardian = guardianByPhone.get(phone);
      if (firstGuardian === undefined) guardianByPhone.set(phone, normalizedGuardian);
      else if (firstGuardian !== normalizedGuardian) warnings.push('guardian_name_conflict');
    }
    return result('ok');
  });
}

export interface PreviewSummary {
  ready: number;
  errors: number;
  alreadyRegistered: number;
  duplicates: number;
  templateExamples: number;
  warnings: number;
}

export function summarizePreview(rows: readonly PreviewRow[]): PreviewSummary {
  const count = (status: PreviewStatus) => rows.filter((row) => row.status === status).length;
  return {
    ready: count('ok'),
    errors: count('error'),
    alreadyRegistered: count('already_registered'),
    duplicates: count('duplicate_in_file'),
    templateExamples: count('template_example'),
    warnings: rows.filter((row) => row.status === 'ok' && row.warnings.length > 0).length,
  };
}

const STATUS_ORDER: Record<PreviewStatus, number> = {
  error: 0,
  ok: 1,
  already_registered: 2,
  duplicate_in_file: 3,
  template_example: 4,
};

/** Ordem da prévia: com problema primeiro, depois as que entram, depois as puladas; por linha. */
export function sortPreview(rows: readonly PreviewRow[]): PreviewRow[] {
  return [...rows].sort(
    (a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || a.line - b.line,
  );
}
