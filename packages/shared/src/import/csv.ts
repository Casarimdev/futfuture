import type { SheetRow } from './table';

export type CsvDelimiter = ';' | ',' | '\t';
const DELIMITERS: readonly CsvDelimiter[] = [';', ',', '\t'];

/**
 * Registros de um CSV (RFC 4180): aspas, aspas dobradas (`""`), quebra de linha dentro de aspas,
 * CRLF ou LF. Cada registro é uma linha da planilha, mesmo que ocupe mais de uma linha do texto.
 */
export function parseCsv(text: string, delimiter: CsvDelimiter): SheetRow[] {
  const rows: SheetRow[] = [];
  let cells: string[] = [];
  let field = '';
  let quoted = false;
  let i = 0;

  const endField = () => {
    cells.push(field);
    field = '';
  };
  const endRow = () => {
    endField();
    rows.push({ line: rows.length + 1, cells });
    cells = [];
  };

  while (i < text.length) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        quoted = false;
      } else {
        field += ch;
      }
      i += 1;
      continue;
    }
    if (ch === '"' && field === '') {
      quoted = true;
    } else if (ch === delimiter) {
      endField();
    } else if (ch === '\r' || ch === '\n') {
      endRow();
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
    } else {
      field += ch;
    }
    i += 1;
  }
  // Última linha sem quebra no fim.
  if (field !== '' || cells.length > 0) endRow();
  return rows;
}

/** Quantas vezes cada separador aparece fora de aspas em cada uma das primeiras linhas. */
function countsPerLine(text: string, delimiter: CsvDelimiter, maxLines: number): number[] {
  const counts: number[] = [];
  let count = 0;
  let quoted = false;
  let lineHasContent = false;
  for (let i = 0; i < text.length && counts.length < maxLines; i++) {
    const ch = text[i]!;
    if (ch === '"') quoted = !quoted;
    else if (!quoted && ch === delimiter) count += 1;
    else if (!quoted && (ch === '\n' || ch === '\r')) {
      if (lineHasContent) counts.push(count);
      count = 0;
      lineHasContent = false;
      continue;
    }
    lineHasContent = true;
  }
  if (lineHasContent && counts.length < maxLines) counts.push(count);
  return counts;
}

/**
 * Separador do CSV: o Excel em português salva com `;`, o Google Sheets com `,`. Escolhe o que
 * aparece no cabeçalho e se repete igual no maior número das primeiras linhas.
 */
export function detectDelimiter(text: string): CsvDelimiter {
  let best: CsvDelimiter = ';';
  let bestScore = -1;
  for (const delimiter of DELIMITERS) {
    const counts = countsPerLine(text, delimiter, 10);
    const header = counts[0] ?? 0;
    if (header === 0) continue;
    const consistent = counts.filter((count) => count === header).length;
    const score = consistent * 1000 + header;
    if (score > bestScore) {
      best = delimiter;
      bestScore = score;
    }
  }
  return best;
}
