import { describe, expect, it } from 'vitest';
import {
  addMinutes,
  classGroupErrorMessage,
  classGroupSchema,
  completeTime,
  fieldErrors,
  formatHour,
  formatSchedule,
  formatTimeInput,
  NETWORK_ERROR_MESSAGE,
  nextEndTime,
  parseTime,
  sortClassGroups,
  toTimeInput,
  UNKNOWN_ERROR_MESSAGE,
  weekdayDisplayIndex,
  WEEKDAYS,
  type ClassGroupInput,
} from '../src';

describe('WEEKDAYS', () => {
  it('na tela começa na segunda e termina no domingo', () => {
    expect(WEEKDAYS.map((day) => day.short)).toEqual([
      'Seg',
      'Ter',
      'Qua',
      'Qui',
      'Sex',
      'Sáb',
      'Dom',
    ]);
    expect(WEEKDAYS[0]).toEqual({ value: 1, short: 'Seg', long: 'segunda-feira' });
    expect(WEEKDAYS[6]).toEqual({ value: 0, short: 'Dom', long: 'domingo' });
  });

  it('usa o valor do banco (0 = domingo) e cada valor de 0 a 6 aparece uma vez', () => {
    const byValue = Object.fromEntries(WEEKDAYS.map((day) => [day.value, day.long]));
    expect(byValue).toEqual({
      0: 'domingo',
      1: 'segunda-feira',
      2: 'terça-feira',
      3: 'quarta-feira',
      4: 'quinta-feira',
      5: 'sexta-feira',
      6: 'sábado',
    });
  });

  it('weekdayDisplayIndex leva o valor do banco à posição na tela', () => {
    expect([0, 1, 2, 3, 4, 5, 6].map(weekdayDisplayIndex)).toEqual([6, 0, 1, 2, 3, 4, 5]);
    WEEKDAYS.forEach((day, index) => expect(weekdayDisplayIndex(day.value)).toBe(index));
  });
});

describe('formatTimeInput', () => {
  it.each([
    ['', ''],
    ['1', '1'],
    ['18', '18'],
    ['183', '18:3'],
    ['1830', '18:30'],
    ['18300', '18:30'],
    ['18:30', '18:30'],
    ['8', '8'],
    ['83', '8:3'],
    ['830', '8:30'],
    ['18:', '18'],
    ['ab', ''],
  ])('%s → %s', (input, expected) => {
    expect(formatTimeInput(input)).toBe(expected);
  });
});

describe('completeTime', () => {
  it.each([
    ['18:30', '18:30'],
    ['8:30', '08:30'],
    ['', null],
    ['18', null],
    ['18:3', null],
    ['25:00', null],
  ])('%s → %s', (input, expected) => {
    expect(completeTime(input)).toBe(expected);
  });
});

describe('addMinutes', () => {
  it.each([
    ['18:00', 60, '19:00'],
    ['18:45', 30, '19:15'],
    ['23:00', 59, '23:59'],
    ['23:00', 60, null],
  ])('%s + %i → %s', (time, minutes, expected) => {
    expect(addMinutes(time, minutes)).toBe(expected);
  });
});

describe('nextEndTime', () => {
  it('fim vazio: início + 1 hora', () => {
    expect(nextEndTime('', '18:00', '')).toBe('19:00');
    expect(nextEndTime('17:00', '8:15', '')).toBe('09:15');
  });

  it('fim preenchido: mantém a duração (18:00–19:30, início 18:15 → 19:45)', () => {
    expect(nextEndTime('18:00', '18:15', '19:30')).toBe('19:45');
    expect(nextEndTime('18:10', '17:00', '19:10')).toBe('18:00');
  });

  it('início ainda sendo digitado ("18", "18:3"): o fim não muda', () => {
    expect(nextEndTime('18:00', '18', '19:30')).toBe('19:30');
    expect(nextEndTime('18:00', '18:3', '')).toBe('');
  });

  it('passaria de 23:59, fim antes do início ou sem início anterior: o fim fica como está', () => {
    expect(nextEndTime('18:00', '23:00', '19:30')).toBe('19:30');
    expect(nextEndTime('', '23:00', '')).toBe('');
    expect(nextEndTime('19:00', '18:00', '18:00')).toBe('18:00');
    expect(nextEndTime('', '18:00', '19:30')).toBe('19:30');
  });
});

describe('parseTime e toTimeInput', () => {
  it.each([
    ['18:00', '18:00'],
    ['18', '18:00'],
    ['8:30', '08:30'],
    ['1830', '18:30'],
    ['00:00', '00:00'],
    ['23:59', '23:59'],
  ])('%s → %s', (input, expected) => {
    expect(parseTime(input)).toBe(expected);
  });

  it.each(['', '24:00', '18:60', '18:3', 'abc', '123:00'])('recusa %s', (input) => {
    expect(parseTime(input)).toBeNull();
  });

  it('toTimeInput tira os segundos que o Postgres devolve', () => {
    expect(toTimeInput('18:30:00')).toBe('18:30');
  });
});

const valid: ClassGroupInput = {
  name: ' Sub-9 ',
  weekdays: [3, 1],
  startTime: '18:00',
  endTime: '19:00',
  category: '',
  capacity: '',
};

