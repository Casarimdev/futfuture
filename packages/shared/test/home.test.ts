import { describe, expect, it } from 'vitest';
import {
  formatClock,
  homeSubtitle,
  isNewThisMonth,
  latestPastDueDate,
  monthName,
  overdueMessage,
  schoolTime,
  todaySessions,
  topStreaks,
  weekPresence,
  weekStart,
  type AttendanceEntry,
  type AttendanceStatus,
  type SessionScore,
} from '../src';

const SP = 'America/Sao_Paulo';
const MANAUS = 'America/Manaus';

function score(
  classGroupId: string,
  date: string,
  present: number,
  total: number,
  cancelled = false,
): SessionScore {
  return { classGroupId, date, present, total, cancelled };
}

describe('weekStart e weekPresence', () => {
  it('a semana vai de segunda a domingo, inclusive nas bordas', () => {
    // 2026-11-09 é segunda; 2026-11-15, domingo.
    expect(weekStart('2026-11-09')).toBe('2026-11-09');
    expect(weekStart('2026-11-11')).toBe('2026-11-09');
    expect(weekStart('2026-11-15')).toBe('2026-11-09');
    expect(weekStart('2026-11-16')).toBe('2026-11-16');
  });

  it('soma por dia as chamadas feitas; cancelado e de fora da semana não entram', () => {
    const week = weekPresence(
      [
        score('a', '2026-11-09', 9, 10),
        score('b', '2026-11-09', 5, 6),
        score('a', '2026-11-11', 8, 10),
        score('c', '2026-11-11', 0, 0, true),
        score('a', '2026-11-08', 1, 10), // domingo da semana anterior
        score('a', '2026-11-16', 1, 10), // segunda da próxima
      ],
      '2026-11-11',
    );
    expect(week.days.map((day) => day.label)).toEqual([
      'Seg',
      'Ter',
      'Qua',
      'Qui',
      'Sex',
      'Sáb',
      'Dom',
    ]);
    expect(week.days[0]).toMatchObject({ date: '2026-11-09', present: 14, total: 16 });
    expect(week.days[2]).toMatchObject({ date: '2026-11-11', present: 8, total: 10 });
    expect(week.days[6]).toMatchObject({ date: '2026-11-15', present: 0, total: 0 });
    // 22 de 26 = 84,6%.
    expect(week.percent).toBe(85);
  });

  it('sem chamada na semana, sem porcentagem', () => {
    expect(weekPresence([], '2026-11-11').percent).toBeNull();
  });
});

describe('todaySessions e homeSubtitle', () => {
  const groups = [
    {
      id: 'noite',
      name: 'Sub-13 noite',
      weekdays: [3],
      start_time: '18:30:00',
      end_time: '19:30:00',
    },
    {
      id: 'manha',
      name: 'Sub-9 manhã',
      weekdays: [3, 5],
      start_time: '08:00:00',
      end_time: '09:00:00',
    },
    {
      id: 'tarde',
      name: 'Futsal Sub-11',
      weekdays: [3],
      start_time: '17:00:00',
      end_time: '18:00:00',
    },
    { id: 'seg', name: 'Sub-7', weekdays: [1], start_time: '08:00:00', end_time: '09:00:00' },
  ];
  const wednesday = '2026-11-11';

  it('só as turmas com treino hoje, em ordem de horário, com o andamento', () => {
    const list = todaySessions(groups, [score('manha', wednesday, 12, 16)], wednesday, '08:30:00');
    expect(list.map((item) => item.group.id)).toEqual(['manha', 'tarde', 'noite']);
    expect(list[0]).toMatchObject({ timing: 'now', present: 12, total: 16 });
    expect(list[1]).toMatchObject({ timing: 'later', total: 0 });
  });

  it('o horário de fim já é "past"; o de início já é "now"', () => {
    expect(todaySessions(groups, [], wednesday, '09:00:00')[0]!.timing).toBe('past');
    expect(todaySessions(groups, [], wednesday, '08:00:00')[0]!.timing).toBe('now');
  });

  it('subtítulo: nenhum, um, vários com um acontecendo e todos feitos', () => {
    expect(homeSubtitle(todaySessions(groups, [], '2026-11-12', '10:00:00'))).toBe(
      'Nenhum treino hoje.',
    );
    expect(homeSubtitle(todaySessions(groups, [], '2026-11-13', '07:00:00'))).toBe(
      '1 treino hoje.',
    );
    expect(homeSubtitle(todaySessions(groups, [], wednesday, '08:10:00'))).toBe(
      '3 treinos hoje. O treino do Sub-9 manhã já começou.',
    );
    const done = [
      score('manha', wednesday, 10, 12),
      score('tarde', wednesday, 8, 9),
      score('noite', wednesday, 0, 0, true),
    ];
    expect(homeSubtitle(todaySessions(groups, done, wednesday, '20:00:00'))).toBe(
      '2 treinos hoje. Todas as chamadas feitas.',
    );
  });
});

