import { normalizeForSearch } from '../student';
import { cellToText, isEmptyRow, type Cell, type SheetRow } from './table';

/**
 * O que se importa: alunos (tarefa 8) ou só os valores de mensalidade dos alunos que já existem
 * (tarefa 9). A mesma planilha do modelo serve para os dois.
 */
export type ImportMode = 'students' | 'tuition';

/** Campos que a importação lê de uma planilha. `tuition` só no modo de mensalidade. */
export type ImportField =
  'name' | 'lastName' | 'guardianName' | 'guardianPhone' | 'classGroup' | 'birthDate' | 'tuition';

/** Campos do modo de alunos. */
export const IMPORT_FIELDS: readonly ImportField[] = [
  'name',
  'lastName',
  'guardianName',
  'guardianPhone',
  'classGroup',
  'birthDate',
];

export const REQUIRED_IMPORT_FIELDS: readonly ImportField[] = [
  'name',
  'guardianName',
  'guardianPhone',
];

/** Campos do modo de mensalidade: o aluno é achado pelo nome e pelo telefone do responsável. */
export const TUITION_IMPORT_FIELDS: readonly ImportField[] = [
  'name',
  'lastName',
  'guardianPhone',
  'tuition',
];

export const REQUIRED_TUITION_IMPORT_FIELDS: readonly ImportField[] = [
  'name',
  'guardianPhone',
  'tuition',
];

export function importFieldsFor(mode: ImportMode): readonly ImportField[] {
  return mode === 'tuition' ? TUITION_IMPORT_FIELDS : IMPORT_FIELDS;
}

export function requiredImportFields(mode: ImportMode): readonly ImportField[] {
  return mode === 'tuition' ? REQUIRED_TUITION_IMPORT_FIELDS : REQUIRED_IMPORT_FIELDS;
}

/**
 * Colunas reconhecidas e deixadas de fora: mensalidade no modo de alunos, CPF/RG (dado mínimo)
 * e, no modo de mensalidade, as que só servem para cadastrar (`not_needed`: responsável, turma,
 * nascimento).
 */
export type IgnoredColumnKind = 'tuition' | 'document' | 'not_needed' | 'unknown';

export interface ColumnInfo {
  index: number;
  header: string;
  field: ImportField | null;
  ignored: IgnoredColumnKind | null;
}

/** Índice da coluna de cada campo (`null` = a planilha não tem). */
export type ColumnMapping = Record<ImportField, number | null>;

export interface MappingSuggestion {
  columns: ColumnInfo[];
  mapping: ColumnMapping;
  /** Campos obrigatórios sem coluna. */
  missing: ImportField[];
  /** Campos com mais de uma coluna candidata (ex.: "Mãe" e "Pai"). */
  ambiguous: ImportField[];
  /** A tela de mapeamento só aparece quando falta obrigatória ou há dúvida. */
  needsMapping: boolean;
}

type Classification =
  | { field: Exclude<ImportField, 'tuition'> }
  | { ignored: Exclude<IgnoredColumnKind, 'not_needed' | 'unknown'> };

const PHONE_WORDS = [
  'telefone',
  'tel',
  'celular',
  'cel',
  'whatsapp',
  'whats',
  'wpp',
  'zap',
  'fone',
  'contato',
];
const DOCUMENT_WORDS = ['cpf', 'rg', 'documento'];
const TUITION_WORDS = ['mensalidade', 'valor'];
const BIRTH_WORDS = ['nascimento', 'nasc', 'dn', 'aniversario'];
const CLASS_WORDS = ['turma', 'categoria', 'grupo'];
const LAST_NAME_WORDS = ['sobrenome'];
const GUARDIAN_WORDS = ['responsavel', 'resp', 'mae', 'pai', 'genitor', 'genitora'];
const NAME_WORDS = ['aluno', 'aluna', 'atleta', 'crianca', 'jogador', 'jogadora', 'nome'];

/**
 * Sugestão para um cabeçalho, pelas palavras dele, sem acento nem maiúsculas. A ordem decide os
 * casos com duas palavras: "Telefone da mãe" é telefone; "CPF da mãe" é documento; "Nome da mãe"
 * é responsável; "Nome do aluno" é aluno.
 */
export function classifyHeader(header: string): Classification | null {
  const normalized = normalizeForSearch(header)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  const words = new Set(normalized.split(' '));
  const has = (list: readonly string[]) => list.some((word) => words.has(word));
  if (has(DOCUMENT_WORDS)) return { ignored: 'document' };
  if (has(PHONE_WORDS)) return { field: 'guardianPhone' };
  if (has(TUITION_WORDS)) return { ignored: 'tuition' };
  if (has(BIRTH_WORDS)) return { field: 'birthDate' };
  if (has(CLASS_WORDS) || normalized === 'time') return { field: 'classGroup' };
  if (has(LAST_NAME_WORDS)) return { field: 'lastName' };
  if (has(GUARDIAN_WORDS)) return { field: 'guardianName' };
  if (has(NAME_WORDS)) return { field: 'name' };
  return null;
}

