import type { Document, Element } from '@xmldom/xmldom';
import { ImportFileError, XLSX_MAX_TOTAL_BYTES } from './errors';
import type { Cell, SheetRow } from './table';
import { attribute, child, children, descendant, parseXml, textOf } from './xml';
import { extractEntries, type UnzipBudget } from './zip';

export interface XlsxSheet {
  rows: SheetRow[];
  /** Planilha no sistema de datas de 1904 (opção do Excel no Mac antigo). */
  date1904: boolean;
}

interface Relationship {
  type: string;
  target: string;
}

const ROOT_RELS = '_rels/.rels';

/** Pasta de um caminho dentro do zip: "xl/workbook.xml" → "xl/". */
function dirOf(path: string): string {
  const slash = path.lastIndexOf('/');
  return slash === -1 ? '' : path.slice(0, slash + 1);
}

/** Resolve o Target de um relacionamento relativo à pasta da parte (com "..", ou absoluto). */
function resolvePath(baseDir: string, target: string): string {
  const joined = target.startsWith('/') ? target.slice(1) : baseDir + target;
  const parts: string[] = [];
  for (const part of joined.split('/')) {
    if (part === '..') parts.pop();
    else if (part !== '.' && part !== '') parts.push(part);
  }
  return parts.join('/');
}

/** "xl/workbook.xml" → "xl/_rels/workbook.xml.rels". */
function relsPathOf(path: string): string {
  const dir = dirOf(path);
  return `${dir}_rels/${path.slice(dir.length)}.rels`;
}

function readRelationships(doc: Document): Map<string, Relationship> {
  const map = new Map<string, Relationship>();
  const root = doc.documentElement;
  if (!root) return map;
  for (const rel of children(root, 'Relationship')) {
    const id = attribute(rel, 'Id');
    const type = attribute(rel, 'Type');
    const target = attribute(rel, 'Target');
    if (id && type && target && attribute(rel, 'TargetMode') !== 'External') {
      map.set(id, { type, target });
    }
  }
  return map;
}

function findByType(rels: Map<string, Relationship>, typeSuffix: string): Relationship | undefined {
  return [...rels.values()].find((rel) => rel.type.endsWith(typeSuffix));
}

function required(entries: Map<string, Uint8Array>, path: string): Uint8Array {
  const bytes = entries.get(path.toLowerCase());
  if (!bytes) throw new ImportFileError('not_a_spreadsheet');
  return bytes;
}

/** Texto de um `<si>` ou `<is>`: o `<t>` direto ou as partes `<r><t>` (texto com formatação). */
function richText(element: Element): string {
  const plain = child(element, 't');
  if (plain) return textOf(plain);
  return children(element, 'r')
    .map((run) => textOf(child(run, 't')))
    .join('');
}

function readSharedStrings(doc: Document): string[] {
  const root = doc.documentElement;
  return root ? children(root, 'si').map(richText) : [];
}

/** "C14" → 2 (coluna C, a partir de 0). `null` se não houver referência. */
function columnIndex(ref: string | null): number | null {
  const match = ref ? /^([A-Z]{1,3})\d*$/i.exec(ref) : null;
  if (!match) return null;
  let index = 0;
  for (const letter of match[1]!.toUpperCase()) index = index * 26 + (letter.charCodeAt(0) - 64);
  return index - 1;
}

function cellValue(cell: Element, sharedStrings: string[]): Cell {
  const type = attribute(cell, 't') ?? 'n';
  // Fórmula: vale o valor calculado que o programa guardou em <v>.
  const value = child(cell, 'v');
  switch (type) {
    case 's': {
      const index = Number(textOf(value));
      return Number.isInteger(index) ? (sharedStrings[index] ?? null) : null;
    }
    case 'inlineStr': {
      const inline = child(cell, 'is');
      return inline ? richText(inline) : null;
    }
    case 'str':
    case 'd':
      return value ? textOf(value) : null;
    case 'b':
      return value ? textOf(value) === '1' : null;
    case 'e':
      return null;
    default: {
      if (!value) return null;
      const number = Number(textOf(value));
      return Number.isFinite(number) ? number : null;
    }
  }
}

function readSheet(doc: Document, sharedStrings: string[]): SheetRow[] {
  const sheetData = descendant(doc, 'sheetData');
  if (!sheetData) return [];
  const rows: SheetRow[] = [];
  let previousLine = 0;
  for (const row of children(sheetData, 'row')) {
    const declared = Number(attribute(row, 'r'));
    const line =
      Number.isInteger(declared) && declared > previousLine ? declared : previousLine + 1;
    previousLine = line;
    const cells: Cell[] = [];
    let previousColumn = -1;
    for (const cell of children(row, 'c')) {
      // Célula vazia no meio não aparece no XML: a posição vem da referência.
      const column = columnIndex(attribute(cell, 'r')) ?? previousColumn + 1;
      previousColumn = column;
      while (cells.length < column) cells.push(null);
      cells[column] = cellValue(cell, sharedStrings);
    }
    rows.push({ line, cells });
  }
  return rows;
}

/**
 * Primeira aba visível de um .xlsx. Acha a aba pelo workbook.xml e pelos relacionamentos (não
 * supõe sheet1.xml) e descompacta só os arquivos que precisa, em três passadas.
 */
export function readXlsx(bytes: Uint8Array): XlsxSheet {
  const budget: UnzipBudget = { remaining: XLSX_MAX_TOTAL_BYTES };

  const root = extractEntries(bytes, [ROOT_RELS], budget);
  const office = findByType(
    readRelationships(parseXml(required(root, ROOT_RELS))),
    '/officeDocument',
  );
  if (!office) throw new ImportFileError('not_a_spreadsheet');
  const workbookPath = resolvePath('', office.target);
  const workbookRelsPath = relsPathOf(workbookPath);

  const second = extractEntries(bytes, [workbookPath, workbookRelsPath], budget);
  const workbook = parseXml(required(second, workbookPath));
  const rels = readRelationships(parseXml(required(second, workbookRelsPath)));

  const workbookPr = descendant(workbook, 'workbookPr');
  const date1904Attr = workbookPr ? attribute(workbookPr, 'date1904') : null;
  const date1904 = date1904Attr === '1' || date1904Attr === 'true';

  const sheetsElement = descendant(workbook, 'sheets');
  const sheets = sheetsElement ? children(sheetsElement, 'sheet') : [];
  const visible = sheets.find((sheet) => {
    const state = attribute(sheet, 'state');
    return state !== 'hidden' && state !== 'veryHidden';
  });
  const firstSheet = visible ?? sheets[0];
  const sheetRel = firstSheet ? rels.get(attribute(firstSheet, 'id') ?? '') : undefined;
  if (!sheetRel) throw new ImportFileError('not_a_spreadsheet');

  const baseDir = dirOf(workbookPath);
  const sheetPath = resolvePath(baseDir, sheetRel.target);
  const sharedRel = findByType(rels, '/sharedStrings');
  const sharedPath = sharedRel ? resolvePath(baseDir, sharedRel.target) : null;

  const third = extractEntries(bytes, sharedPath ? [sheetPath, sharedPath] : [sheetPath], budget);
  const sharedBytes = sharedPath ? third.get(sharedPath.toLowerCase()) : undefined;
  const sharedStrings = sharedBytes ? readSharedStrings(parseXml(sharedBytes)) : [];
  const rows = readSheet(parseXml(required(third, sheetPath)), sharedStrings);

  return { rows, date1904 };
}
