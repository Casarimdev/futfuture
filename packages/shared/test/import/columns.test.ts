import { describe, expect, it } from 'vitest';
import {
  classifyHeader,
  parsePastedList,
  prepareTable,
  readImportFile,
  rowsFromTable,
  suggestMapping,
  TEMPLATE_COLUMNS,
  buildTemplateCsv,
} from '../../src';

describe('classifyHeader (sinônimos)', () => {
  it.each([
    ['Nome do aluno', { field: 'name' }],
    ['Aluno', { field: 'name' }],
    ['ATLETA', { field: 'name' }],
    ['Nome', { field: 'name' }],
    ['Nome completo', { field: 'name' }],
    ['Sobrenome', { field: 'lastName' }],
    ['Mãe', { field: 'guardianName' }],
    ['Pai', { field: 'guardianName' }],
    ['Responsável', { field: 'guardianName' }],
    ['Nome da mãe', { field: 'guardianName' }],
    ['Nome do responsável', { field: 'guardianName' }],
    ['Celular', { field: 'guardianPhone' }],
    ['WhatsApp', { field: 'guardianPhone' }],
    ['Fone', { field: 'guardianPhone' }],
    ['Telefone da mãe', { field: 'guardianPhone' }],
    ['Telefone do responsável (WhatsApp)', { field: 'guardianPhone' }],
    ['Turma', { field: 'classGroup' }],
    ['Categoria', { field: 'classGroup' }],
    ['Data de nascimento', { field: 'birthDate' }],
    ['Data nasc.', { field: 'birthDate' }],
    ['DN', { field: 'birthDate' }],
    ['Valor da mensalidade', { ignored: 'tuition' }],
    ['Mensalidade', { ignored: 'tuition' }],
    ['CPF', { ignored: 'document' }],
    ['CPF da mãe', { ignored: 'document' }],
    ['RG do aluno', { ignored: 'document' }],
  ])('%s', (header, expected) => {
    expect(classifyHeader(header)).toEqual(expected);
  });

  it.each(['Horário', 'Observações', 'Idade', 'Camisa'])('%s não é reconhecida', (header) => {
    expect(classifyHeader(header)).toBeNull();
  });
});

describe('suggestMapping', () => {
  it('o modelo é todo reconhecido: a tela de mapeamento nem aparece', () => {
    const suggestion = suggestMapping([...TEMPLATE_COLUMNS]);
    expect(suggestion.needsMapping).toBe(false);
    expect(suggestion.mapping).toEqual({
      name: 0,
      lastName: null,
      guardianName: 1,
      guardianPhone: 2,
      classGroup: 3,
      birthDate: 4,
      // No modo de alunos a mensalidade fica de fora.
      tuition: null,
    });
    expect(suggestion.columns[5]).toMatchObject({ field: null, ignored: 'tuition' });
  });

  it('falta coluna obrigatória: mostra o mapeamento', () => {
    const suggestion = suggestMapping(['Aluno', 'Celular']);
    expect(suggestion.missing).toEqual(['guardianName']);
    expect(suggestion.needsMapping).toBe(true);
  });

  it('duas colunas para o mesmo campo (Mãe e Pai): dúvida, usa a primeira e mostra o mapeamento', () => {
    const suggestion = suggestMapping(['Aluno', 'Mãe', 'Pai', 'Celular']);
    expect(suggestion.ambiguous).toEqual(['guardianName']);
    expect(suggestion.mapping.guardianName).toBe(1);
    expect(suggestion.needsMapping).toBe(true);
  });

  it('CPF e colunas desconhecidas ficam de fora', () => {
    const suggestion = suggestMapping(['Aluno', 'CPF', 'Responsável', 'Fone', 'Obs', '']);
    expect(suggestion.needsMapping).toBe(false);
    expect(suggestion.columns.map((column) => column.ignored)).toEqual([
      null,
      'document',
      null,
      null,
      'unknown',
      'unknown',
    ]);
  });
});