export function emptyMapping(): ColumnMapping {
  return {
    name: null,
    lastName: null,
    guardianName: null,
    guardianPhone: null,
    classGroup: null,
    birthDate: null,
    tuition: null,
  };
}

/** Campo ou motivo de ficar de fora, no modo. */
function classifyForMode(
  header: string,
  mode: ImportMode,
): { field: ImportField } | { ignored: IgnoredColumnKind } {
  const result = header.trim() === '' ? null : classifyHeader(header);
  if (!result) return { ignored: 'unknown' };
  if (mode === 'students') return result;
  // Mensalidade: o valor vira campo; o que é só de cadastro fica de fora.
  if ('ignored' in result) {
    return result.ignored === 'tuition' ? { field: 'tuition' } : result;
  }
  return TUITION_IMPORT_FIELDS.includes(result.field) ? result : { ignored: 'not_needed' };
}

/** Sugere o mapeamento pelos cabeçalhos (primeira linha não vazia da planilha). */
export function suggestMapping(
  headers: readonly string[],
  mode: ImportMode = 'students',
): MappingSuggestion {
  const mapping = emptyMapping();
  const ambiguous = new Set<ImportField>();
  const columns = headers.map((header, index): ColumnInfo => {
    const result = classifyForMode(header, mode);
    if ('field' in result) {
      if (mapping[result.field] === null) mapping[result.field] = index;
      else ambiguous.add(result.field);
      return { index, header, field: result.field, ignored: null };
    }
    return { index, header, field: null, ignored: result.ignored };
  });
  const missing = requiredImportFields(mode).filter((field) => mapping[field] === null);
  return {
    columns,
    mapping,
    missing,
    ambiguous: importFieldsFor(mode).filter((field) => ambiguous.has(field)),
    needsMapping: missing.length > 0 || ambiguous.size > 0,
  };
}

/** Uma linha de aluno ainda sem validar, venha da planilha ou da lista colada. */
export interface RawStudentRow {
  line: number;
  name: string;
  guardianName: string;
  guardianPhone: string;
  /** `null` quando a origem não tem coluna de turma (o dono escolhe uma para todos). */
  classGroupName: string | null;
  birthDate: Cell;
}

export interface PreparedTable {
  headers: string[];
  /** Linhas de dados (depois do cabeçalho), sem as totalmente vazias. */
  dataRows: SheetRow[];
  suggestion: MappingSuggestion;
}

/** Cabeçalho = primeira linha não vazia. As de depois são os dados. */
export function prepareTable(
  rows: readonly SheetRow[],
  mode: ImportMode = 'students',
): PreparedTable | null {
  const headerIndex = rows.findIndex((row) => !isEmptyRow(row));
  if (headerIndex === -1) return null;
  const headers = rows[headerIndex]!.cells.map((cell) => cellToText(cell));
  const dataRows = rows.slice(headerIndex + 1).filter((row) => !isEmptyRow(row));
  return { headers, dataRows, suggestion: suggestMapping(headers, mode) };
}

/** Aplica o mapeamento. "Nome" + "Sobrenome" separados viram um nome só. */
export function rowsFromTable(
  dataRows: readonly SheetRow[],
  mapping: ColumnMapping,
): RawStudentRow[] {
  const text = (row: SheetRow, field: ImportField) => {
    const index = mapping[field];
    return index === null ? '' : cellToText(row.cells[index]);
  };
  return dataRows.map((row) => ({
    line: row.line,
    name: [text(row, 'name'), text(row, 'lastName')].filter(Boolean).join(' '),
    guardianName: text(row, 'guardianName'),
    guardianPhone: text(row, 'guardianPhone'),
    classGroupName: mapping.classGroup === null ? null : text(row, 'classGroup'),
    birthDate: mapping.birthDate === null ? null : (row.cells[mapping.birthDate] ?? null),
  }));
}

/** Uma linha de valor de mensalidade ainda sem validar. */
export interface RawTuitionRow {
  line: number;
  name: string;
  guardianPhone: string;
  /** Texto (CSV ou texto do .xlsx) ou número (célula numérica do .xlsx). */
  amount: Cell;
}

/** Aplica o mapeamento do modo de mensalidade. "Nome" + "Sobrenome" separados viram um nome só. */
export function tuitionRowsFromTable(
  dataRows: readonly SheetRow[],
  mapping: ColumnMapping,
): RawTuitionRow[] {
  const text = (row: SheetRow, field: ImportField) => {
    const index = mapping[field];
    return index === null ? '' : cellToText(row.cells[index]);
  };
  return dataRows.map((row) => ({
    line: row.line,
    name: [text(row, 'name'), text(row, 'lastName')].filter(Boolean).join(' '),
    guardianPhone: text(row, 'guardianPhone'),
    amount: mapping.tuition === null ? null : (row.cells[mapping.tuition] ?? null),
  }));
}
