import { afterEach, describe, expect, it } from 'vitest';
import {
  addDays,
  formatHomeDate,
  attendanceErrorMessage,
  attendanceRefusalMessage,
  countPresent,
  enqueueAttendance,
  formatDayMonth,
  formatSessionDate,
  formatSessionDateLong,
  initials,
  isCalendarDate,
  isRuleRefusal,
  noStudentsOnDayMessage,
  NETWORK_ERROR_MESSAGE,
  schoolToday,
  sessionDayKind,
  sortByStartTime,
  toggleAttendance,
  trainingDays,
  UNKNOWN_ERROR_MESSAGE,
  weekdayOf,
  type QueuedAttendance,
} from '../src';

const SAO_PAULO = 'America/Sao_Paulo';
const originalTz = process.env.TZ;

afterEach(() => {
  process.env.TZ = originalTz;
});

describe('schoolToday', () => {
  it('usa o fuso da escola, não o do aparelho', () => {
    // 02:30 UTC do dia 5 = 23:30 do dia 4 em São Paulo (UTC-3).
    const now = new Date('2026-11-05T02:30:00Z');
    for (const deviceTz of ['Asia/Tokyo', 'UTC', SAO_PAULO, 'America/Manaus']) {
      process.env.TZ = deviceTz;
      expect(schoolToday(SAO_PAULO, now), deviceTz).toBe('2026-11-04');
    }
    // Para comparar: o relógio de um aparelho em Tóquio já está no dia 5.
    process.env.TZ = 'Asia/Tokyo';
    expect(now.getDate()).toBe(5);
  });

  it('vira o dia à meia-noite de São Paulo', () => {
    expect(schoolToday(SAO_PAULO, new Date('2026-11-05T02:59:59Z'))).toBe('2026-11-04');
    expect(schoolToday(SAO_PAULO, new Date('2026-11-05T03:00:00Z'))).toBe('2026-11-05');
  });

  it('respeita outro fuso de escola', () => {
    const now = new Date('2026-11-05T03:30:00Z');
    expect(schoolToday(SAO_PAULO, now)).toBe('2026-11-05');
    expect(schoolToday('America/Manaus', now)).toBe('2026-11-04');
  });
});

describe('datas de calendário', () => {
  it('soma dias atravessando mês e ano', () => {
    expect(addDays('2026-11-04', -7)).toBe('2026-10-28');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29');
  });

  it('dia da semana igual ao do banco (0 = domingo)', () => {
    expect(weekdayOf('2026-11-01')).toBe(0);
    expect(weekdayOf('2026-11-04')).toBe(3);
    expect(weekdayOf('2026-11-07')).toBe(6);
  });

  it('reconhece só datas de verdade', () => {
    expect(isCalendarDate('2026-11-04')).toBe(true);
    expect(isCalendarDate('2026-02-30')).toBe(false);
    expect(isCalendarDate('04/11/2026')).toBe(false);
    expect(isCalendarDate('2026-11-4')).toBe(false);
  });

  it('formata curto e por extenso', () => {
    expect(formatSessionDate('2026-11-03')).toBe('Ter, 3 nov');
    expect(formatSessionDate('2027-03-01')).toBe('Seg, 1 mar');
    expect(formatSessionDateLong('2026-11-03')).toBe('terça-feira, 3 de novembro');
  });
});

describe('chamada sem ninguém matriculado no dia', () => {
  it('diz desde quando os alunos atuais estão na turma', () => {
    expect(noStudentsOnDayMessage('2026-10-30', '2026-11-04')).toBe(
      'Ninguém estava matriculado nesta turma em 30 de outubro. ' +
        'Os alunos atuais entraram a partir de 4 de novembro.',
    );
  });

  it('põe o ano quando a matrícula é de outro ano', () => {
    expect(formatDayMonth('2027-01-02', '2026-12-30')).toBe('2 de janeiro de 2027');
    expect(noStudentsOnDayMessage('2026-12-30', '2027-01-02')).toBe(
      'Ninguém estava matriculado nesta turma em 30 de dezembro. ' +
        'Os alunos atuais entraram a partir de 2 de janeiro de 2027.',
    );
  });

  it('turma sem aluno nenhum mantém a frase de sempre', () => {
    expect(noStudentsOnDayMessage('2026-10-30', null)).toBe('Nenhum aluno nesta turma neste dia.');
  });
});

describe('trainingDays', () => {
  it('só os dias da turma: de hoje a 7 dias atrás e os próximos 30', () => {
    // Hoje quarta, 4 nov. Turma de terça e quinta.
    const { past, upcoming } = trainingDays([2, 4], '2026-11-04');
    expect(past).toEqual(['2026-11-03', '2026-10-29']);
    expect(upcoming[0]).toBe('2026-11-05');
    expect(upcoming.at(-1)).toBe('2026-12-03');
    expect(upcoming).toHaveLength(9);
    expect(upcoming.every((date) => [2, 4].includes(weekdayOf(date)))).toBe(true);
  });

  it('inclui hoje e o dia de 7 dias atrás quando são de treino', () => {
    const { past } = trainingDays([3], '2026-11-04');
    expect(past).toEqual(['2026-11-04', '2026-10-28']);
  });

  it('o que dá para fazer em cada dia', () => {
    const today = '2026-11-04';
    expect(sessionDayKind(today, today)).toBe('attendance');
    expect(sessionDayKind('2026-10-28', today)).toBe('attendance');
    expect(sessionDayKind('2026-10-27', today)).toBe('closed');
    expect(sessionDayKind('2026-11-05', today)).toBe('future');
    expect(sessionDayKind('2026-12-04', today)).toBe('future');
    expect(sessionDayKind('2026-12-05', today)).toBe('closed');
  });

  it('treinos de hoje pelo horário e depois pelo nome', () => {
    const sorted = sortByStartTime([
      { name: 'Sub-13', start_time: '18:30:00' },
      { name: 'sub-11', start_time: '08:00:00' },
      { name: 'Ádulto', start_time: '18:30:00' },
      { name: 'Sub-9', start_time: '08:00:00' },
    ]);
    expect(sorted.map((group) => group.name)).toEqual(['sub-11', 'Sub-9', 'Ádulto', 'Sub-13']);
  });
});

