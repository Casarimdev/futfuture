import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { extractEntries, ImportFileError, readImportFile, readXlsx } from '../../src';
import { buildXlsx, inlineRow, lieAboutSizes, si } from './xlsxFixture';

function codeOf(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (error) {
    return error instanceof ImportFileError ? error.code : `outro: ${String(error)}`;
  }
  return undefined;
}

describe('readXlsx', () => {
  it('lê sharedStrings, texto com formatação em partes e entidades', () => {
    const bytes = buildXlsx({
      sharedStrings: [
        si('Nome do aluno'),
        si('Jo&#227;o &amp; Cia'),
        '<si><r><rPr><b/></rPr><t>Ana </t></r><r><t>Luísa</t></r><rPh><t>fonético</t></rPh></si>',
      ],
      sheetData:
        '<row r="1"><c r="A1" t="s"><v>0</v></c></row>' +
        '<row r="2"><c r="A2" t="s"><v>1</v></c></row>' +
        '<row r="3"><c r="A3" t="s"><v>2</v></c></row>',
    });
    expect(readXlsx(bytes).rows).toEqual([
      { line: 1, cells: ['Nome do aluno'] },
      { line: 2, cells: ['João & Cia'] },
      { line: 3, cells: ['Ana Luísa'] },
    ]);
  });

  it('lê inlineStr, número, booleano, fórmula (valor calculado), str e erro', () => {
    const bytes = buildXlsx({
      sheetData:
        '<row r="1">' +
        '<c r="A1" t="inlineStr"><is><t>Texto</t></is></c>' +
        '<c r="B1"><v>11912345678</v></c>' +
        '<c r="C1" t="b"><v>1</v></c>' +
        '<c r="D1"><f>SUM(1,2)</f><v>3</v></c>' +
        '<c r="E1" t="str"><f>A1&amp;"!"</f><v>Texto!</v></c>' +
        '<c r="F1" t="e"><v>#DIV/0!</v></c>' +
        '</row>',
    });
    expect(readXlsx(bytes).rows[0]?.cells).toEqual(['Texto', 11912345678, true, 3, 'Texto!', null]);
  });

  it('põe cada célula na coluna da referência, com vazias no meio, e respeita o número da linha', () => {
    const bytes = buildXlsx({
      sheetData:
        '<row r="1"><c r="A1" t="inlineStr"><is><t>A</t></is></c><c r="C1" t="inlineStr"><is><t>C</t></is></c></row>' +
        '<row r="14"><c r="B14" t="inlineStr"><is><t>B</t></is></c></row>',
    });
    expect(readXlsx(bytes).rows).toEqual([
      { line: 1, cells: ['A', null, 'C'] },
      { line: 14, cells: [null, 'B'] },
    ]);
  });

  it('acha a aba pelo workbook e pelos relacionamentos, sem supor sheet1.xml, e pula a oculta', () => {
    const bytes = buildXlsx({
      sheetPath: 'xl/worksheets/alunos-2026.xml',
      hiddenFirstSheet: true,
      sheetData: inlineRow(1, ['Nome do aluno']),
    });
    expect(readXlsx(bytes).rows).toEqual([{ line: 1, cells: ['Nome do aluno'] }]);
  });

  it('lê elementos com prefixo (x:c)', () => {
    const bytes = buildXlsx({
      prefix: 'x',
      sheetData:
        '<x:row r="1"><x:c r="A1" t="inlineStr"><x:is><x:t>Com prefixo</x:t></x:is></x:c></x:row>',
    });
    expect(readXlsx(bytes).rows[0]?.cells).toEqual(['Com prefixo']);
  });

  it('diz se a planilha usa o sistema de datas de 1904', () => {
    expect(readXlsx(buildXlsx({ sheetData: '', date1904: true })).date1904).toBe(true);
    expect(readXlsx(buildXlsx({ sheetData: '' })).date1904).toBe(false);
  });

  it('recusa DOCTYPE (entidades que expandem sem fim)', () => {
    const bomb =
      '<?xml version="1.0"?><!DOCTYPE lolz [<!ENTITY lol "lol"><!ENTITY lol2 "&lol;&lol;">]>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData/></worksheet>';
    const bytes = buildXlsx({
      sheetData: '',
      extra: { 'xl/worksheets/sheet1.xml': strToU8(bomb) },
    });
    expect(codeOf(() => readXlsx(bytes))).toBe('file_corrupt');
  });

  it('XML quebrado vira arquivo danificado, sem travar', () => {
    const bytes = buildXlsx({
      sheetData: '',
      extra: { 'xl/worksheets/sheet1.xml': strToU8('<worksheet><sheetData><row>') },
    });
    expect(codeOf(() => readXlsx(bytes))).toBe('file_corrupt');
  });

  it('zip que não é planilha do Office (ex.: .ods, .docx sem aba) é recusado com mensagem clara', () => {
    expect(codeOf(() => readXlsx(zipSync({ mimetype: strToU8('application/vnd.oasis') })))).toBe(
      'not_a_spreadsheet',
    );
  });

  it('zip cortado no meio vira arquivo danificado', () => {
    const bytes = buildXlsx({ sheetData: inlineRow(1, ['Nome']) });
    expect(codeOf(() => readXlsx(bytes.subarray(0, 200)))).toMatch(
      /file_corrupt|not_a_spreadsheet/,
    );
  });
});

