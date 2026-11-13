import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  TEMPLATE_COLUMNS,
  buildTemplateCsv,
  buildTuitionImportRequest,
  importTuitionRequestSchema,
  readImportFile,
  sortTuitionPreview,
  suggestMapping,
  summarizeTuitionPreview,
  tuitionRowErrorMessage,
  tuitionRowsFromTable,
  validateTuitionRows,
  type RawTuitionRow,
  type TuitionImportStudent,
} from '../../src';

const dir = join(__dirname, '..', 'fixtures', 'import');

const SCHOOL_ID = '33333333-3333-4333-8333-333333333333';

// Os três alunos das planilhas de exemplo (test/fixtures/import), já cadastrados.
const STUDENTS: TuitionImportStudent[] = [
  {
    id: 'joao',
    name: 'João Conceição',
    guardianPhone: '+5512991234567',
    active: true,
    latestAmountCents: null,
  },
  {
    id: 'ana',
    name: "Ana-Luísa D'Ávila",
    guardianPhone: '+5512988887777',
    active: true,
    latestAmountCents: 15000,
  },
  {
    id: 'lucas',
    name: 'Lucas Peçanha',
    guardianPhone: '+5512997776666',
    active: true,
    latestAmountCents: 12000,
  },
];

function raw(line: number, overrides: Partial<RawTuitionRow> = {}): RawTuitionRow {
  return {
    line,
    name: 'João Conceição',
    guardianPhone: '(12) 99123-4567',
    amount: '150,00',
    ...overrides,
  };
}

describe('mapeamento no modo de mensalidade', () => {
  it('o modelo é reconhecido: valor vira campo, responsável, turma e nascimento ficam de fora', () => {
    const suggestion = suggestMapping([...TEMPLATE_COLUMNS], 'tuition');
    expect(suggestion.needsMapping).toBe(false);
    expect(suggestion.mapping).toEqual({
      name: 0,
      lastName: null,
      guardianName: null,
      guardianPhone: 2,
      classGroup: null,
      birthDate: null,
      tuition: 5,
    });
    expect(suggestion.columns.map((column) => column.ignored)).toEqual([
      null,
      'not_needed',
      null,
      'not_needed',
      'not_needed',
      null,
    ]);
  });

  it('sem a coluna de valor, pede o mapeamento', () => {
    const suggestion = suggestMapping(['Aluno', 'Celular'], 'tuition');
    expect(suggestion.missing).toEqual(['tuition']);
    expect(suggestion.needsMapping).toBe(true);
  });

  it('o modo de alunos continua ignorando o valor', () => {
    const suggestion = suggestMapping([...TEMPLATE_COLUMNS]);
    expect(suggestion.mapping.tuition).toBeNull();
    expect(suggestion.columns[5]).toMatchObject({ ignored: 'tuition' });
  });

  it('um .txt no modo de mensalidade é lido como tabela, nunca como lista colada', () => {
    // Sem a coluna do responsável: no modo de alunos vira lista colada; no de mensalidade, não.
    const bytes = new TextEncoder().encode(
      'Aluno;Celular;Mensalidade\nAna Souza;12991234567;150\n',
    );
    expect(readImportFile(bytes, 'lista.txt').kind).toBe('list');
    const tuition = readImportFile(bytes, 'lista.txt', 'tuition');
    expect(tuition.kind).toBe('table');
    if (tuition.kind === 'table') expect(tuition.table.suggestion.needsMapping).toBe(false);
  });
});

function readPreview(name: string) {
  const result = readImportFile(new Uint8Array(readFileSync(join(dir, name))), name, 'tuition');
  if (result.kind !== 'table') throw new Error('esperava tabela');
  expect(result.table.suggestion.needsMapping).toBe(false);
  const rows = tuitionRowsFromTable(result.table.dataRows, result.table.suggestion.mapping);
  return validateTuitionRows(rows, { students: STUDENTS });
}

// O .xlsx exportado do Excel tem só o valor da linha 2, como número (150): a célula numérica.
it.skipIf(!existsSync(join(dir, 'excel.xlsx')))(
  'excel.xlsx no modo de mensalidade: célula numérica 150 → R$ 150,00, as sem valor com erro',
  () => {
    const preview = readPreview('excel.xlsx');
    expect(preview.map((row) => [row.line, row.status, row.studentId, row.amountCents])).toEqual([
      [2, 'ok', 'joao', 15000],
      [3, 'error', null, null],
      [4, 'error', null, null],
    ]);
    expect(preview.map((row) => row.errors)).toEqual([[], ['amount_missing'], ['amount_missing']]);
  },
);

