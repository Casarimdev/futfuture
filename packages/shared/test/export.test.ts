import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import {
  EXPORT_SHEET_HEADERS,
  EXPORT_SHEET_NAMES,
  buildSchoolExport,
  buildSchoolExportSheets,
  buildXlsx,
  calendarDateCell,
  centsToDecimalString,
  columnName,
  escapeXml,
  excelDateSerial,
  exportFileName,
  moneyCell,
  readXlsx,
  type SchoolExportData,
} from '../src';

const TZ = 'America/Sao_Paulo';

function parts(bytes: Uint8Array): Record<string, string> {
  const files = unzipSync(bytes);
  return Object.fromEntries(Object.entries(files).map(([name, data]) => [name, strFromU8(data)]));
}

describe('centsToDecimalString: centavos inteiros, sem float', () => {
  it.each([
    [0, '0.00'],
    [1, '0.01'],
    [99, '0.99'],
    [100, '1.00'],
    [15000, '150.00'],
    [123456, '1234.56'],
    [1000000, '10000.00'],
    // 0.1 + 0.2 em float daria 0.30000000000000004; aqui é só inteiro.
    [30, '0.30'],
    [-250, '-2.50'],
    [Number.MAX_SAFE_INTEGER, '90071992547409.91'],
  ])('%i → %s', (cents, text) => {
    expect(centsToDecimalString(cents)).toBe(text);
  });

  it('recusa valor que não é inteiro', () => {
    expect(() => centsToDecimalString(1.5)).toThrow(RangeError);
  });
});

describe('peças do .xlsx', () => {
  it('número de série de data do Excel (sistema de 1900)', () => {
    expect(excelDateSerial('1900-03-01')).toBe(61);
    expect(excelDateSerial('2026-11-13')).toBe(46339);
    expect(excelDateSerial('2028-02-29')).toBe(46812);
  });

  it('letra da coluna', () => {
    expect([0, 25, 26, 27, 701, 702].map(columnName)).toEqual(['A', 'Z', 'AA', 'AB', 'ZZ', 'AAA']);
  });

  it('escape de XML e caracteres que o XML não aceita', () => {
    expect(escapeXml('Tom & Jerry <"x">')).toBe('Tom &amp; Jerry &lt;&quot;x&quot;&gt;');
    expect(escapeXml('a\u0000b\u0007c\td\ne')).toBe('abc\td\ne');
    expect(escapeXml('⚽ ok')).toBe('⚽ ok');
    expect(escapeXml('solto \uD800 fim')).toBe('solto  fim');
  });
});

describe('buildXlsx', () => {
  const bytes = buildXlsx([
    {
      name: 'Alunos',
      header: ['Nome', 'Valor (R$)', 'Data', 'Número'],
      rows: [
        ["Ana-Luísa D'Ávila", moneyCell(15000), calendarDateCell('2026-11-13'), 7],
        ['João & Conceição <Ç>', moneyCell(1), null, null],
        ['=SOMA(A1:A9)', moneyCell(123456), calendarDateCell('2016-03-12'), 0],
      ],
    },
    { name: 'Responsáveis', header: ['Nome'], rows: [['Maria']] },
  ]);

  it('volta pela leitura da tarefa 8: acentos, apóstrofo, ç e números', () => {
    const sheet = readXlsx(bytes);
    expect(sheet.date1904).toBe(false);
    expect(sheet.rows.map((r) => r.cells)).toEqual([
      ['Nome', 'Valor (R$)', 'Data', 'Número'],
      ["Ana-Luísa D'Ávila", 150, 46339, 7],
      ['João & Conceição <Ç>', 0.01],
      ['=SOMA(A1:A9)', 1234.56, 42441, 0],
    ]);
  });

  it('texto vai como inlineStr (nunca fórmula) e dinheiro com o formato de real', () => {
    const files = parts(bytes);
    const sheet = files['xl/worksheets/sheet1.xml']!;
    expect(sheet).toContain(
      '<c r="A4" t="inlineStr"><is><t xml:space="preserve">=SOMA(A1:A9)</t></is></c>',
    );
    expect(sheet).not.toContain('<f>');
    expect(sheet).toContain('<c r="B2" s="2"><v>150.00</v></c>');
    expect(sheet).toContain('<c r="C2" s="3"><v>46339</v></c>');
    expect(sheet).toContain('<pane ySplit="1"');
    expect(files['xl/styles.xml']).toContain('formatCode="&quot;R$&quot;\\ #,##0.00"');
    expect(files['xl/styles.xml']).toContain('formatCode="dd/mm/yyyy"');
  });

  it('uma aba por item, na ordem, com os nomes', () => {
    const files = parts(bytes);
    expect(Object.keys(files).sort()).toEqual(
      [
        '[Content_Types].xml',
        '_rels/.rels',
        'xl/_rels/workbook.xml.rels',
        'xl/styles.xml',
        'xl/workbook.xml',
        'xl/worksheets/sheet1.xml',
        'xl/worksheets/sheet2.xml',
      ].sort(),
    );
    expect(files['xl/workbook.xml']).toContain(
      '<sheet name="Alunos" sheetId="1" r:id="rId1"/><sheet name="Responsáveis" sheetId="2" r:id="rId2"/>',
    );
  });

  it('recusa nome de aba inválido, planilha sem aba e número quebrado', () => {
    expect(() => buildXlsx([])).toThrow(RangeError);
    expect(() => buildXlsx([{ name: 'a/b', header: ['x'], rows: [] }])).toThrow(RangeError);
    expect(() => buildXlsx([{ name: 'x'.repeat(32), header: ['x'], rows: [] }])).toThrow(
      RangeError,
    );
    expect(() => buildXlsx([{ name: 'x', header: ['x'], rows: [[1.5]] }])).toThrow(RangeError);
  });
});

