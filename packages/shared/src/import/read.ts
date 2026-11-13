import { parsePastedList } from './paste';
import { prepareTable, type ImportMode, type PreparedTable, type RawStudentRow } from './columns';
import { detectDelimiter, parseCsv } from './csv';
import { decodeText } from './decode';
import { IMPORT_MAX_FILE_BYTES, ImportFileError } from './errors';
import { readXlsx } from './xlsx';

export type ReadImportResult =
  | { kind: 'table'; source: 'csv' | 'xlsx'; table: PreparedTable; date1904: boolean }
  | { kind: 'list'; source: 'paste'; rows: RawStudentRow[] };

function startsWith(bytes: Uint8Array, signature: readonly number[]): boolean {
  return signature.every((byte, i) => bytes[i] === byte);
}

const ZIP = [0x50, 0x4b, 0x03, 0x04];
// Formato antigo do Office (.xls) e outros arquivos OLE.
const OLE = [0xd0, 0xcf, 0x11, 0xe0];
const PDF = [0x25, 0x50, 0x44, 0x46];

/** Texto com caractere de controle que não aparece em planilha: é arquivo binário. */
function looksBinary(text: string): boolean {
  // eslint-disable-next-line no-control-regex -- é exatamente o que se procura
  return /[\u0000-\u0008\u000e-\u001f]/.test(text.slice(0, 4096));
}

function tableOrEmpty(table: PreparedTable | null): PreparedTable {
  if (!table || table.dataRows.length === 0) throw new ImportFileError('file_empty');
  return table;
}

/**
 * Lê o arquivo escolhido, inteiro no aparelho: .xlsx pelo conteúdo (não pelo nome), .xls e
 * outros binários recusados com mensagem clara, o resto como texto. Um .txt sem as colunas
 * obrigatórias no cabeçalho é lido como lista colada (só no modo de alunos: a mensalidade vem
 * sempre de uma planilha).
 */
export function readImportFile(
  bytes: Uint8Array,
  fileName: string,
  mode: ImportMode = 'students',
): ReadImportResult {
  if (bytes.length === 0) throw new ImportFileError('file_empty');
  if (bytes.length > IMPORT_MAX_FILE_BYTES) throw new ImportFileError('file_too_large');

  if (startsWith(bytes, ZIP)) {
    const { rows, date1904 } = readXlsx(bytes);
    return {
      kind: 'table',
      source: 'xlsx',
      table: tableOrEmpty(prepareTable(rows, mode)),
      date1904,
    };
  }
  if (startsWith(bytes, OLE) || startsWith(bytes, PDF) || /\.(xlsx?|ods)$/i.test(fileName)) {
    throw new ImportFileError('not_a_spreadsheet');
  }

  const { text } = decodeText(bytes);
  if (looksBinary(text)) throw new ImportFileError('not_a_spreadsheet');

  const table = prepareTable(parseCsv(text, detectDelimiter(text)), mode);
  if (
    mode === 'students' &&
    /\.txt$/i.test(fileName) &&
    (!table || table.suggestion.missing.length > 0)
  ) {
    return { kind: 'list', source: 'paste', rows: readPastedText(text) };
  }
  return { kind: 'table', source: 'csv', table: tableOrEmpty(table), date1904: false };
}

/** Texto colado na tela. */
export function readPastedText(text: string): RawStudentRow[] {
  const rows = parsePastedList(text);
  if (rows.length === 0) throw new ImportFileError('file_empty');
  return rows;
}