describe.each([
  ['google-sheets.csv'],
  ['excel-ptbr-windows-1252.csv'],
  ['excel-ptbr-utf8-bom.csv'],
])('%s no modo de mensalidade', (name) => {
  const path = join(dir, name);
  it.skipIf(!existsSync(path))('casa os três alunos pelo nome e telefone e lê os valores', () => {
    const preview = readPreview(name);
    expect(preview.map((row) => [row.line, row.status, row.studentId, row.amountCents])).toEqual([
      [2, 'ok', 'joao', 15000],
      // "R$ 150,00", o mesmo valor que já tem.
      [3, 'unchanged', 'ana', 15000],
      // Sem valor na planilha.
      [4, 'error', null, null],
    ]);
    expect(preview[2]?.errors).toEqual(['amount_missing']);
  });
});

describe('validateTuitionRows', () => {
  it('casa sem acento, maiúsculas e espaços, e com o telefone em qualquer formato', () => {
    const [row] = validateTuitionRows(
      [raw(2, { name: '  JOAO   conceicao ', guardianPhone: '+55 12 9 9123-4567' })],
      { students: STUDENTS },
    );
    expect(row).toMatchObject({
      status: 'ok',
      studentId: 'joao',
      guardianPhone: '+5512991234567',
      amountCents: 15000,
    });
  });

  it('valores como a planilha brasileira escreve', () => {
    const preview = validateTuitionRows(
      [
        raw(2, { amount: '1.250' }),
        raw(3, { name: 'Ana-Luísa D’Ávila', guardianPhone: '12 98888-7777', amount: 150.5 }),
        raw(4, { name: 'Lucas Peçanha', guardianPhone: '12997776666', amount: '1,5' }),
      ],
      { students: STUDENTS },
    );
    expect(preview.map((row) => [row.amountCents, row.errors])).toEqual([
      [125000, []],
      [15050, []],
      [150, []], // R$ 1,50: dentro da faixa (mínimo R$ 1,00)
    ]);
  });

  it.each([
    [{ amount: '' }, 'amount_missing'],
    [{ amount: null }, 'amount_missing'],
    [{ amount: true }, 'amount_missing'],
    [{ amount: 'cento e cinquenta' }, 'amount_invalid'],
    [{ amount: '-150,00' }, 'amount_invalid'],
    [{ amount: -150 }, 'amount_invalid'],
    [{ amount: '0,50' }, 'amount_out_of_range'],
    [{ amount: '10.000,01' }, 'amount_out_of_range'],
    [{ name: '' }, 'name_missing'],
    [{ name: 'João 2' }, 'name_invalid'],
    [{ guardianPhone: '' }, 'phone_missing'],
    [{ guardianPhone: '1234' }, 'phone_invalid'],
    [{ name: 'Fulano Inexistente' }, 'student_not_found'],
    [{ guardianPhone: '(12) 98888-7777' }, 'student_not_found'],
  ])('%j → %s', (change, error) => {
    const [row] = validateTuitionRows([raw(2, change as Partial<RawTuitionRow>)], {
      students: STUDENTS,
    });
    expect(row?.status).toBe('error');
    expect(row?.errors).toContain(error);
  });

  it('dois alunos com o mesmo nome e telefone: ambíguo', () => {
    const twins = [
      { ...STUDENTS[0]!, id: 'a' },
      { ...STUDENTS[0]!, id: 'b' },
    ];
    const [row] = validateTuitionRows([raw(2)], { students: twins });
    expect(row?.errors).toEqual(['student_ambiguous']);
  });

  it('aluno inativo fica com erro', () => {
    const [row] = validateTuitionRows([raw(2)], {
      students: [{ ...STUDENTS[0]!, active: false }],
    });
    expect(row).toMatchObject({ status: 'error', errors: ['student_inactive'], studentId: 'joao' });
  });

  it('o mesmo aluno duas vezes: com o mesmo valor é repetida, com outro valor é conflito', () => {
    const preview = validateTuitionRows([raw(2), raw(3), raw(4, { amount: '160,00' })], {
      students: STUDENTS,
    });
    expect(preview.map((row) => [row.status, row.errors, row.duplicateOfLine])).toEqual([
      ['ok', [], undefined],
      ['duplicate_in_file', [], 2],
      ['error', ['amount_conflict'], 2],
    ]);
  });

  it('as linhas de exemplo do modelo são ignoradas', () => {
    const bytes = new TextEncoder().encode(buildTemplateCsv());
    const result = readImportFile(bytes, 'modelo.csv', 'tuition');
    if (result.kind !== 'table') throw new Error('esperava tabela');
    const rows = tuitionRowsFromTable(result.table.dataRows, result.table.suggestion.mapping);
    const preview = validateTuitionRows(rows, { students: STUDENTS });
    expect(preview.map((row) => row.status)).toEqual(['template_example', 'template_example']);
  });

  it('resumo e ordem da prévia: problemas primeiro, depois os que mudam, depois os iguais', () => {
    const preview = validateTuitionRows(
      [
        raw(2, { name: 'Ana-Luísa D’Ávila', guardianPhone: '12 98888-7777' }),
        raw(3),
        raw(4, { amount: 'x' }),
        raw(5),
      ],
      { students: STUDENTS },
    );
    expect(summarizeTuitionPreview(preview)).toEqual({
      ready: 1,
      unchanged: 1,
      errors: 1,
      duplicates: 1,
      templateExamples: 0,
    });
    expect(sortTuitionPreview(preview).map((row) => row.line)).toEqual([4, 3, 2, 5]);
  });
});