// ---------------------------------------------------------------------------
// Exportação da escola
// ---------------------------------------------------------------------------

const DATA: SchoolExportData = {
  today: '2026-11-13',
  students: [
    {
      id: 's2',
      name: 'Bruno Ávila',
      guardian_id: 'g1',
      active: true,
      created_at: '2026-11-02T02:30:00Z', // 1/11 23h30 em São Paulo
      birth_date: '2016-03-12',
      tuition_amount_cents: 15000,
      tuition_due_day: 10,
      tuition_discount_percent: 10,
      tuition_discount_reason: 'sibling',
    },
    {
      id: 's1',
      name: 'Ana Ávila',
      guardian_id: 'g1',
      active: false,
      created_at: '2026-10-05T15:00:00Z',
      birth_date: null,
      tuition_amount_cents: null,
      tuition_due_day: null,
      tuition_discount_percent: null,
      tuition_discount_reason: null,
    },
  ],
  guardians: [{ id: 'g1', name: 'Maria Ávila', phone: '+5512991234567', email: null }],
  class_groups: [
    {
      id: 'c1',
      name: 'Sub-9',
      weekdays: [3, 1],
      start_time: '18:00:00',
      end_time: '19:30:00',
      category: null,
      capacity: 20,
      active: true,
    },
    {
      id: 'c2',
      name: 'Goleiros',
      weekdays: [6],
      start_time: '09:00:00',
      end_time: '10:00:00',
      category: 'Goleiro',
      capacity: null,
      active: false,
    },
  ],
  enrollments: [
    { student_id: 's2', class_group_id: 'c1' },
    { student_id: 's2', class_group_id: 'c2' },
  ],
  invoices: [
    {
      student_id: 's2',
      guardian_id: 'g1',
      reference_month: '2026-11-01',
      due_date: '2026-11-10',
      amount_cents: 13500,
      status: 'pending',
      method: null,
      paid_at: null,
      paid_amount_cents: null,
      cancelled_at: null,
    },
    {
      student_id: 's2',
      guardian_id: 'g1',
      reference_month: '2026-10-01',
      due_date: '2026-10-10',
      amount_cents: 13500,
      status: 'paid_manual',
      method: 'manual',
      paid_at: '2026-10-09T15:00:00Z',
      paid_amount_cents: 13500,
      cancelled_at: null,
    },
    {
      student_id: 's1',
      guardian_id: 'g1',
      reference_month: '2026-10-01',
      due_date: '2026-10-10',
      amount_cents: 15000,
      status: 'cancelled',
      method: null,
      paid_at: null,
      paid_amount_cents: null,
      cancelled_at: '2026-10-20T12:00:00Z',
    },
  ],
};