describe('marcação', () => {
  it('um toque alterna presente e faltou; da justificada volta para presente', () => {
    expect(toggleAttendance('present')).toBe('absent');
    expect(toggleAttendance('absent')).toBe('present');
    expect(toggleAttendance('excused')).toBe('present');
  });

  it('placar conta só presentes', () => {
    expect(countPresent(['present', 'absent', 'excused', 'present'])).toBe(2);
    expect(countPresent([])).toBe(0);
  });

  it('iniciais do primeiro e do último nome', () => {
    expect(initials('Arthur Lima')).toBe('AL');
    expect(initials('  ana luísa de souza ')).toBe('AS');
    expect(initials('Enzo')).toBe('E');
    expect(initials('Ísis Ávila')).toBe('ÍÁ');
  });
});

describe('fila', () => {
  const item = (id: string, classGroupId: string, date: string): QueuedAttendance => ({
    id,
    classGroupId,
    date,
    entries: [{ studentId: 'aluno-1', status: 'present' }],
  });

  it('põe no fim e troca a pendente da mesma turma e dia', () => {
    let queue = enqueueAttendance([], item('1', 'turma-a', '2026-11-03'));
    queue = enqueueAttendance(queue, item('2', 'turma-b', '2026-11-03'));
    queue = enqueueAttendance(queue, item('3', 'turma-a', '2026-11-04'));
    queue = enqueueAttendance(queue, item('4', 'turma-a', '2026-11-03'));
    expect(queue.map((queued) => queued.id)).toEqual(['2', '3', '4']);
  });
});

describe('erros', () => {
  it('traduz pelo hint e nunca mostra a mensagem do banco', () => {
    // Como o cliente devolve: com message e details, que nunca podem aparecer.
    const cancelled = { code: 'P0001', hint: 'session_cancelled', message: 'Ana Lima (detalhe)' };
    expect(attendanceErrorMessage(cancelled, 400)).toBe(
      'Esse treino foi cancelado. Para fazer a chamada, descancele o treino.',
    );
    expect(attendanceErrorMessage({ code: '', hint: '' }, 0)).toBe(NETWORK_ERROR_MESSAGE);
    const unknown = { code: 'XX000', message: 'detalhe', details: '+5512999990000' };
    expect(attendanceErrorMessage(unknown, 500)).toBe(UNKNOWN_ERROR_MESSAGE);
  });

  it('só recusa de regra do banco tira a chamada da fila', () => {
    // Regra: sai da fila.
    expect(isRuleRefusal({ code: 'P0001', hint: 'session_cancelled' }, 400)).toBe(true);
    expect(isRuleRefusal({ code: 'P0001', hint: 'session_too_old' }, 400)).toBe(true);
    expect(isRuleRefusal({ code: 'P0002', hint: 'class_group_not_found' }, 404)).toBe(true);
    expect(isRuleRefusal({ code: '22023', hint: 'attendance_invalid' }, 400)).toBe(true);
    expect(isRuleRefusal({ code: '42501' }, 403)).toBe(true);
    // Tenta de novo: rede, servidor, tempo esgotado, sessão expirada, erro sem hint conhecido.
    expect(isRuleRefusal({ code: '' }, 0)).toBe(false);
    expect(isRuleRefusal({ code: '', hint: 'session_cancelled' }, 503)).toBe(false);
    expect(isRuleRefusal({ code: '57014' }, 500)).toBe(false);
    expect(isRuleRefusal({ code: 'PGRST303' }, 401)).toBe(false);
    expect(isRuleRefusal({ code: '42501' }, 401)).toBe(false);
    expect(isRuleRefusal({ code: '' }, 408)).toBe(false);
    expect(isRuleRefusal({ code: 'P0001', hint: 'outra_coisa' }, 400)).toBe(false);
  });

  it('aviso de recusa diz turma, dia, nomes e o motivo', () => {
    expect(
      attendanceRefusalMessage({
        classGroupName: 'Sub-9 manhã',
        date: '2026-11-03',
        students: [
          { name: 'Ana Lima', code: 'student_not_enrolled' },
          { name: 'Bia Souza', code: 'student_not_enrolled' },
        ],
      }),
    ).toBe(
      'Na chamada de Sub-9 manhã de Ter, 3 nov: a presença de Ana Lima e Bia Souza não foi ' +
        'salva. Motivo: o aluno não estava na turma nesse dia.',
    );
    expect(
      attendanceRefusalMessage({
        classGroupName: 'Sub-9 manhã',
        date: '2026-11-03',
        code: 'session_cancelled',
        students: [],
      }),
    ).toBe(
      'A chamada de Sub-9 manhã de Ter, 3 nov não foi enviada. Esse treino foi cancelado. ' +
        'Para fazer a chamada, descancele o treino.',
    );
  });
});

describe('formatHomeDate', () => {
  it('dia da semana sem "-feira", como no desenho do início', () => {
    expect(formatHomeDate('2026-11-03')).toBe('terça, 3 de novembro');
    expect(formatHomeDate('2026-11-07')).toBe('sábado, 7 de novembro');
    expect(formatHomeDate('2026-11-08')).toBe('domingo, 8 de novembro');
  });
});
