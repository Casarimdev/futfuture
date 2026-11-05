import { strToU8, zipSync, type Zippable } from 'fflate';

/**
 * Monta um .xlsx mínimo à mão, para testar cada caso do leitor. Os arquivos reais exportados do
 * Excel, Google Sheets e LibreOffice ficam em test/fixtures/import (ver README de lá).
 */
export interface XlsxFixtureOptions {
  /** XML de `<sheetData>` da aba lida. */
  sheetData: string;
  /** Itens `<si>` do sharedStrings, já em XML. Sem a lista, o arquivo não tem sharedStrings. */
  sharedStrings?: string[];
  /** Onde a aba fica dentro do zip (o leitor não pode supor sheet1.xml). */
  sheetPath?: string;
  /** Uma aba oculta antes da lida. */
  hiddenFirstSheet?: boolean;
  date1904?: boolean;
  /** Prefixo nos elementos da planilha (`x:c` em vez de `c`). */
  prefix?: string;
  /** Arquivos a mais ou trocados no zip. */
  extra?: Record<string, Uint8Array>;
}

const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PKG_REL = 'http://schemas.openxmlformats.org/package/2006/relationships';

export function buildXlsx(options: XlsxFixtureOptions): Uint8Array {
  const sheetPath = options.sheetPath ?? 'xl/worksheets/sheet1.xml';
  const p = options.prefix ? `${options.prefix}:` : '';
  const ns = options.prefix ? `xmlns:${options.prefix}="${MAIN}"` : `xmlns="${MAIN}"`;
  const sheetTarget = sheetPath.replace(/^xl\//, '');

  const sheets = [
    options.hiddenFirstSheet
      ? `<${p}sheet name="Oculta" sheetId="2" state="hidden" r:id="rIdHidden"/>`
      : '',
    `<${p}sheet name="Alunos" sheetId="1" r:id="rIdSheet"/>`,
  ].join('');

  const files: Zippable = {
    '[Content_Types].xml': strToU8('<?xml version="1.0"?><Types/>'),
    '_rels/.rels': strToU8(
      `<?xml version="1.0"?><Relationships xmlns="${PKG_REL}">` +
        `<Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/>` +
        `</Relationships>`,
    ),
    'xl/workbook.xml': strToU8(
      `<?xml version="1.0"?><${p}workbook ${ns} xmlns:r="${REL}">` +
        (options.date1904 ? `<${p}workbookPr date1904="1"/>` : `<${p}workbookPr/>`) +
        `<${p}sheets>${sheets}</${p}sheets></${p}workbook>`,
    ),
    'xl/_rels/workbook.xml.rels': strToU8(
      `<?xml version="1.0"?><Relationships xmlns="${PKG_REL}">` +
        `<Relationship Id="rIdSheet" Type="${REL}/worksheet" Target="${sheetTarget}"/>` +
        (options.hiddenFirstSheet
          ? `<Relationship Id="rIdHidden" Type="${REL}/worksheet" Target="worksheets/hidden.xml"/>`
          : '') +
        (options.sharedStrings
          ? `<Relationship Id="rIdStrings" Type="${REL}/sharedStrings" Target="sharedStrings.xml"/>`
          : '') +
        `</Relationships>`,
    ),
    [sheetPath]: strToU8(
      `<?xml version="1.0"?><${p}worksheet ${ns}><${p}sheetData>${options.sheetData}</${p}sheetData></${p}worksheet>`,
    ),
  };
  if (options.hiddenFirstSheet) {
    files['xl/worksheets/hidden.xml'] = strToU8(
      `<?xml version="1.0"?><worksheet xmlns="${MAIN}"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Não leia</t></is></c></row></sheetData></worksheet>`,
    );
  }
  if (options.sharedStrings) {
    files['xl/sharedStrings.xml'] = strToU8(
      `<?xml version="1.0"?><${p}sst ${ns}>${options.sharedStrings.join('')}</${p}sst>`,
    );
  }
  Object.assign(files, options.extra);
  return zipSync(files);
}

/** `<si>` simples. */
export function si(text: string): string {
  return `<si><t xml:space="preserve">${text}</t></si>`;
}

/** Linha com células de texto inline nas colunas A, B, C... */
export function inlineRow(line: number, values: string[]): string {
  const cells = values
    .map((value, i) =>
      value === ''
        ? ''
        : `<c r="${String.fromCharCode(65 + i)}${line}" t="inlineStr"><is><t>${value}</t></is></c>`,
    )
    .join('');
  return `<row r="${line}">${cells}</row>`;
}

/**
 * Troca o tamanho descompactado declarado de todos os arquivos do zip (cabeçalho local e
 * diretório central) por `declared`. Simula um zip que mente o tamanho.
 */
export function lieAboutSizes(zip: Uint8Array, declared: number): Uint8Array {
  const out = zip.slice();
  const view = new DataView(out.buffer);
  for (let i = 0; i + 30 < out.length; i++) {
    const signature = view.getUint32(i, true);
    if (signature === 0x04034b50) view.setUint32(i + 22, declared, true);
    else if (signature === 0x02014b50) view.setUint32(i + 24, declared, true);
  }
  return out;
}
