/** Limites da leitura no aparelho. */
export const IMPORT_MAX_FILE_BYTES = 5 * 1024 * 1024;
export const IMPORT_MAX_ROWS = 500;
/** Por arquivo de dentro do .xlsx e no total, conferidos durante a descompactação. */
export const XLSX_MAX_ENTRY_BYTES = 20 * 1024 * 1024;
export const XLSX_MAX_TOTAL_BYTES = 40 * 1024 * 1024;

export type ImportFileErrorCode =
  | 'file_too_large'
  | 'file_empty'
  | 'not_a_spreadsheet'
  | 'file_corrupt'
  | 'uncompressed_too_large'
  | 'too_many_rows';

/** Problema com o arquivo inteiro (não com uma linha). A mensagem sai de `importFileErrorMessage`. */
export class ImportFileError extends Error {
  readonly code: ImportFileErrorCode;
  /** Quantas linhas a planilha tem, quando o código é `too_many_rows`. */
  readonly rowCount: number | undefined;

  constructor(code: ImportFileErrorCode, rowCount?: number) {
    super(code);
    this.name = 'ImportFileError';
    this.code = code;
    this.rowCount = rowCount;
  }
}
