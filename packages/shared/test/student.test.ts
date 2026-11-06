import { describe, expect, it } from 'vitest';
import {
  archiveWarningMessage,
  classGroupErrorMessage,
  fieldErrors,
  filterStudents,
  formatCpfInput,
  formatDateInput,
  formatStudentCount,
  isValidCpf,
  NETWORK_ERROR_MESSAGE,
  normalizeForSearch,
  parseBirthDate,
  phoneSchema,
  sortByName,
  STUDENT_FILTER_ALL,
  STUDENT_FILTER_NONE,
  studentEditSchema,
  studentErrorMessage,
  studentSchema,
  toDateInput,
  UNKNOWN_ERROR_MESSAGE,
  type StudentInput,
} from '../src';

describe('isValidCpf', () => {
  it.each(['52998224725', '529.982.247-25', '11144477735'])('aceita %s', (cpf) => {
    expect(isValidCpf(cpf)).toBe(true);
  });

  it.each([
    '52998224724', // dígito errado
    '5299822472', // curto
    '529982247251', // longo
    '00000000000',
    '11111111111',
    '',
  ])('recusa %s', (cpf) => {
    expect(isValidCpf(cpf)).toBe(false);
  });
});

describe('formatCpfInput', () => {
  it.each([
    ['', ''],
    ['529', '529'],
    ['5299', '529.9'],
    ['529982247', '529.982.247'],
    ['5299822472', '529.982.247-2'],
    ['52998224725', '529.982.247-25'],
    ['529982247259999', '529.982.247-25'],
    ['529.982.247-25', '529.982.247-25'],
  ])('%s → %s', (input, expected) => {
    expect(formatCpfInput(input)).toBe(expected);
  });
});

describe('data de nascimento', () => {
  it.each([
    ['1', '1'],
    ['10', '10'],
    ['100', '10/0'],
    ['1005', '10/05'],
    ['10052', '10/05/2'],
    ['10052016', '10/05/2016'],
    ['100520169', '10/05/2016'],
  ])('máscara %s → %s', (input, expected) => {
    expect(formatDateInput(input)).toBe(expected);
  });

  const today = '2026-11-04';

  it.each([
    ['10/05/2016', '2016-05-10'],
    ['29/02/2016', '2016-02-29'],
    ['04/11/2026', '2026-11-04'],
    ['01/01/1900', '1900-01-01'],
  ])('%s → %s', (input, expected) => {
    expect(parseBirthDate(input, today)).toBe(expected);
  });

  it.each([
    '31/02/2016', // não existe
    '29/02/2015', // não é bissexto
    '10/13/2016', // mês 13
    '05/11/2026', // amanhã
    '31/12/1899',
    '10/05/16',
    '2016-05-10',
    '',
  ])('recusa %s', (input) => {
    expect(parseBirthDate(input, today)).toBeNull();
  });

  it('volta para o campo como dia/mês/ano', () => {
    expect(toDateInput('2016-05-10')).toBe('10/05/2016');
  });
});

describe('studentSchema', () => {
  const minimal: StudentInput = {
    name: ' Pedro Souza ',
    birthDate: '',
    document: '',
    guardianName: ' Carla Souza ',
    guardianPhone: '(12) 99123-4567',
    guardianEmail: '',
    guardianDocument: '',
    classGroupId: 'turma-1',
  };

  it('só nome, turma e nome e telefone do responsável bastam', () => {
    expect(studentSchema.parse(minimal)).toEqual({
      name: 'Pedro Souza',
      birthDate: null,
      document: null,
      guardianName: 'Carla Souza',
      guardianPhone: '+5512991234567',
      guardianEmail: null,
      guardianDocument: null,
      classGroupId: 'turma-1',
    });
  });

  it('normaliza os opcionais: data, CPF só com dígitos, e-mail em minúsculas', () => {
    expect(
      studentSchema.parse({
        ...minimal,
        birthDate: '10/05/2016',
        document: '529.982.247-25',
        guardianEmail: ' Carla@Example.TEST ',
        guardianDocument: '111.444.777-35',
      }),
    ).toMatchObject({
      birthDate: '2016-05-10',
      document: '52998224725',
      guardianEmail: 'carla@example.test',
      guardianDocument: '11144477735',
    });
  });

  it('diz o que falta em cada campo obrigatório', () => {
    const result = studentSchema.safeParse({
      ...minimal,
      name: ' ',
      guardianName: '',
      guardianPhone: '',
      classGroupId: '',
    });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(fieldErrors(result.error)).toEqual({
      name: 'Digite o nome do aluno.',
      guardianName: 'Digite o nome do responsável.',
      guardianPhone: 'Digite o telefone ou WhatsApp do responsável.',
      classGroupId: 'Escolha a turma do aluno.',
    });
  });

  it('recusa os opcionais inválidos sem repetir o valor na mensagem', () => {
    const values = {
      birthDate: '31/02/2016',
      document: '529.982.247-24',
      guardianEmail: 'carla@',
      guardianDocument: '000.000.000-00',
      guardianPhone: '(12) 9123-456',
    };
    const result = studentSchema.safeParse({ ...minimal, ...values });
    expect(result.success).toBe(false);
    if (result.success) return;
    const errors = fieldErrors<keyof StudentInput>(result.error);
    expect(Object.keys(errors).sort()).toEqual(Object.keys(values).sort());
    for (const [field, value] of Object.entries(values)) {
      expect(errors[field as keyof StudentInput]).not.toContain(value);
    }
  });

  it('nome com mais de 120 letras não passa', () => {
    const result = studentSchema.safeParse({ ...minimal, name: 'a'.repeat(121) });
    expect(result.success).toBe(false);
  });

  it('a edição não pede turma', () => {
    expect(studentEditSchema.parse(minimal)).not.toHaveProperty('classGroupId');
  });

  it('o telefone da escola continua com a mensagem dela', () => {
    const result = phoneSchema.safeParse('');
    expect(result.error?.issues[0]?.message).toBe('Digite o telefone ou WhatsApp da escola.');
  });
});

