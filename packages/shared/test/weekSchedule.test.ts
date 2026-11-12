import { describe, expect, it } from 'vitest';
import {
  classGroupCountLabel,
  gapLabel,
  hourRange,
  layoutDay,
  timelineHeight,
  timelineOffset,
  timelineSegments,
  timeToMinutes,
  weekRangeLabel,
  weekSchedule,
} from '../src';

const ALL = [0, 1, 2, 3, 4, 5, 6];

function group(name: string, start: string, end: string, weekdays: number[] = ALL) {
  return { id: name, name, weekdays, start_time: `${start}:00`, end_time: `${end}:00` };
}

const names = (blocks: { group: { name: string }; lane: number; lanes: number }[]) =>
  blocks.map(({ group: g, lane, lanes }) => [g.name, lane, lanes]);

describe('timeToMinutes', () => {
  it('lê "HH:MM" e "HH:MM:SS"', () => {
    expect(timeToMinutes('18:30')).toBe(1110);
    expect(timeToMinutes('08:05:00')).toBe(485);
  });
});

describe('hourRange', () => {
  it('sem turma: null', () => {
    expect(hourRange([])).toBeNull();
  });

  it('horas exatas ficam como estão', () => {
    expect(hourRange([group('A', '08:00', '09:00')])).toEqual({ startHour: 8, endHour: 9 });
  });

  it('minutos quebrados: arredonda para fora', () => {
    expect(hourRange([group('A', '07:30', '09:00'), group('B', '18:00', '19:15')])).toEqual({
      startHour: 7,
      endHour: 20,
    });
  });

  it('fim às 23:30 vai até 24h', () => {
    expect(hourRange([group('A', '22:00', '23:30')])).toEqual({ startHour: 22, endHour: 24 });
  });
});

describe('layoutDay', () => {
  it('turma sozinha: uma faixa', () => {
    expect(names(layoutDay([group('A', '08:00', '09:00')]))).toEqual([['A', 0, 1]]);
  });

  it('mesmo horário: lado a lado, empate pelo nome', () => {
    expect(
      names(layoutDay([group('Sub-9 tarde', '18:00', '19:00'), group('Fut7', '18:00', '19:00')])),
    ).toEqual([
      ['Fut7', 0, 2],
      ['Sub-9 tarde', 1, 2],
    ]);
  });

  it('cadeia: a terceira volta para a primeira faixa e o grupo tem 2', () => {
    expect(
      names(
        layoutDay([
          group('C', '19:00', '20:00'),
          group('B', '18:30', '19:30'),
          group('A', '18:00', '19:00'),
        ]),
      ),
    ).toEqual([
      ['A', 0, 2],
      ['B', 1, 2],
      ['C', 0, 2],
    ]);
  });

  it('encostar não é sobrepor', () => {
    expect(
      names(layoutDay([group('B', '18:00', '19:00'), group('A', '17:00', '18:00')])),
    ).toEqual([
      ['A', 0, 1],
      ['B', 0, 1],
    ]);
  });

  it('grupos separados não dividem a largura', () => {
    expect(
      names(
        layoutDay([
          group('A', '08:00', '09:00'),
          group('B', '08:30', '09:30'),
          group('C', '17:00', '18:00'),
        ]),
      ),
    ).toEqual([
      ['A', 0, 2],
      ['B', 1, 2],
      ['C', 0, 1],
    ]);
  });

  it('mesmo início: a mais curta vem antes', () => {
    expect(
      names(layoutDay([group('A', '18:00', '20:00'), group('B', '18:00', '19:00')])),
    ).toEqual([
      ['B', 0, 2],
      ['A', 1, 2],
    ]);
  });
});

describe('weekSchedule', () => {
  const groups = [group('Seg e Qua', '08:00', '09:00', [1, 3]), group('Domingo', '09:00', '10:00', [0])];

  it('segunda a domingo, com as turmas de cada dia', () => {
    const week = weekSchedule(groups, '2026-11-12'); // quinta
    expect(week.map((day) => day.date)).toEqual([
      '2026-11-09',
      '2026-11-10',
      '2026-11-11',
      '2026-11-12',
      '2026-11-13',
      '2026-11-14',
      '2026-11-15',
    ]);
    expect(week.map((day) => day.weekday.short)).toEqual([
      'Seg',
      'Ter',
      'Qua',
      'Qui',
      'Sex',
      'Sáb',
      'Dom',
    ]);
    expect(week.map((day) => day.blocks.map((block) => block.group.name))).toEqual([
      ['Seg e Qua'],
      [],
      ['Seg e Qua'],
      [],
      [],
      [],
      ['Domingo'],
    ]);
    expect(week.filter((day) => day.isToday).map((day) => day.date)).toEqual(['2026-11-12']);
  });

  it('hoje no domingo: o domingo é o último da semana que começou na segunda anterior', () => {
    const week = weekSchedule(groups, '2026-11-15');
    expect(week[0]!.date).toBe('2026-11-09');
    expect(week[6]).toMatchObject({ date: '2026-11-15', isToday: true });
  });
});

