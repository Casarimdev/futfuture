import { strToU8, zipSync } from 'fflate';

// Escrita mínima de .xlsx (Office Open XML): um .zip com o XML das abas, montado aqui e
// compactado pelo fflate (o mesmo da leitura da tarefa 8). Sem biblioteca nova.
//
// Texto vai como `inlineStr`, que o Excel e o Google Sheets nunca tratam como fórmula (um
// "=SOMA(...)" digitado num nome continua texto). Dinheiro vai como número com formato de real,
// escrito a partir dos centavos por conta inteira, sem float.

/** Dinheiro em centavos inteiros. */
export interface MoneyCell {
  kind: 'money';
  cents: number;
}

/** Data de calendário "YYYY-MM-DD". */
export interface DateCell {
  kind: 'date';
  date: string;
}

/** Texto, inteiro, dinheiro, data ou vazio. */
export type XlsxCell = string | number | MoneyCell | DateCell | null;

export interface XlsxSheetInput {
  /** Até 31 caracteres, sem `[]:*?/\`. */
  name: string;
  header: readonly string[];
  rows: readonly (readonly XlsxCell[])[];
}

export function moneyCell(cents: number): MoneyCell {
  return { kind: 'money', cents };
}

export function calendarDateCell(date: string): DateCell {
  return { kind: 'date', date };
}

/**
 * Centavos como número decimal com ponto, por quociente e resto inteiros:
 * 15000 → "150.00", 1 → "0.01", -250 → "-2.50". Nunca divide em float.
 */
export function centsToDecimalString(cents: number): string {
  if (!Number.isSafeInteger(cents)) {
    throw new RangeError('centsToDecimalString espera centavos inteiros');
  }
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  const reais = Math.trunc(abs / 100);
  const rest = abs - reais * 100;
  return `${sign}${reais}.${String(rest).padStart(2, '0')}`;
}

const EXCEL_EPOCH_UTC = Date.UTC(1899, 11, 30);
const DAY_MS = 86_400_000;

/**
 * Número de série do Excel para "YYYY-MM-DD" (sistema de 1900; dias desde 30/12/1899, o que já
 * compensa o 29/02/1900 que o Excel conta). Meia-noite UTC menos meia-noite UTC: dias inteiros.
 */
export function excelDateSerial(date: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) throw new RangeError('excelDateSerial espera YYYY-MM-DD');
  const utc = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return (utc - EXCEL_EPOCH_UTC) / DAY_MS;
}

/** "A", "B", ..., "Z", "AA". */
export function columnName(index: number): string {
  let name = '';
  let n = index + 1;
  while (n > 0) {
    const rest = (n - 1) % 26;
    name = String.fromCharCode(65 + rest) + name;
    n = Math.floor((n - 1) / 26);
  }
  return name;
}

/**
 * Tira o que o XML 1.0 não aceita: caracteres de controle (menos tab e quebras de linha),
 * U+FFFE/U+FFFF e metades de par substituto soltas. Laço em vez de regex com lookbehind, que
 * nem todo motor de JavaScript do celular aceita.
 */
function stripInvalidXml(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        out += text[i]! + text[i + 1]!;
        i++;
      }
      continue;
    }
    if (code >= 0xdc00 && code <= 0xdfff) continue;
    if (code === 0xfffe || code === 0xffff) continue;
    if (code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d) continue;
    out += text[i]!;
  }
  return out;
}