describe('pedido à API', () => {
  const preview = validateTuitionRows(
    [
      raw(2),
      raw(3, { name: 'Ana-Luísa D’Ávila', guardianPhone: '12 98888-7777' }),
      raw(4, { amount: 'x' }),
      raw(5),
    ],
    { students: STUDENTS },
  );

  it('manda as que mudam e as iguais; as com erro só como linha e código; repetidas não vão', () => {
    const request = buildTuitionImportRequest(preview, {
      schoolId: SCHOOL_ID,
      source: 'csv',
      dueDay: 10,
      startMonth: '2026-11-01',
    });
    expect(request).toEqual({
      schoolId: SCHOOL_ID,
      source: 'csv',
      dueDay: 10,
      startMonth: '2026-11-01',
      rows: [
        { line: 2, name: 'João Conceição', guardianPhone: '+5512991234567', amountCents: 15000 },
        { line: 3, name: 'Ana-Luísa D’Ávila', guardianPhone: '+5512988887777', amountCents: 15000 },
      ],
      rejected: [{ line: 4, code: 'amount_invalid' }],
    });
    expect(importTuitionRequestSchema.safeParse(request).success).toBe(true);
  });

  it('a API normaliza o telefone para E.164 com o toBrazilE164 da tarefa 8', () => {
    const parsed = importTuitionRequestSchema.parse({
      schoolId: SCHOOL_ID,
      source: 'xlsx',
      dueDay: null,
      startMonth: null,
      rows: [
        { line: 2, name: 'João Conceição', guardianPhone: '(12) 99999-0000', amountCents: 15000 },
      ],
      rejected: [],
    });
    expect(parsed.rows[0]?.guardianPhone).toBe('+5512999990000');
  });

  it.each([
    [{ guardianPhone: '1234' }],
    [{ amountCents: 150.5 }],
    [{ amountCents: 99 }],
    [{ amountCents: 1000001 }],
    [{ name: 'João 2' }],
    [{ extra: true }],
  ])('recusa a linha %j', (change) => {
    const result = importTuitionRequestSchema.safeParse({
      schoolId: SCHOOL_ID,
      source: 'xlsx',
      dueDay: 10,
      startMonth: '2026-11-01',
      rows: [
        {
          line: 2,
          name: 'João Conceição',
          guardianPhone: '12991234567',
          amountCents: 15000,
          ...change,
        },
      ],
      rejected: [],
    });
    expect(result.success).toBe(false);
  });

  it('recusa lista colada, pedido vazio, linha repetida e mês que não é dia 1', () => {
    const base = {
      schoolId: SCHOOL_ID,
      source: 'xlsx',
      dueDay: 10,
      startMonth: '2026-11-01',
      rows: [{ line: 2, name: 'João Conceição', guardianPhone: '12991234567', amountCents: 15000 }],
      rejected: [],
    };
    expect(importTuitionRequestSchema.safeParse({ ...base, source: 'paste' }).success).toBe(false);
    expect(importTuitionRequestSchema.safeParse({ ...base, rows: [] }).success).toBe(false);
    expect(
      importTuitionRequestSchema.safeParse({ ...base, rejected: [{ line: 2, code: 'x' }] }).success,
    ).toBe(false);
    expect(
      importTuitionRequestSchema.safeParse({ ...base, startMonth: '2026-11-15' }).success,
    ).toBe(false);
    expect(importTuitionRequestSchema.safeParse({ ...base, dueDay: 32 }).success).toBe(false);
  });

  it('cada código de erro tem frase, inclusive os do banco', () => {
    expect(tuitionRowErrorMessage('amount_invalid')).toMatch(/150,00/);
    expect(tuitionRowErrorMessage('student_not_found')).toMatch(/telefone/);
    expect(tuitionRowErrorMessage('tuition_due_day_invalid')).toMatch(/dia do vencimento/);
    expect(tuitionRowErrorMessage('qualquer_coisa')).toMatch(/importar de novo/);
  });
});
