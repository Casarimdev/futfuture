import { describe, expect, it } from 'vitest';
import {
  noSearchResultsMessage,
  searchSchool,
  SEARCH_MAX_RESULTS,
  type SearchableClassGroup,
  type SearchableStudent,
} from '../src';

const classGroups: SearchableClassGroup[] = [
  {
    id: 'sub9',
    name: 'Sub-9 manhã',
    active: true,
    weekdays: [2, 4],
    start_time: '08:00:00',
    end_time: '09:00:00',
  },
  {
    id: 'sub13',
    name: 'Sub-13 noite',
    active: true,
    weekdays: [1, 3],
    start_time: '18:30:00',
    end_time: '19:30:00',
  },
  {
    id: 'velha',
    name: 'Sub-9 antiga',
    active: false,
    weekdays: [5],
    start_time: '10:00:00',
    end_time: '11:00:00',
  },
];

function student(
  partial: Partial<SearchableStudent> & { id: string; name: string },
): SearchableStudent {
  return { active: true, guardianName: null, classGroupIds: [], ...partial };
}

const students: SearchableStudent[] = [
  student({
    id: 'joao',
    name: 'João Lima',
    guardianName: 'Carla Lima',
    classGroupIds: ['sub9', 'sub13'],
  }),
  student({
    id: 'ana',
    name: 'Ana Júlia Souza',
    guardianName: 'Marcos Souza',
    classGroupIds: ['sub9'],
  }),
  student({ id: 'lia', name: 'Lia Rocha', guardianName: 'Ana Rocha' }),
  student({ id: 'edu', name: 'Eduardo Inativo', active: false, guardianName: 'Rita' }),
];

describe('searchSchool', () => {
  it('ignora acentos e maiúsculas', () => {
    expect(searchSchool('JOAO', { students, classGroups }).map((r) => r.id)).toEqual(['joao']);
    expect(searchSchool('julia', { students, classGroups }).map((r) => r.id)).toEqual(['ana']);
  });

  it('aluno: selo de iniciais e as turmas em ordem alfabética no detalhe', () => {
    expect(searchSchool('joão', { students, classGroups })[0]).toEqual({
      kind: 'student',
      id: 'joao',
      name: 'João Lima',
      badge: 'JL',
      detail: 'Sub-13 noite, Sub-9 manhã',
      type: 'Aluno',
    });
  });

  it('turma: selo "T" e o horário; arquivada não aparece', () => {
    const results = searchSchool('sub-9', { students, classGroups });
    expect(results.map((r) => r.id)).toEqual(['sub9']);
    expect(results[0]).toMatchObject({ badge: 'T', detail: 'Ter e Qui, 8h às 9h', type: 'Turma' });
  });

  it('acha pelo responsável, dizendo quem é, depois dos achados pelo nome', () => {
    // "ana": Ana Júlia (nome começa), Lia Rocha (mãe Ana Rocha).
    const results = searchSchool('ana', { students, classGroups });
    expect(results.map((r) => r.id)).toEqual(['ana', 'lia']);
    expect(results[1]!.detail).toBe('Resp.: Ana Rocha');
  });

  it('coach (sem responsáveis): não acha pelo responsável', () => {
    const hidden = students.map((item) => ({ ...item, guardianName: null }));
    expect(searchSchool('carla', { students: hidden, classGroups })).toEqual([]);
    expect(searchSchool('carla', { students, classGroups }).map((r) => r.id)).toEqual(['joao']);
  });

  it('pelo começo da palavra, não por trecho: "Ana" acha "Ana Clara", não "Juliana" nem "Adriana"', () => {
    const people = [
      student({ id: 'clara', name: 'Ana Clara Souza' }),
      student({ id: 'juliana', name: 'Juliana Rocha' }),
      student({ id: 'adriana', name: 'Adriana Lima' }),
      student({ id: 'lima', name: 'Pedro Ana Lima' }),
    ];
    expect(searchSchool('Ana', { students: people, classGroups: [] }).map((r) => r.id)).toEqual([
      'clara',
      'lima',
    ]);
    expect(searchSchool('ana cl', { students: people, classGroups: [] }).map((r) => r.id)).toEqual([
      'clara',
    ]);
    // Responsável também pelo começo da palavra.
    const byGuardian = [student({ id: 'x', name: 'Bruno', guardianName: 'Mariana Alves' })];
    expect(searchSchool('ana', { students: byGuardian, classGroups: [] })).toEqual([]);
  });

  it('palavra começa depois de hífen: "9" acha "Sub-9"', () => {
    expect(searchSchool('9', { students: [], classGroups }).map((r) => r.id)).toEqual(['sub9']);
  });

  it('ordem: alunos pelo nome, depois turmas, depois alunos só pelo responsável', () => {
    const people = [
      student({ id: 'resp', name: 'Bruno Alves', guardianName: 'Sofia Alves' }),
      student({ id: 'palavra', name: 'Pedro Sousa' }),
      student({ id: 'comeca', name: 'Sofia Lima' }),
    ];
    const groups = [{ ...classGroups[0]!, id: 'g', name: 'Sociedade Sub-11' }];
    expect(searchSchool('so', { students: people, classGroups: groups }).map((r) => r.id)).toEqual([
      'comeca',
      'palavra',
      'g',
      'resp',
    ]);
  });

  it('inativo aparece marcado; aluno sem turma diz isso', () => {
    expect(searchSchool('eduardo', { students, classGroups })[0]!.detail).toBe('Inativo');
    expect(searchSchool('lia', { students, classGroups })[0]!.detail).toBe('Sem turma');
  });

  it(`no máximo ${SEARCH_MAX_RESULTS} resultados; texto vazio não busca`, () => {
    const many = Array.from({ length: 10 }, (_, index) =>
      student({ id: `s${index}`, name: `Aluno ${index}` }),
    );
    expect(searchSchool('aluno', { students: many, classGroups: [] })).toHaveLength(6);
    expect(searchSchool('   ', { students, classGroups })).toEqual([]);
  });

  it('frase sem resultado', () => {
    expect(noSearchResultsMessage(' zé ')).toBe('Nenhum aluno ou turma com "zé".');
  });
});