describe('busca, filtro e ordem', () => {
  const students = [
    { id: '1', name: 'João Silva', guardianName: 'Carla Lima', classGroupIds: ['a'] },
    { id: '2', name: 'Ana Souza', guardianName: 'Márcia Souza', classGroupIds: ['a', 'b'] },
    { id: '3', name: 'Bruno Prado', guardianName: null, classGroupIds: [] },
    { id: '4', name: 'Ágata Reis', guardianName: 'José Reis', classGroupIds: ['b'] },
  ];
  const ids = (list: { id: string }[]) => list.map((s) => s.id);

  it('normaliza sem acento e em minúsculas', () => {
    expect(normalizeForSearch('  JOÃO Ágata ')).toBe('joao agata');
  });

  it('acha pelo nome do aluno, sem acento nem maiúsculas', () => {
    expect(ids(filterStudents(students, { query: 'joao', filter: STUDENT_FILTER_ALL }))).toEqual([
      '1',
    ]);
    expect(ids(filterStudents(students, { query: 'AGATA', filter: STUDENT_FILTER_ALL }))).toEqual([
      '4',
    ]);
  });

  it('acha pelo nome do responsável, e responsável vazio não quebra', () => {
    expect(ids(filterStudents(students, { query: 'marcia', filter: STUDENT_FILTER_ALL }))).toEqual([
      '2',
    ]);
    expect(ids(filterStudents(students, { query: 'prado', filter: STUDENT_FILTER_ALL }))).toEqual([
      '3',
    ]);
  });

  it('pelo começo das palavras, não por trecho', () => {
    // "ouza" está dentro de "Souza", mas nenhuma palavra começa com ele.
    expect(ids(filterStudents(students, { query: 'ouza', filter: STUDENT_FILTER_ALL }))).toEqual(
      [],
    );
    expect(ids(filterStudents(students, { query: 'souza', filter: STUDENT_FILTER_ALL }))).toEqual([
      '2',
    ]);
    expect(ids(filterStudents(students, { query: 'ana s', filter: STUDENT_FILTER_ALL }))).toEqual([
      '2',
    ]);
  });

  it('filtra por turma (o aluno em duas turmas aparece nas duas) e por sem turma', () => {
    expect(ids(filterStudents(students, { query: '', filter: 'a' }))).toEqual(['1', '2']);
    expect(ids(filterStudents(students, { query: '', filter: 'b' }))).toEqual(['2', '4']);
    expect(ids(filterStudents(students, { query: '', filter: STUDENT_FILTER_NONE }))).toEqual([
      '3',
    ]);
    expect(ids(filterStudents(students, { query: 'souza', filter: 'b' }))).toEqual(['2']);
  });

  it('ordem alfabética em português, com acento junto da letra', () => {
    expect(ids(sortByName(students))).toEqual(['4', '2', '3', '1']);
    expect(ids(students)).toEqual(['1', '2', '3', '4']);
  });
});

describe('aviso de arquivar', () => {
  it('singular e plural', () => {
    expect(formatStudentCount(1)).toBe('1 aluno');
    expect(formatStudentCount(12)).toBe('12 alunos');
    expect(archiveWarningMessage(1)).toBe(
      'Esta turma tem 1 aluno. Mova o aluno antes ou arquive mesmo assim?',
    );
    expect(archiveWarningMessage(12)).toBe(
      'Esta turma tem 12 alunos. Mova os alunos antes ou arquive mesmo assim?',
    );
  });
});

describe('studentErrorMessage', () => {
  it('sem internet', () => {
    expect(studentErrorMessage({ code: '' }, 0)).toBe(NETWORK_ERROR_MESSAGE);
  });

  it.each([
    ['guardian_phone_taken', 'Esse telefone já é de outro responsável'],
    ['already_enrolled', 'O aluno já está nessa turma.'],
    ['not_enrolled', 'O aluno já não está nessa turma.'],
    ['student_inactive', 'Este aluno está inativo.'],
    ['class_group_archived', 'Essa turma foi arquivada.'],
    ['enrollment_closed', 'Essa matrícula já foi encerrada.'],
    ['student_not_found', 'Não encontramos esse aluno.'],
  ])('hint %s', (hint, start) => {
    expect(studentErrorMessage({ code: 'P0001', hint }, 400)).toMatch(new RegExp(`^${start}`));
  });

  it.each([
    ['42501', 'Só o dono ou um administrador pode mudar os alunos.'],
    ['23514', 'Confira os dados do aluno e do responsável e tente de novo.'],
    ['23503', 'Essa turma não existe mais. Volte e escolha outra.'],
    ['XX000', UNKNOWN_ERROR_MESSAGE],
  ])('código %s', (code, message) => {
    expect(studentErrorMessage({ code }, 400)).toBe(message);
  });

  it('turma não encontrada ao arquivar', () => {
    expect(classGroupErrorMessage({ code: 'P0002', hint: 'class_group_not_found' }, 400)).toBe(
      'Não encontramos essa turma. Volte para a lista e tente de novo.',
    );
  });
});
