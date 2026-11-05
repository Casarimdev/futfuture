/** Valor de uma célula: texto (CSV, texto do XLSX), número (XLSX), booleano ou vazia. */
export type Cell = string | number | boolean | null;

/** Uma linha da planilha, com o número que o Excel mostra ("linha 14"). */
export interface SheetRow {
  line: number;
  cells: Cell[];
}

/**
 * Célula como texto, sem espaço nas pontas. Número sai como o JavaScript escreve (telefone
 * 11912345678 continua 11912345678: abaixo de 1e21 não vira notação científica).
 */
export function cellToText(cell: Cell | undefined): string {
  if (cell === null || cell === undefined || typeof cell === 'boolean') return '';
  if (typeof cell === 'number') return String(cell);
  return cell.trim();
}

export function isEmptyRow(row: SheetRow): boolean {
  return row.cells.every((cell) => cellToText(cell) === '');
}
