import { normalizeForSearch } from '../student';
import { cellToText, isEmptyRow, type Cell, type SheetRow } from './table';

/** Campos que a importação lê de uma planilha. */
export type ImportField =
  'name' | 'lastName' | 'guardianName' | 'guardianPhone' | 'classGroup' | 'birthDate';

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

/** Colunas reconhecidas e deixadas de fora: mensalidade (tarefa 9), CPF/RG (dado mínimo). */
export type IgnoredColumnKind = 'tuition' | 'document' | 'unknown';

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

type Classification = { field: ImportField } | { ignored: Exclude<IgnoredColumnKind, 'unknown'> };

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
  };
}

/** Sugere o mapeamento pelos cabeçalhos (primeira linha não vazia da planilha). */
export function suggestMapping(headers: readonly string[]): MappingSuggestion {
  const mapping = emptyMapping();
  const ambiguous = new Set<ImportField>();
  const columns = headers.map((header, index): ColumnInfo => {
    const result = header.trim() === '' ? null : classifyHeader(header);
    if (result && 'field' in result) {
      if (mapping[result.field] === null) mapping[result.field] = index;
      else ambiguous.add(result.field);
      return { index, header, field: result.field, ignored: null };
    }
    return { index, header, field: null, ignored: result ? result.ignored : 'unknown' };
  });
  const missing = REQUIRED_IMPORT_FIELDS.filter((field) => mapping[field] === null);
  return {
    columns,
    mapping,
    missing,
    ambiguous: IMPORT_FIELDS.filter((field) => ambiguous.has(field)),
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
export function prepareTable(rows: readonly SheetRow[]): PreparedTable | null {
  const headerIndex = rows.findIndex((row) => !isEmptyRow(row));
  if (headerIndex === -1) return null;
  const headers = rows[headerIndex]!.cells.map((cell) => cellToText(cell));
  const dataRows = rows.slice(headerIndex + 1).filter((row) => !isEmptyRow(row));
  return { headers, dataRows, suggestion: suggestMapping(headers) };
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
