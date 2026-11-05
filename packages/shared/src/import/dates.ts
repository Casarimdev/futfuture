import { BIRTH_DATE_MIN_YEAR, calendarDate } from '../student';
import { cellToText, type Cell } from './table';

const DAY_MS = 24 * 60 * 60 * 1000;

function isoFromUtc(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/**
 * Número de série de data do Excel → "YYYY-MM-DD". A parte das horas é descartada.
 * Sistema 1900: 1 = 01/01/1900, e o Excel conta um 29/02/1900 que não existiu (série 60).
 * Sistema 1904: 0 = 01/01/1904.
 */
export function excelSerialToIso(serial: number, date1904 = false): string | null {
  if (!Number.isFinite(serial)) return null;
  const whole = Math.floor(serial);
  if (date1904) {
    if (whole < 0) return null;
    return isoFromUtc(Date.UTC(1904, 0, 1) + whole * DAY_MS);
  }
  if (whole < 1 || whole === 60) return null;
  const days = whole < 60 ? whole - 1 : whole - 2;
  return isoFromUtc(Date.UTC(1900, 0, 1) + days * DAY_MS);
}

export type BirthDateResult =
  | { ok: true; value: string | null }
  | { ok: false; code: 'birth_date_invalid' | 'birth_date_future' };

/**
 * Data de nascimento da planilha: vazia, `12/03/2017` (também `1/3/2017`, com `-` ou `.`),
 * `2017-03-12` ou o número de série do Excel. Precisa existir, ser de 1900 em diante e não
 * estar no futuro. Ano com 2 dígitos não vale (17 é 1917 ou 2017?).
 */
export function parseImportBirthDate(
  cell: Cell | undefined,
  { today, date1904 = false }: { today: string; date1904?: boolean },
): BirthDateResult {
  let iso: string | null;
  if (typeof cell === 'number') {
    iso = excelSerialToIso(cell, date1904);
  } else {
    const text = cellToText(cell);
    if (text === '') return { ok: true, value: null };
    const br = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(text);
    const isoMatch = /^(\d{4})-(\d{2})-(\d{2})(?:[T ][\d:.]+Z?)?$/.exec(text);
    if (br) iso = calendarDate(Number(br[3]), Number(br[2]), Number(br[1]));
    else if (isoMatch)
      iso = calendarDate(Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3]));
    else iso = null;
  }
  if (!iso || Number(iso.slice(0, 4)) < BIRTH_DATE_MIN_YEAR) {
    return { ok: false, code: 'birth_date_invalid' };
  }
  if (iso > today) return { ok: false, code: 'birth_date_future' };
  return { ok: true, value: iso };
}
