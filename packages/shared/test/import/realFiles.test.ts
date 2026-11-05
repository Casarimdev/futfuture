import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readImportFile, rowsFromTable, validateImportRows } from '../../src';

// Planilhas salvas pelos próprios programas (ver test/fixtures/import/README.md). O conteúdo é o
// mesmo nas três: cabeçalho do modelo e três alunos fictícios.
const dir = join(__dirname, '..', 'fixtures', 'import');
const FILES = ['excel.xlsx', 'google-sheets.xlsx', 'libreoffice.xlsx'] as const;

describe.each(FILES)('%s', (name) => {
  const path = join(dir, name);
  it.skipIf(!existsSync(path))(
    'lê o modelo com acentos, data como data e telefone como número',
    () => {
      const result = readImportFile(new Uint8Array(readFileSync(path)), name);
      if (result.kind !== 'table') throw new Error('esperava tabela');
      expect(result.source).toBe('xlsx');
      expect(result.table.suggestion.needsMapping).toBe(false);

      const rows = rowsFromTable(result.table.dataRows, result.table.suggestion.mapping);
      const preview = validateImportRows(rows, {
        classGroups: [
          { id: '11111111-1111-4111-8111-111111111111', name: 'Sub-9', category: null },
          { id: '22222222-2222-4222-8222-222222222222', name: 'Sub-11', category: null },
        ],
        existing: [],
        today: '2026-11-05',
        date1904: result.date1904,
      });
      expect(preview.map((row) => [row.line, row.status, row.value])).toEqual([
        [
          2,
          'ok',
          {
            name: 'João Conceição',
            guardianName: 'Maria Conceição',
            guardianPhone: '+5512991234567',
            birthDate: '2017-03-12',
            classGroupId: '11111111-1111-4111-8111-111111111111',
          },
        ],
        [
          3,
          'ok',
          {
            name: "Ana-Luísa D'Ávila",
            guardianName: "Inês D'Ávila",
            guardianPhone: '+5512988887777',
            birthDate: '2014-11-05',
            classGroupId: null,
          },
        ],
        [
          4,
          'ok',
          {
            name: 'Lucas Peçanha',
            guardianName: 'Cláudia Peçanha',
            guardianPhone: '+5512997776666',
            birthDate: null,
            classGroupId: '22222222-2222-4222-8222-222222222222',
          },
        ],
      ]);
    },
  );
});