describe('timelineSegments', () => {
  it('manhã e noite: as horas do meio viram uma faixa compacta', () => {
    const groups = [group('Manhã', '08:00', '10:00'), group('Noite', '17:00', '19:30')];
    const segments = timelineSegments(hourRange(groups)!, groups);
    expect(segments).toEqual([
      { kind: 'hours', fromHour: 8, toHour: 10 },
      { kind: 'gap', fromHour: 10, toHour: 17 },
      { kind: 'hours', fromHour: 17, toHour: 20 },
    ]);
    expect(gapLabel(segments[1]!)).toBe('Sem treinos das 10h às 17h');
  });

  it('sem buraco: um pedaço só', () => {
    const groups = [group('A', '17:00', '18:00'), group('B', '18:00', '19:30')];
    expect(timelineSegments(hourRange(groups)!, groups)).toEqual([
      { kind: 'hours', fromHour: 17, toHour: 20 },
    ]);
  });

  it('buraco de exatamente 2h vira faixa', () => {
    const groups = [group('A', '08:00', '09:00'), group('B', '11:00', '12:00')];
    expect(timelineSegments(hourRange(groups)!, groups)).toEqual([
      { kind: 'hours', fromHour: 8, toHour: 9 },
      { kind: 'gap', fromHour: 9, toHour: 11 },
      { kind: 'hours', fromHour: 11, toHour: 12 },
    ]);
  });

  it('buraco de 1h continua com a altura normal', () => {
    const groups = [group('A', '08:00', '09:00'), group('B', '10:00', '11:00')];
    expect(timelineSegments(hourRange(groups)!, groups)).toEqual([
      { kind: 'hours', fromHour: 8, toHour: 11 },
    ]);
  });

  it('meia hora dentro de uma hora conta a hora como ocupada', () => {
    const groups = [group('A', '08:00', '09:30'), group('B', '11:30', '12:00')];
    // 9h–10h ocupada por 9:00–9:30; 10h–11h livre (1h) e 11h ocupada: nada de faixa.
    expect(timelineSegments(hourRange(groups)!, groups)).toEqual([
      { kind: 'hours', fromHour: 8, toHour: 12 },
    ]);
  });
});

describe('timelineOffset e timelineHeight', () => {
  const segments = [
    { kind: 'hours' as const, fromHour: 8, toHour: 10 },
    { kind: 'gap' as const, fromHour: 10, toHour: 17 },
    { kind: 'hours' as const, fromHour: 17, toHour: 20 },
  ];
  const HOUR = 48;
  const GAP = 32;

  it('altura: horas normais mais a faixa compacta', () => {
    expect(timelineHeight(segments, HOUR, GAP)).toBe(5 * HOUR + GAP);
  });

  it('dentro das horas normais', () => {
    expect(timelineOffset(segments, '08:00:00', HOUR, GAP)).toBe(0);
    expect(timelineOffset(segments, '09:15', HOUR, GAP)).toBe(60);
    expect(timelineOffset(segments, '18:30', HOUR, GAP)).toBe(2 * HOUR + GAP + 1.5 * HOUR);
  });

  it('nas bordas da faixa compacta', () => {
    expect(timelineOffset(segments, '10:00', HOUR, GAP)).toBe(2 * HOUR);
    expect(timelineOffset(segments, '17:00', HOUR, GAP)).toBe(2 * HOUR + GAP);
  });

  it('no meio da faixa compacta e fora da faixa: null', () => {
    expect(timelineOffset(segments, '12:00', HOUR, GAP)).toBeNull();
    expect(timelineOffset(segments, '07:59', HOUR, GAP)).toBeNull();
    expect(timelineOffset(segments, '20:01', HOUR, GAP)).toBeNull();
  });

  it('o fim da grade ainda é dentro', () => {
    expect(timelineOffset(segments, '20:00', HOUR, GAP)).toBe(timelineHeight(segments, HOUR, GAP));
  });
});

describe('weekRangeLabel e classGroupCountLabel', () => {
  it('semana dentro do mês', () => {
    expect(weekRangeLabel('2026-11-12')).toBe('9 a 15 de novembro');
  });

  it('semana que vira o mês e o ano', () => {
    expect(weekRangeLabel('2026-12-02')).toBe('30 de novembro a 6 de dezembro');
    expect(weekRangeLabel('2026-12-31')).toBe('28 de dezembro de 2026 a 3 de janeiro');
  });

  it('turma no singular e no plural', () => {
    expect(classGroupCountLabel(1)).toBe('1 turma');
    expect(classGroupCountLabel(3)).toBe('3 turmas');
  });
});