describe('classGroupSchema', () => {
  it('só nome, dias e horário bastam; opcionais vazios viram null; dias ordenados', () => {
    expect(classGroupSchema.parse(valid)).toEqual({
      name: 'Sub-9',
      weekdays: [1, 3],
      startTime: '18:00',
      endTime: '19:00',
      category: null,
      capacity: null,
    });
  });

  it('aceita domingo, categoria e limite', () => {
    expect(
      classGroupSchema.parse({ ...valid, weekdays: [0, 6], category: ' Sub-11 ', capacity: '20' }),
    ).toMatchObject({ weekdays: [0, 6], category: 'Sub-11', capacity: 20 });
  });

  it('tira dias repetidos', () => {
    expect(classGroupSchema.parse({ ...valid, weekdays: [1, 1, 5] }).weekdays).toEqual([1, 5]);
  });

  function errorsOf(input: ClassGroupInput) {
    const result = classGroupSchema.safeParse(input);
    expect(result.success).toBe(false);
    return result.success ? {} : fieldErrors<keyof ClassGroupInput>(result.error);
  }

  it.each<[string, Partial<ClassGroupInput>, keyof ClassGroupInput, string]>([
    ['nome vazio', { name: '  ' }, 'name', 'Digite o nome da turma.'],
    ['nome longo', { name: 'a'.repeat(81) }, 'name', 'O nome pode ter até 80 letras.'],
    ['nenhum dia', { weekdays: [] }, 'weekdays', 'Escolha pelo menos um dia de treino.'],
    ['início vazio', { startTime: '' }, 'startTime', 'Digite a hora em que o treino começa.'],
    ['fim vazio', { endTime: '' }, 'endTime', 'Digite a hora em que o treino termina.'],
    [
      'hora inválida',
      { startTime: '25:00' },
      'startTime',
      'Digite a hora com 4 números, ex.: 18:00.',
    ],
    [
      'fim igual ao início',
      { endTime: '18:00' },
      'endTime',
      'O fim precisa ser depois do início, ex.: 18:00 às 19:00.',
    ],
    [
      'fim antes do início',
      { startTime: '19:00', endTime: '18:30' },
      'endTime',
      'O fim precisa ser depois do início, ex.: 18:00 às 19:00.',
    ],
    [
      'limite zero',
      { capacity: '0' },
      'capacity',
      'Digite só números de 1 a 999, ou deixe em branco.',
    ],
    [
      'limite com letra',
      { capacity: '2a' },
      'capacity',
      'Digite só números de 1 a 999, ou deixe em branco.',
    ],
    [
      'limite grande',
      { capacity: '1000' },
      'capacity',
      'Digite só números de 1 a 999, ou deixe em branco.',
    ],
  ])('%s', (_label, change, field, message) => {
    expect(errorsOf({ ...valid, ...change })[field]).toBe(message);
  });
});

describe('formatHour e formatSchedule', () => {
  it.each([
    ['18:00', '18h'],
    ['08:00:00', '8h'],
    ['19:30:00', '19h30'],
  ])('%s → %s', (input, expected) => {
    expect(formatHour(input)).toBe(expected);
  });

  it('dias na ordem da tela, não na do banco', () => {
    expect(formatSchedule([0, 1], '09:00:00', '10:00:00')).toBe('Seg e Dom, 9h às 10h');
    expect(formatSchedule([5, 1, 3], '18:00', '19:30')).toBe('Seg, Qua e Sex, 18h às 19h30');
    expect(formatSchedule([6], '09:00', '10:30')).toBe('Sáb, 9h às 10h30');
  });
});

describe('sortClassGroups', () => {
  const group = (name: string, weekdays: number[], start_time: string) => ({
    name,
    weekdays,
    start_time,
  });

  it('pelo primeiro dia (segunda → domingo), depois pelo horário de início', () => {
    const sorted = sortClassGroups([
      group('Dom 09h', [0], '09:00:00'),
      group('Ter 08h', [2, 4], '08:00:00'),
      group('Seg 19h', [1], '19:00:00'),
      group('Seg 18h', [5, 1], '18:00:00'),
    ]);
    expect(sorted.map((g) => g.name)).toEqual(['Seg 18h', 'Seg 19h', 'Ter 08h', 'Dom 09h']);
  });

  it('domingo junto com outro dia conta pelo outro dia', () => {
    const sorted = sortClassGroups([
      group('Sáb', [6], '08:00:00'),
      group('Dom e Qua', [0, 3], '08:00:00'),
    ]);
    expect(sorted.map((g) => g.name)).toEqual(['Dom e Qua', 'Sáb']);
  });

  it('empate no dia e no horário: pelo nome; não muda a lista original', () => {
    const list = [group('Sub-11', [1], '18:00:00'), group('Sub-9', [1], '18:00:00')];
    expect(sortClassGroups(list).map((g) => g.name)).toEqual(['Sub-11', 'Sub-9']);
    const reversed = [list[1]!, list[0]!];
    expect(sortClassGroups(reversed).map((g) => g.name)).toEqual(['Sub-11', 'Sub-9']);
    expect(reversed.map((g) => g.name)).toEqual(['Sub-9', 'Sub-11']);
  });
});

describe('classGroupErrorMessage', () => {
  it('sem rede, sem permissão, regra do banco e o resto', () => {
    expect(classGroupErrorMessage({ code: '' }, 0)).toBe(NETWORK_ERROR_MESSAGE);
    expect(classGroupErrorMessage({ code: '42501' }, 403)).toBe(
      'Só o dono ou um administrador pode mudar as turmas.',
    );
    expect(classGroupErrorMessage({ code: '23514' }, 400)).toBe(
      'Confira os dias e o horário (o fim depois do início) e tente de novo.',
    );
    expect(classGroupErrorMessage({ code: 'XX000' }, 500)).toBe(UNKNOWN_ERROR_MESSAGE);
  });
});
