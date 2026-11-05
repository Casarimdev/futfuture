import { describe, expect, it } from 'vitest';
import {
  assertRowLimit,
  buildImportRequest,
  excelSerialToIso,
  ImportFileError,
  importFileErrorMessage,
  importRowErrorMessage,
  importStudentsRequestSchema,
  isValidPersonName,
  normalizeForSearch,
  parseImportBirthDate,
  personNameProblem,
  sortPreview,
  summarizePreview,
  TEMPLATE_EXAMPLES,
  unknownClassGroups,
  validateImportRows,
  type ImportClassGroup,
  type RawStudentRow,
  type ValidationContext,
} from '../../src';
import { NAME_NORMALIZATION_CASES } from '../fixtures/nameNormalizationCases';

const TODAY = '2026-11-05';
const SUB9 = '11111111-1111-4111-8111-111111111111';
const SUB11 = '22222222-2222-4222-8222-222222222222';
const SUB13 = '33333333-3333-4333-8333-333333333333';
const SCHOOL = '99999999-9999-4999-8999-999999999999';

const groups: ImportClassGroup[] = [
  { id: SUB9, name: 'Sub-9 Manhã', category: 'Sub-9' },
  { id: SUB11, name: 'Sub-11', category: 'Sub-11' },
  { id: SUB13, name: 'Sub-13 A', category: 'Sub-13' },
];

function raw(line: number, overrides: Partial<RawStudentRow> = {}): RawStudentRow {
  return {
    line,
    name: `Aluno Teste ${'abcdefghij'[line % 10]}`,
    guardianName: 'Rita Souza',
    guardianPhone: `(12) 99123-${String(4000 + line)}`,
    classGroupName: 'sub-9 manha',
    birthDate: null,
    ...overrides,
  };
}

function context(overrides: Partial<ValidationContext> = {}): ValidationContext {
  return { classGroups: groups, existing: [], today: TODAY, ...overrides };
}

describe('normalizeForSearch (mesmos casos do normalize_person_name do banco)', () => {
  it.each(NAME_NORMALIZATION_CASES)('%j → %j', (input, expected) => {
    expect(normalizeForSearch(input)).toBe(expected);
  });
});

describe('nomes', () => {
  it.each(["Ana-Luísa D'Ávila", 'Ana-Luísa D’Ávila', 'João P. Silva', 'Çeylan Ñúñez', 'Zoë'])(
    '%s vale',
    (name) => {
      expect(isValidPersonName(name)).toBe(true);
    },
  );

  it.each([
    ['Maria 2', 'invalid'],
    ['@joao', 'invalid'],
    ['123', 'invalid'],
    ['João (filho)', 'invalid'],
    ['-Ana', 'invalid'],
    ['Ana; Bia', 'invalid'],
    ['   ', 'missing'],
    ['A'.repeat(121), 'too_long'],
  ])('%s: %s', (name, problem) => {
    expect(personNameProblem(name)).toBe(problem);
  });
});

describe('datas', () => {
  it.each([
    [1, '1900-01-01'],
    [59, '1900-02-28'],
    [61, '1900-03-01'],
    [42800, '2017-03-06'],
    [43831, '2020-01-01'],
    [42800.75, '2017-03-06'],
  ])('série %s (1900) → %s', (serial, iso) => {
    expect(excelSerialToIso(serial)).toBe(iso);
  });

  it('série 60 (29/02/1900, que não existiu) e zero não são datas', () => {
    expect(excelSerialToIso(60)).toBeNull();
    expect(excelSerialToIso(0)).toBeNull();
  });

  it('sistema 1904: 0 = 01/01/1904; a mesma data tem série 1462 a menos', () => {
    expect(excelSerialToIso(0, true)).toBe('1904-01-01');
    expect(excelSerialToIso(43831 - 1462, true)).toBe('2020-01-01');
  });

  it.each([
    ['12/03/2017', '2017-03-12'],
    ['1/3/2017', '2017-03-01'],
    ['12-03-2017', '2017-03-12'],
    ['12.03.2017', '2017-03-12'],
    ['2017-03-12', '2017-03-12'],
    ['2017-03-12 00:00:00', '2017-03-12'],
    ['', null],
  ])('%j → %j', (text, iso) => {
    expect(parseImportBirthDate(text, { today: TODAY })).toEqual({ ok: true, value: iso });
  });

  it.each(['31/02/2017', '12/03/17', 'ontem', '01/01/1899', '2017/03/12'])(
    '%s é inválida',
    (text) => {
      expect(parseImportBirthDate(text, { today: TODAY })).toEqual({
        ok: false,
        code: 'birth_date_invalid',
      });
    },
  );

  it('no futuro é erro; hoje vale', () => {
    expect(parseImportBirthDate('06/11/2026', { today: TODAY })).toEqual({
      ok: false,
      code: 'birth_date_future',
    });
    expect(parseImportBirthDate('05/11/2026', { today: TODAY })).toEqual({
      ok: true,
      value: TODAY,
    });
  });
});

