import { visibleColumns, type DataColumn } from '../src/components';

const columns: DataColumn[] = [
  { key: 'name', label: 'Aluno' },
  { key: 'groups', label: 'Outras turmas' },
  { key: 'status', label: 'Situação' },
];

describe('visibleColumns', () => {
  it('tira a coluna em que nenhuma linha tem valor', () => {
    const rows = [
      { name: 'Ana', groups: '', status: '' },
      { name: 'Bia', groups: 'Sub-11', status: null },
    ];
    expect(visibleColumns(columns, rows).map((column) => column.key)).toEqual(['name', 'groups']);
  });

  it('mantém a coluna se uma linha só tiver valor (texto ou elemento)', () => {
    const rows = [
      { name: 'Ana', groups: '', status: false },
      { name: 'Bia', groups: '', status: { type: 'selo' } as unknown as string },
    ];
    expect(visibleColumns(columns, rows).map((column) => column.key)).toEqual(['name', 'status']);
  });

  it('a primeira coluna (o nome) fica sempre, mesmo sem linhas', () => {
    expect(visibleColumns(columns, []).map((column) => column.key)).toEqual(['name']);
  });
});