export function escapeXml(text: string): string {
  return stripInvalidXml(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Estilos (índices em cellXfs): 0 normal, 1 cabeçalho em negrito, 2 dinheiro, 3 data.
const STYLE_HEADER = 1;
const STYLE_MONEY = 2;
const STYLE_DATE = 3;

const STYLES_XML =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
  '<numFmts count="2">' +
  '<numFmt numFmtId="164" formatCode="&quot;R$&quot;\\ #,##0.00"/>' +
  '<numFmt numFmtId="165" formatCode="dd/mm/yyyy"/>' +
  '</numFmts>' +
  '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font>' +
  '<font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
  '<fills count="2"><fill><patternFill patternType="none"/></fill>' +
  '<fill><patternFill patternType="gray125"/></fill></fills>' +
  '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
  '<cellXfs count="4">' +
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
  '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
  '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
  '<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
  '</cellXfs>' +
  '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
  '</styleSheet>';

function cellXml(ref: string, cell: XlsxCell, style = 0): string {
  const s = style ? ` s="${style}"` : '';
  if (cell === null || cell === '') return '';
  if (typeof cell === 'string') {
    return `<c r="${ref}" t="inlineStr"${s}><is><t xml:space="preserve">${escapeXml(cell)}</t></is></c>`;
  }
  if (typeof cell === 'number') {
    if (!Number.isSafeInteger(cell)) throw new RangeError('Número de planilha precisa ser inteiro');
    return `<c r="${ref}"${s}><v>${cell}</v></c>`;
  }
  if (cell.kind === 'money') {
    return `<c r="${ref}" s="${STYLE_MONEY}"><v>${centsToDecimalString(cell.cents)}</v></c>`;
  }
  return `<c r="${ref}" s="${STYLE_DATE}"><v>${excelDateSerial(cell.date)}</v></c>`;
}

function displayWidth(cell: XlsxCell): number {
  if (cell === null) return 0;
  if (typeof cell === 'string') return cell.length;
  if (typeof cell === 'number') return String(cell).length;
  return cell.kind === 'money' ? centsToDecimalString(cell.cents).length + 4 : 10;
}

function sheetXml(sheet: XlsxSheetInput): string {
  const widths = sheet.header.map((title, column) =>
    Math.min(
      60,
      Math.max(8, title.length, ...sheet.rows.map((row) => displayWidth(row[column] ?? null))) + 2,
    ),
  );
  const cols = widths
    .map((width, i) => `<col min="${i + 1}" max="${i + 1}" width="${width}" customWidth="1"/>`)
    .join('');
  const lines = [sheet.header, ...sheet.rows].map((row, rowIndex) => {
    const line = rowIndex + 1;
    const cells = row
      .map((cell, column) =>
        cellXml(`${columnName(column)}${line}`, cell, rowIndex === 0 ? STYLE_HEADER : 0),
      )
      .join('');
    return `<row r="${line}">${cells}</row>`;
  });
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<sheetViews><sheetView workbookViewId="0">' +
    '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' +
    '</sheetView></sheetViews>' +
    `<cols>${cols}</cols>` +
    `<sheetData>${lines.join('')}</sheetData>` +
    '</worksheet>'
  );
}

const INVALID_SHEET_NAME = /[[\]:*?/\\]/;

/** Monta o .xlsx com uma aba por item de `sheets`, na ordem. */
export function buildXlsx(sheets: readonly XlsxSheetInput[]): Uint8Array {
  if (sheets.length === 0) throw new RangeError('A planilha precisa de pelo menos uma aba');
  for (const sheet of sheets) {
    if (sheet.name.length === 0 || sheet.name.length > 31 || INVALID_SHEET_NAME.test(sheet.name)) {
      throw new RangeError('Nome de aba inválido');
    }
  }
  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
        sheets
          .map(
            (_, i) =>
              `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
          )
          .join('') +
        '</Types>',
    ),
    '_rels/.rels': strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
        '</Relationships>',
    ),
    'xl/workbook.xml': strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
        '<sheets>' +
        sheets
          .map(
            (sheet, i) =>
              `<sheet name="${escapeXml(sheet.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`,
          )
          .join('') +
        '</sheets></workbook>',
    ),
    'xl/_rels/workbook.xml.rels': strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        sheets
          .map(
            (_, i) =>
              `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
          )
          .join('') +
        `<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
        '</Relationships>',
    ),
    'xl/styles.xml': strToU8(STYLES_XML),
  };
  sheets.forEach((sheet, i) => {
    files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(sheetXml(sheet));
  });
  return zipSync(files, { level: 6 });
}

export const XLSX_MIME_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