describe('validateImportRows', () => {
  it('linha boa: telefone em E.164, nome limpo, turma casada sem acento e maiúsculas', () => {
    const [row] = validateImportRows(
      [raw(2, { name: '  Ana   Souza ', birthDate: '10/05/2016' })],
      context(),
    );
    expect(row).toMatchObject({
      line: 2,
      status: 'ok',
      errors: [],
      warnings: [],
      value: {
        name: 'Ana Souza',
        guardianName: 'Rita Souza',
        guardianPhone: '+5512991234002',
        birthDate: '2016-05-10',
        classGroupId: SUB9,
      },
    });
  });

  it.each(['11912345678', '(11) 91234-5678', '+55 11 9 1234-5678'])(
    'telefone %s é reconhecido',
    (phone) => {
      const [row] = validateImportRows([raw(2, { guardianPhone: phone })], context());
      expect(row?.value.guardianPhone).toBe('+5511912345678');
    },
  );

  it('junta todos os erros da linha e não deixa entrar', () => {
    const [row] = validateImportRows(
      [
        raw(14, {
          name: 'Maria 2',
          guardianName: '',
          guardianPhone: '1234',
          birthDate: '31/02/2016',
          classGroupName: 'Turma que não existe',
        }),
      ],
      context(),
    );
    expect(row?.status).toBe('error');
    expect(row?.errors).toEqual([
      'name_invalid',
      'guardian_name_missing',
      'phone_invalid',
      'birth_date_invalid',
      'class_group_unresolved',
    ]);
  });

  it('telefone vazio é "falta"; telefone errado é "não reconhecido"', () => {
    const rows = validateImportRows(
      [raw(2, { guardianPhone: '' }), raw(3, { guardianPhone: '99' })],
      context(),
    );
    expect(rows.map((row) => row.errors)).toEqual([['phone_missing'], ['phone_invalid']]);
  });

  it('avisos não impedem: só o primeiro nome', () => {
    const [row] = validateImportRows([raw(2, { name: 'Ana' })], context());
    expect(row).toMatchObject({ status: 'ok', warnings: ['name_first_only'] });
  });

  it('mesmo telefone com nomes diferentes de responsável: um só, aviso nas linhas que divergem', () => {
    const phone = '12991230000';
    const rows = validateImportRows(
      [
        raw(2, { name: 'Irmão Um', guardianName: 'Rita Souza', guardianPhone: phone }),
        raw(3, { name: 'Irmão Dois', guardianName: 'RITA  SOUZA', guardianPhone: phone }),
        raw(4, { name: 'Irmão Três', guardianName: 'Rita S. Lima', guardianPhone: phone }),
      ],
      context(),
    );
    expect(rows.map((row) => [row.status, row.warnings])).toEqual([
      ['ok', []],
      ['ok', []],
      ['ok', ['guardian_name_conflict']],
    ]);
  });

  it('responsável já cadastrado com outro nome: aviso, fica o cadastro existente', () => {
    const [row] = validateImportRows(
      [raw(2, { name: 'Irmão Novo', guardianName: 'Outra Pessoa', guardianPhone: '12991230000' })],
      context({
        existing: [
          { name: 'Irmão Antigo', guardianName: 'Rita Souza', guardianPhone: '+5512991230000' },
        ],
      }),
    );
    expect(row).toMatchObject({ status: 'ok', warnings: ['guardian_existing_name'] });
  });

  it('já cadastrado: mesmo nome (sem acento e maiúsculas) e mesmo telefone', () => {
    const [row] = validateImportRows(
      [raw(2, { name: 'JOAO conceição', guardianPhone: '12991230000' })],
      context({
        existing: [
          { name: 'João Conceição', guardianName: 'Rita', guardianPhone: '+5512991230000' },
        ],
      }),
    );
    expect(row?.status).toBe('already_registered');
  });

  it('repetido na própria planilha: a segunda vez aponta para a primeira', () => {
    const rows = validateImportRows(
      [
        raw(2, { name: 'Ana Souza', guardianPhone: '12991230000' }),
        raw(3, { name: 'ana souza', guardianPhone: '(12) 99123-0000' }),
      ],
      context(),
    );
    expect(rows[1]).toMatchObject({ status: 'duplicate_in_file', duplicateOfLine: 2 });
  });

  it('primeira ocorrência com erro não faz a segunda virar repetida', () => {
    const rows = validateImportRows(
      [
        raw(2, { name: 'Ana Souza', guardianPhone: '12991230000', birthDate: 'ontem' }),
        raw(3, { name: 'Ana Souza', guardianPhone: '12991230000' }),
      ],
      context(),
    );
    expect(rows.map((row) => row.status)).toEqual(['error', 'ok']);
  });

  it('as linhas de exemplo do modelo são ignoradas', () => {
    const rows = validateImportRows(
      TEMPLATE_EXAMPLES.map(([name, guardianName, guardianPhone, classGroupName], i) =>
        raw(i + 2, { name, guardianName, guardianPhone, classGroupName }),
      ),
      context(),
    );
    expect(rows.map((row) => row.status)).toEqual(['template_example', 'template_example']);
  });

  describe('turmas', () => {
    it('nome que não casa: o dono escolhe uma turma ou "sem turma"', () => {
      const rows = [
        raw(2, { classGroupName: 'Sub 9 tarde' }),
        raw(3, { classGroupName: 'Escolinha' }),
      ];
      expect(validateImportRows(rows, context()).map((row) => row.errors)).toEqual([
        ['class_group_unresolved'],
        ['class_group_unresolved'],
      ]);
      const chosen = validateImportRows(
        rows,
        context({ classChoices: { 'sub 9 tarde': SUB9, escolinha: null } }),
      );
      expect(chosen.map((row) => [row.status, row.value.classGroupId])).toEqual([
        ['ok', SUB9],
        ['ok', null],
      ]);
    });

    it('escolha de turma que não está entre as ativas não vale', () => {
      const [row] = validateImportRows(
        [raw(2, { classGroupName: 'Velha' })],
        context({ classChoices: { velha: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' } }),
      );
      expect(row?.errors).toEqual(['class_group_unresolved']);
    });

    it('célula de turma vazia: sem turma, sem erro', () => {
      const [row] = validateImportRows([raw(2, { classGroupName: '' })], context());
      expect(row).toMatchObject({ status: 'ok', value: { classGroupId: null } });
    });

    it('sem coluna de turma: a turma escolhida para todos, ou nenhuma', () => {
      const rows = [raw(2, { classGroupName: null }), raw(3, { classGroupName: null })];
      expect(
        validateImportRows(rows, context({ defaultClassGroupId: SUB11 })).map(
          (row) => row.value.classGroupId,
        ),
      ).toEqual([SUB11, SUB11]);
      expect(validateImportRows(rows, context()).map((row) => row.value.classGroupId)).toEqual([
        null,
        null,
      ]);
    });

    it('unknownClassGroups agrupa os nomes e sugere a única turma com a mesma categoria', () => {
      const unknown = unknownClassGroups(
        [
          raw(2, { classGroupName: 'SUB-13' }),
          raw(3, { classGroupName: 'sub-13' }),
          raw(4, { classGroupName: 'Sub-11' }),
          raw(5, { classGroupName: 'Sub-15' }),
          raw(6, { classGroupName: '' }),
        ],
        groups,
      );
      expect(unknown).toEqual([
        { key: 'sub-13', label: 'SUB-13', count: 2, suggestedId: SUB13 },
        { key: 'sub-15', label: 'Sub-15', count: 1, suggestedId: null },
      ]);
    });

    it('a turma das linhas de exemplo do modelo não é perguntada', () => {
      const [name, , guardianPhone] = TEMPLATE_EXAMPLES[1];
      expect(
        unknownClassGroups([raw(2, { name, guardianPhone, classGroupName: 'Sub-15' })], groups),
      ).toEqual([]);
    });

    it('não sugere quando duas turmas têm a categoria', () => {
      const two = [...groups, { id: SUB11 + 'x', name: 'Sub-13 B', category: 'Sub-13' }];
      expect(unknownClassGroups([raw(2, { classGroupName: 'Sub-13' })], two)[0]?.suggestedId).toBe(
        null,
      );
    });
  });
});

describe('limite de linhas', () => {
  it('até 500 passa; 501 avisa quantas são, sem cortar', () => {
    const rows = (n: number) => Array.from({ length: n }, (_, i) => raw(i + 2));
    expect(() => assertRowLimit(rows(500))).not.toThrow();
    let error: unknown;
    try {
      assertRowLimit(rows(612));
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(ImportFileError);
    expect(importFileErrorMessage(error)).toBe(
      'A planilha tem 612 linhas; o limite é 500 por vez. Divida em partes e importe uma de cada vez.',
    );
  });

  it('as linhas de exemplo do modelo não contam', () => {
    const rows = Array.from({ length: 500 }, (_, i) => raw(i + 4));
    const examples = TEMPLATE_EXAMPLES.map(([name, , guardianPhone], i) =>
      raw(i + 2, { name, guardianPhone }),
    );
    expect(() => assertRowLimit([...examples, ...rows])).not.toThrow();
  });
});

describe('prévia', () => {
  const preview = validateImportRows(
    [
      raw(2),
      raw(3, { guardianPhone: '' }),
      raw(4, { name: 'Já Existe', guardianPhone: '12991230000' }),
      raw(5),
      raw(6, { name: 'Maria 2' }),
    ],
    context({
      existing: [
        { name: 'Já Existe', guardianName: 'Rita Souza', guardianPhone: '+5512991230000' },
      ],
    }),
  );

  it('ordem: com problema primeiro, depois as que entram, depois as puladas, por linha', () => {
    expect(sortPreview(preview).map((row) => row.line)).toEqual([3, 6, 2, 5, 4]);
  });

  it('resumo', () => {
    expect(summarizePreview(preview)).toEqual({
      ready: 2,
      errors: 2,
      alreadyRegistered: 1,
      duplicates: 0,
      templateExamples: 0,
      warnings: 0,
    });
  });

  it('pedido: linhas que entram e puladas como dados; com erro só linha e código', () => {
    expect(buildImportRequest(preview, { schoolId: SCHOOL, source: 'xlsx' })).toEqual({
      schoolId: SCHOOL,
      source: 'xlsx',
      rows: [
        expect.objectContaining({ line: 2, guardianPhone: '+5512991234002', classGroupId: SUB9 }),
        expect.objectContaining({ line: 4, name: 'Já Existe' }),
        expect.objectContaining({ line: 5 }),
      ],
      rejected: [
        { line: 3, code: 'phone_missing' },
        { line: 6, code: 'name_invalid' },
      ],
    });
  });

  it('o pedido montado passa no schema da API', () => {
    const request = buildImportRequest(preview, { schoolId: SCHOOL, source: 'xlsx' });
    expect(importStudentsRequestSchema(TODAY).safeParse(request).success).toBe(true);
  });
});

describe('importStudentsRequestSchema', () => {
  const schema = importStudentsRequestSchema(TODAY);
  const row = {
    line: 2,
    name: 'Ana Souza',
    guardianName: 'Rita Souza',
    guardianPhone: '+5512991234567',
    classGroupId: SUB9,
    birthDate: '2016-05-10',
  };
  const valid = { schoolId: SCHOOL, source: 'csv', rows: [row], rejected: [] };

  it('aceita o pedido válido', () => {
    expect(schema.safeParse(valid).success).toBe(true);
  });

  it.each([
    ['nome com número', { rows: [{ ...row, name: 'Ana 2' }] }],
    ['telefone fora do E.164', { rows: [{ ...row, guardianPhone: '12991234567' }] }],
    ['data no futuro', { rows: [{ ...row, birthDate: '2027-01-01' }] }],
    ['data que não existe', { rows: [{ ...row, birthDate: '2016-02-30' }] }],
    ['turma que não é uuid', { rows: [{ ...row, classGroupId: 'sub-9' }] }],
    ['campo a mais (CPF)', { rows: [{ ...row, document: '52998224725' }] }],
    ['código com dado pessoal', { rejected: [{ line: 3, code: 'Ana Souza' }] }],
    ['linha repetida', { rows: [row, row] }],
    ['vazio', { rows: [] }],
    ['origem desconhecida', { source: 'pdf' }],
    ['501 linhas', { rows: Array.from({ length: 501 }, (_, i) => ({ ...row, line: i + 2 })) }],
  ])('recusa %s', (_label, change) => {
    expect(schema.safeParse({ ...valid, ...change }).success).toBe(false);
  });
});

describe('mensagens', () => {
  it('todo código tem frase, e o desconhecido tem uma genérica', () => {
    expect(importRowErrorMessage('phone_invalid')).toContain('DDD');
    expect(importRowErrorMessage('class_group_archived')).toContain('arquivada');
    expect(importRowErrorMessage('qualquer_coisa')).toBe(
      'Não deu para salvar esta linha. Tente importar de novo.',
    );
  });
});