describe('buildSchoolExportSheets', () => {
  const sheets = buildSchoolExportSheets(DATA, TZ);

  it('quatro abas, com exatamente os cabeçalhos aprovados', () => {
    expect(sheets.map((s) => s.name)).toEqual([...EXPORT_SHEET_NAMES]);
    expect(sheets.map((s) => s.header)).toEqual([
      [
        'Nome',
        'Situação',
        'Turmas atuais',
        'Responsável',
        'Telefone do responsável',
        'Data de nascimento',
        'Mensalidade atual (R$)',
        'Desconto (%)',
        'Motivo do desconto',
        'Dia do vencimento',
        'Cadastrado em',
      ],
      ['Nome', 'Telefone', 'E-mail', 'Alunos'],
      [
        'Nome',
        'Dias',
        'Início',
        'Fim',
        'Categoria',
        'Limite de alunos',
        'Situação',
        'Alunos ativos',
      ],
      [
        'Aluno',
        'Responsável',
        'Mês de referência',
        'Vencimento',
        'Valor (R$)',
        'Situação',
        'Forma',
        'Pago em',
        'Valor pago (R$)',
        'Cancelada em',
      ],
    ]);
  });

  it('nenhuma coluna de CPF, observações, ids ou de quem mexeu', () => {
    const headers = Object.values(EXPORT_SHEET_HEADERS).flat().join(' | ').toLowerCase();
    // "id" como palavra (sem pegar "mensalIDade").
    expect(headers).not.toMatch(/\bids?\b/);
    for (const word of ['cpf', 'documento', 'observa', 'médic', 'baixa por', 'desfe']) {
      expect(headers).not.toContain(word);
    }
  });

  it('alunos: por nome, turmas atuais, telefone formatado e mensalidade do mês', () => {
    expect(sheets[0]!.rows).toEqual([
      [
        'Ana Ávila',
        'Inativo',
        null,
        'Maria Ávila',
        '(12) 99123-4567',
        null,
        null,
        null,
        null,
        null,
        calendarDateCell('2026-10-05'),
      ],
      [
        'Bruno Ávila',
        'Ativo',
        'Goleiros, Sub-9',
        'Maria Ávila',
        '(12) 99123-4567',
        calendarDateCell('2016-03-12'),
        moneyCell(15000),
        10,
        'Irmãos',
        10,
        // Cadastrado às 23h30 de 1/11 em São Paulo (já 2/11 em UTC).
        calendarDateCell('2026-11-01'),
      ],
    ]);
  });

  it('responsáveis e turmas', () => {
    expect(sheets[1]!.rows).toEqual([
      ['Maria Ávila', '(12) 99123-4567', null, 'Ana Ávila, Bruno Ávila'],
    ]);
    expect(sheets[2]!.rows).toEqual([
      ['Goleiros', 'Sáb', '09:00', '10:00', 'Goleiro', null, 'Arquivada', 1],
      ['Sub-9', 'Seg e Qua', '18:00', '19:30', null, 20, 'Ativa', 1],
    ]);
  });

  it('cobranças: por mês e nome, situação efetiva, forma e datas no fuso da escola', () => {
    expect(sheets[3]!.rows).toEqual([
      [
        'Ana Ávila',
        'Maria Ávila',
        '10/2026',
        calendarDateCell('2026-10-10'),
        moneyCell(15000),
        'Cancelada',
        null,
        null,
        null,
        calendarDateCell('2026-10-20'),
      ],
      [
        'Bruno Ávila',
        'Maria Ávila',
        '10/2026',
        calendarDateCell('2026-10-10'),
        moneyCell(13500),
        'Pago por fora',
        'Pago por fora',
        calendarDateCell('2026-10-09'),
        moneyCell(13500),
        null,
      ],
      [
        'Bruno Ávila',
        'Maria Ávila',
        '11/2026',
        calendarDateCell('2026-11-10'),
        moneyCell(13500),
        // Pendente vencida em 10/11, hoje 13/11.
        'Atrasado',
        null,
        null,
        null,
        null,
      ],
    ]);
  });

  it('o arquivo abre pela leitura da tarefa 8, com o valor em reais', () => {
    const files = parts(buildSchoolExport(DATA, TZ));
    expect(Object.keys(files).filter((f) => f.startsWith('xl/worksheets/'))).toHaveLength(4);
    const students = readXlsx(buildSchoolExport(DATA, TZ));
    expect(students.rows[2]!.cells[6]).toBe(150);
    expect(files['xl/worksheets/sheet4.xml']).toContain('<v>135.00</v>');
  });
});

describe('exportFileName', () => {
  it('sem acento nem espaço, com a data', () => {
    expect(exportFileName('Escolinha São José F.C.', '2026-11-13')).toBe(
      'futfuture-escolinha-sao-jose-f-c-2026-11-13.xlsx',
    );
    expect(exportFileName('!!!', '2026-11-13')).toBe('futfuture-escola-2026-11-13.xlsx');
    expect(exportFileName('a'.repeat(80), '2026-11-13')).toBe(
      `futfuture-${'a'.repeat(40)}-2026-11-13.xlsx`,
    );
  });
});
