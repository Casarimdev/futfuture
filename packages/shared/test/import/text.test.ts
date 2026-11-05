import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  decodeText,
  decodeUtf8Strict,
  decodeWindows1252,
  detectDelimiter,
  parseCsv,
  readImportFile,
} from '../../src';

const fixture = (name: string) =>
  new Uint8Array(readFileSync(join(__dirname, '..', 'fixtures', 'import', name)));

const EXPECTED_ROWS = [
  ['João Conceição', 'Maria Conceição', '(12) 99123-4567', 'Sub-9', '12/03/2017', '150,00'],
  ["Ana-Luísa D'Ávila", "Inês D'Ávila", '12 98888-7777', 'Sub-11', '05/11/2014', 'R$ 150,00'],
  ['Lucas Peçanha', 'Mãe; Cláudia', '+55 12 9 9777-6666', '', '', ''],
];

describe('decodeText', () => {
  it('Windows-1252: ç, ã, é e os caracteres de 0x80 a 0x9F', () => {
    const bytes = new Uint8Array([0x63, 0xe7, 0xe3, 0xe9, 0x80, 0x93, 0x94, 0x96]);
    expect(decodeText(bytes)).toEqual({ text: 'cçãé€“”–', encoding: 'windows-1252' });
  });

  it('UTF-8 válido continua UTF-8, com e sem BOM', () => {
    const utf8 = new Uint8Array([0x4a, 0x6f, 0xc3, 0xa3, 0x6f]);
    expect(decodeText(utf8)).toEqual({ text: 'João', encoding: 'utf-8' });
    expect(decodeText(new Uint8Array([0xef, 0xbb, 0xbf, ...utf8]))).toEqual({
      text: 'João',
      encoding: 'utf-8',
    });
  });

  it('UTF-16 com BOM (Excel "Texto Unicode")', () => {
    const le = new Uint8Array([0xff, 0xfe, 0x4a, 0x00, 0xe3, 0x00]);
    expect(decodeText(le)).toEqual({ text: 'Jã', encoding: 'utf-16le' });
    const be = new Uint8Array([0xfe, 0xff, 0x00, 0x4a, 0x00, 0xe3]);
    expect(decodeText(be)).toEqual({ text: 'Jã', encoding: 'utf-16be' });
  });

  it('UTF-8 estrito recusa forma longa, sequência cortada e metade de par substituto', () => {
    expect(decodeUtf8Strict(new Uint8Array([0xc0, 0xaf]))).toBeNull();
    expect(decodeUtf8Strict(new Uint8Array([0xc3]))).toBeNull();
    expect(decodeUtf8Strict(new Uint8Array([0xed, 0xa0, 0x80]))).toBeNull();
    expect(decodeUtf8Strict(new Uint8Array([0xf0, 0x9f, 0x98, 0x80]))).toBe('😀');
  });

  it('a tabela do Windows-1252 bate com a do navegador/Node em todos os 256 bytes', () => {
    const all = new Uint8Array(256).map((_, i) => i);
    expect(decodeWindows1252(all)).toBe(new TextDecoder('windows-1252').decode(all));
  });
});

describe('parseCsv e detectDelimiter', () => {
  it('aspas, aspas dobradas, separador e quebra de linha dentro de aspas', () => {
    const text = 'a;b;c\r\n"x;y";"diz ""oi""";"linha 1\nlinha 2"\r\nfim;;\r\n';
    expect(parseCsv(text, ';')).toEqual([
      { line: 1, cells: ['a', 'b', 'c'] },
      { line: 2, cells: ['x;y', 'diz "oi"', 'linha 1\nlinha 2'] },
      { line: 3, cells: ['fim', '', ''] },
    ]);
  });

  it('última linha sem quebra no fim, LF e CR sozinhos', () => {
    expect(parseCsv('a,b\nc,d', ',')).toEqual([
      { line: 1, cells: ['a', 'b'] },
      { line: 2, cells: ['c', 'd'] },
    ]);
    expect(parseCsv('a\rb', ',')).toHaveLength(2);
  });

  it.each([
    ['Nome;Telefone;Turma\nAna;(12) 9;Sub-9', ';'],
    ['Nome,Telefone,Turma\nAna,"(12) 9",Sub-9', ','],
    ['Nome\tTelefone\nAna\t12', '\t'],
    // Vírgula no valor da mensalidade não engana: o cabeçalho tem ";".
    ['Nome;Valor\nAna;150,00\nBia;1.250,00', ';'],
    // Separador dentro de aspas não conta.
    ['"Nome, completo";Telefone\nAna;12', ';'],
  ])('%j → %j', (text, delimiter) => {
    expect(detectDelimiter(text)).toBe(delimiter);
  });
});

describe('CSV de verdade (test/fixtures/import)', () => {
  it.each(['excel-ptbr-windows-1252.csv', 'excel-ptbr-utf8-bom.csv', 'google-sheets.csv'])(
    '%s: lê cabeçalho, acentos e linhas',
    (name) => {
      const result = readImportFile(fixture(name), name);
      expect(result.kind).toBe('table');
      if (result.kind !== 'table') return;
      expect(result.source).toBe('csv');
      expect(result.table.headers[1]).toBe('Nome do responsável');
      expect(result.table.dataRows.map((row) => row.cells)).toEqual(EXPECTED_ROWS);
      expect(result.table.dataRows.map((row) => row.line)).toEqual([2, 3, 4]);
      expect(result.table.suggestion.needsMapping).toBe(false);
    },
  );
});