describe('hora e mês no fuso da escola', () => {
  it('schoolTime usa o fuso da escola, não o do aparelho', () => {
    const at = new Date('2026-11-11T11:15:00Z');
    expect(schoolTime(SP, at)).toBe('08:15:00');
    expect(schoolTime(MANAUS, at)).toBe('07:15:00');
  });

  it('formatClock', () => {
    expect(formatClock('08:00:00')).toBe('8:00');
    expect(formatClock('18:30:00')).toBe('18:30');
  });

  it('isNewThisMonth: virada do mês à meia-noite no fuso da escola', () => {
    // 31/10 às 23h30 em São Paulo = 01/11 02h30 UTC: ainda é outubro para a escola.
    expect(isNewThisMonth('2026-11-01T02:30:00Z', SP, '2026-11-05')).toBe(false);
    expect(isNewThisMonth('2026-11-01T03:30:00Z', SP, '2026-11-05')).toBe(true);
    // Em Manaus (UTC-4), 03h30 UTC ainda é 31/10.
    expect(isNewThisMonth('2026-11-01T03:30:00Z', MANAUS, '2026-11-05')).toBe(false);
  });
});

describe('topStreaks', () => {
  const day = (n: number) => `2026-10-${String(n).padStart(2, '0')}`;
  function history(statuses: AttendanceStatus[]): AttendanceEntry[] {
    return statuses.map((status, index) => ({
      date: day(index + 1),
      classGroupId: 'g',
      startTime: '08:00:00',
      status,
    }));
  }

  it('maiores sequências atuais primeiro, empate em ordem alfabética, sem zeros', () => {
    const result = topStreaks([
      { id: '1', name: 'Davi Rocha', history: history(['present', 'present']) },
      { id: '2', name: 'Arthur Lima', history: history(['present', 'present', 'present']) },
      { id: '3', name: 'Bruno Alves', history: history(['present', 'present']) },
      { id: '4', name: 'Caio Zero', history: history(['present', 'absent']) },
      { id: '5', name: 'Ana Justificada', history: history(['present', 'excused']) },
    ]);
    expect(result).toEqual([
      { id: '2', name: 'Arthur Lima', current: 3 },
      { id: '3', name: 'Bruno Alves', current: 2 },
      { id: '1', name: 'Davi Rocha', current: 2 },
    ]);
  });
});

describe('cobrança', () => {
  it('latestPastDueDate: o vencimento mais recente que já passou', () => {
    expect(latestPastDueDate('2026-11-15', 10)).toBe('2026-11-10');
    expect(latestPastDueDate('2026-11-11', 10)).toBe('2026-11-10');
    expect(latestPastDueDate('2026-11-10', 10)).toBe('2026-10-10');
    expect(latestPastDueDate('2026-11-09', 10)).toBe('2026-10-10');
    expect(latestPastDueDate('2026-01-05', 10)).toBe('2025-12-10');
  });

  it('monthName', () => {
    expect(monthName('2026-10-10')).toBe('outubro');
    expect(monthName('2026-03-01')).toBe('março');
  });

  it('mensagem aprovada, com primeiro nome, mês do vencimento e valor', () => {
    expect(
      overdueMessage({
        guardianName: 'Carla Souza Lima',
        schoolName: ' Escolinha Bola de Ouro ',
        studentName: 'Pedro Henrique Lima',
        dueDate: '2026-10-10',
        amountCents: 15000,
      }),
    ).toBe(
      'Oi, Carla! Aqui é da Escolinha Bola de Ouro. A mensalidade de outubro de Pedro venceu ' +
        'no dia 10, no valor de R$ 150,00. Se já pagou, pode desconsiderar. Qualquer dúvida, é só falar.',
    );
  });
});