describe('limite de tamanho descompactado', () => {
  // 30 MB de zeros compactam para ~30 KB. O zip declara 100 bytes.
  const big = new Uint8Array(30 * 1024 * 1024);

  it('para durante a descompactação, sem confiar no tamanho declarado', () => {
    const honest = buildXlsx({ sheetData: '', extra: { 'xl/worksheets/sheet1.xml': big } });
    const lying = lieAboutSizes(honest, 100);
    expect(lying.length).toBeLessThan(1024 * 1024);
    expect(codeOf(() => readXlsx(lying))).toBe('uncompressed_too_large');
  });

  it('extractEntries para assim que passa do limite do arquivo, sem descompactar tudo', () => {
    const zip = lieAboutSizes(zipSync({ 'a.xml': big }), 100);
    const budget = { remaining: Number.MAX_SAFE_INTEGER };
    expect(codeOf(() => extractEntries(zip, ['a.xml'], budget, 1024 * 1024))).toBe(
      'uncompressed_too_large',
    );
    // Parou bem antes dos 30 MB (cada pedaço do zip vira no máximo ~8 MB).
    expect(Number.MAX_SAFE_INTEGER - budget.remaining).toBeLessThan(10 * 1024 * 1024);
  });

  it('o limite total vale somando os arquivos', () => {
    const zip = zipSync({ 'a.xml': new Uint8Array(600), 'b.xml': new Uint8Array(600) });
    expect(codeOf(() => extractEntries(zip, ['a.xml', 'b.xml'], { remaining: 1000 }))).toBe(
      'uncompressed_too_large',
    );
    expect(extractEntries(zip, ['a.xml'], { remaining: 1000 }).get('a.xml')?.length).toBe(600);
  });

  it('só descompacta os arquivos pedidos', () => {
    const zip = zipSync({ 'a.xml': strToU8('a'), 'grande.bin': big });
    const budget = { remaining: 10 };
    const entries = extractEntries(zip, ['A.XML'], budget);
    expect([...entries.keys()]).toEqual(['a.xml']);
    expect(budget.remaining).toBe(9);
  });
});

describe('readImportFile', () => {
  it('reconhece o .xlsx pelo conteúdo', () => {
    const bytes = buildXlsx({
      sheetData:
        inlineRow(1, ['Nome do aluno', 'Nome do responsável', 'Telefone']) +
        inlineRow(2, ['Ana Souza', 'Rita Souza', '12991234567']),
    });
    const result = readImportFile(bytes, 'alunos.xlsx');
    expect(result.kind).toBe('table');
    if (result.kind !== 'table') return;
    expect(result.source).toBe('xlsx');
    expect(result.table.headers).toEqual(['Nome do aluno', 'Nome do responsável', 'Telefone']);
    expect(result.table.dataRows).toEqual([
      { line: 2, cells: ['Ana Souza', 'Rita Souza', '12991234567'] },
    ]);
  });

  it.each([
    [
      '.xls antigo',
      new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0]),
      'velho.xls',
    ],
    ['PDF', strToU8('%PDF-1.7 ...'), 'alunos.pdf'],
    ['.xlsx que não é zip', strToU8('Nome;Telefone'), 'renomeado.xlsx'],
    ['binário qualquer', new Uint8Array([0x00, 0x01, 0x02, 0x03, 0x41]), 'foto.csv'],
  ])('%s: pede para salvar como .xlsx ou CSV', (_label, bytes, name) => {
    expect(codeOf(() => readImportFile(bytes, name))).toBe('not_a_spreadsheet');
  });

  it('arquivo acima de 5 MB é recusado antes de ler', () => {
    expect(codeOf(() => readImportFile(new Uint8Array(5 * 1024 * 1024 + 1), 'a.csv'))).toBe(
      'file_too_large',
    );
  });

  it('arquivo vazio ou só com cabeçalho', () => {
    expect(codeOf(() => readImportFile(new Uint8Array(), 'a.csv'))).toBe('file_empty');
    expect(codeOf(() => readImportFile(strToU8('Nome;Telefone\r\n;\r\n'), 'a.csv'))).toBe(
      'file_empty',
    );
  });
});