describe('prepareTable e rowsFromTable', () => {
  it('cabeçalho na primeira linha não vazia; Nome + Sobrenome viram um só', () => {
    const table = prepareTable([
      { line: 1, cells: [] },
      { line: 2, cells: ['Nome', 'Sobrenome', 'Mãe', 'Celular'] },
      { line: 3, cells: ['Ana', 'Souza', 'Rita Souza', 12991234567] },
      { line: 4, cells: ['', null, ''] },
      { line: 5, cells: ['Bia', '', 'Rita Souza', '(12) 99123-4567'] },
    ]);
    expect(table?.headers).toEqual(['Nome', 'Sobrenome', 'Mãe', 'Celular']);
    expect(table?.suggestion.needsMapping).toBe(false);
    const rows = rowsFromTable(table!.dataRows, table!.suggestion.mapping);
    expect(rows).toEqual([
      {
        line: 3,
        name: 'Ana Souza',
        guardianName: 'Rita Souza',
        guardianPhone: '12991234567',
        classGroupName: null,
        birthDate: null,
      },
      {
        line: 5,
        name: 'Bia',
        guardianName: 'Rita Souza',
        guardianPhone: '(12) 99123-4567',
        classGroupName: null,
        birthDate: null,
      },
    ]);
  });

  it('com coluna de turma, célula vazia vira texto vazio (sem turma); data fica crua', () => {
    const table = prepareTable([
      { line: 1, cells: ['Aluno', 'Responsável', 'Celular', 'Turma', 'Nascimento'] },
      { line: 2, cells: ['Ana Souza', 'Rita', '12991234567', null, 42800] },
    ]);
    const [row] = rowsFromTable(table!.dataRows, table!.suggestion.mapping);
    expect(row).toMatchObject({ classGroupName: '', birthDate: 42800 });
  });
});

describe('parsePastedList (lista do WhatsApp)', () => {
  it.each([
    ['João Silva - (11) 91234-5678 - mãe Maria', 'João Silva', 'Maria', '(11) 91234-5678'],
    ['João Silva – 11912345678 – Mãe: Maria Souza', 'João Silva', 'Maria Souza', '11912345678'],
    [
      'Pai José Lima, Pedro Lima, +55 12 9 9123-4567',
      'Pedro Lima',
      'José Lima',
      '+55 12 9 9123-4567',
    ],
    ['1. Ana-Luísa Prado - 12 99123 4567 - resp. Inês', 'Ana-Luísa Prado', 'Inês', '12 99123 4567'],
    ['• Bia Souza (12) 99123-4567 (mãe Rita)', 'Bia Souza', 'Rita', '(12) 99123-4567'],
    ['Caio Reis; Paula Reis; 12991234567', 'Caio Reis', 'Paula Reis', '12991234567'],
  ])('%s', (text, name, guardianName, guardianPhone) => {
    expect(parsePastedList(text)).toEqual([
      { line: 1, name, guardianName, guardianPhone, classGroupName: null, birthDate: null },
    ]);
  });

  it('numera pelas linhas do texto, pulando as vazias; falta de parte vira vazio', () => {
    const rows = parsePastedList(
      'Ana Souza - 12991234567 - mãe Rita\n\nSó o nome\r\nmãe - 12991234568',
    );
    expect(rows.map((row) => [row.line, row.name, row.guardianName, row.guardianPhone])).toEqual([
      [1, 'Ana Souza', 'Rita', '12991234567'],
      [3, 'Só o nome', '', ''],
      [4, '', '', '12991234568'],
    ]);
  });

  it('um .txt com a lista é lido como lista colada', () => {
    const bytes = new TextEncoder().encode('Ana Souza - 12991234567 - mãe Rita\n');
    const result = readImportFile(bytes, 'lista.txt');
    expect(result.kind).toBe('list');
  });
});

describe('modelo', () => {
  it('CSV com BOM, ";" e CRLF, nas colunas do escopo, com 2 exemplos', () => {
    const csv = buildTemplateCsv();
    expect(csv.charCodeAt(0) === 0xfeff).toBe(true);
    const lines = csv.slice(1).split('\r\n');
    expect(lines[0]).toBe(
      'Nome do aluno;Nome do responsável;Telefone do responsável (WhatsApp);Turma;Data de nascimento;Valor da mensalidade',
    );
    expect(lines).toHaveLength(4);
    expect(lines[3]).toBe('');
  });

  it('o modelo baixado é lido de volta sem precisar de mapeamento', () => {
    const bytes = new TextEncoder().encode(buildTemplateCsv());
    const result = readImportFile(bytes, 'modelo.csv');
    if (result.kind !== 'table') throw new Error('esperava tabela');
    expect(result.table.suggestion.needsMapping).toBe(false);
    expect(result.table.dataRows).toHaveLength(2);
  });
});
