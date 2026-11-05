import { describe, expect, it } from 'vitest';
import {
  addDays,
  attendanceStreak,
  firstName,
  missedLabel,
  missingMessage,
  missingStudents,
  streakLabel,
  trailingAbsences,
  whatsAppLink,
  type AttendanceEntry,
  type AttendanceStatus,
  type MissingCandidate,
} from '../src';

const MORNING = { id: 'aaaaaaaa-0000-0000-0000-000000000001', start: '08:00:00' };
const EVENING = { id: 'aaaaaaaa-0000-0000-0000-000000000002', start: '18:00:00' };

function entry(
  date: string,
  status: AttendanceStatus,
  group: { id: string; start: string } = MORNING,
): AttendanceEntry {
  return { date, classGroupId: group.id, startTime: group.start, status };
}

/** Presenças em dias seguidos a partir de 2026-11-02, uma letra por treino: P, A (faltou), E. */
function days(pattern: string, group = MORNING): AttendanceEntry[] {
  const statuses: Record<string, AttendanceStatus> = { P: 'present', A: 'absent', E: 'excused' };
  return [...pattern].map((letter, index) =>
    entry(addDays('2026-11-02', index), statuses[letter]!, group),
  );
}

describe('attendanceStreak', () => {
  it('sem chamadas: zero e zero', () => {
    expect(attendanceStreak([])).toEqual({ current: 0, best: 0 });
  });

  it('presença soma e falta comum zera; a maior fica guardada', () => {
    expect(attendanceStreak(days('PPPAPP'))).toEqual({ current: 2, best: 3 });
    expect(attendanceStreak(days('PPA'))).toEqual({ current: 0, best: 2 });
  });

  it('falta justificada não quebra nem soma', () => {
    expect(attendanceStreak(days('PPEPP'))).toEqual({ current: 4, best: 4 });
    expect(attendanceStreak(days('EEE'))).toEqual({ current: 0, best: 0 });
  });

  it('treino sem chamada não existe no histórico e não quebra a sequência', () => {
    // Quarta sem chamada salva: só segunda, terça e quinta têm registro.
    const entries = [
      entry('2026-11-02', 'present'),
      entry('2026-11-03', 'present'),
      entry('2026-11-05', 'present'),
    ];
    expect(attendanceStreak(entries)).toEqual({ current: 3, best: 3 });
  });

  it('aluno novo no meio do mês começa do zero na primeira chamada', () => {
    // Os treinos de antes da matrícula não têm registro dele.
    expect(attendanceStreak([entry('2026-11-16', 'present')])).toEqual({ current: 1, best: 1 });
  });

  it('aluno em duas turmas: soma as duas, pelo dia e pelo horário', () => {
    const entries = [
      entry('2026-11-03', 'present', EVENING),
      entry('2026-11-03', 'absent', MORNING),
      entry('2026-11-02', 'present', MORNING),
      entry('2026-11-04', 'present', MORNING),
      entry('2026-11-04', 'present', EVENING),
    ];
    // Ordem: 02 manhã P, 03 manhã A, 03 noite P, 04 manhã P, 04 noite P.
    expect(attendanceStreak(entries)).toEqual({ current: 3, best: 3 });
  });

  it('troca de turma continua a sequência', () => {
    const entries = [...days('PPP'), entry('2026-11-05', 'present', EVENING)];
    expect(attendanceStreak(entries)).toEqual({ current: 4, best: 4 });
  });

  it('não confia na ordem recebida', () => {
    expect(attendanceStreak(days('PPAPP').reverse())).toEqual({ current: 2, best: 2 });
  });

  it('before: o número de antes da chamada aberta, também num dia passado', () => {
    const entries = days('PPPA');
    const today = { date: '2026-11-05', startTime: MORNING.start, classGroupId: MORNING.id };
    expect(attendanceStreak(entries, { before: today })).toEqual({ current: 3, best: 3 });
    const tuesday = { date: '2026-11-03', startTime: MORNING.start, classGroupId: MORNING.id };
    expect(attendanceStreak(entries, { before: tuesday }).current).toBe(1);
    // Treino da noite do mesmo dia: o da manhã entra.
    const evening = { date: '2026-11-03', startTime: EVENING.start, classGroupId: EVENING.id };
    expect(attendanceStreak(entries, { before: evening }).current).toBe(2);
  });

  it('streakLabel no singular e no plural', () => {
    expect(streakLabel(1)).toBe('1 treino seguido');
    expect(streakLabel(12)).toBe('12 treinos seguidos');
  });
});

describe('missingStudents', () => {
  function candidate(
    overrides: Partial<MissingCandidate> & Pick<MissingCandidate, 'id' | 'name'>,
  ): MissingCandidate {
    return { active: true, history: [], recent: [], ...overrides };
  }

  const absentTwice = (classGroupId = MORNING.id) => ({
    classGroupId,
    sessions: [
      { date: '2026-11-03', status: 'absent' as const },
      { date: '2026-11-04', status: 'absent' as const },
    ],
  });

  it('faltou às 2 últimas chamadas da turma: sumido, com as faltas seguidas', () => {
    const ana = candidate({
      id: '1',
      name: 'Ana',
      history: days('PAAA'),
      recent: [absentTwice()],
    });
    expect(missingStudents([ana])).toEqual([
      { student: ana, classGroupIds: [MORNING.id], missedCount: 3 },
    ]);
  });

  it('aluno inativo nunca aparece', () => {
    const inactive = candidate({
      id: '1',
      name: 'Inativo',
      active: false,
      history: days('AA'),
      recent: [absentTwice()],
    });
    expect(missingStudents([inactive])).toEqual([]);
  });

  it('falta justificada numa das 2 últimas tira da lista', () => {
    const bia = candidate({
      id: '1',
      name: 'Bia',
      history: days('AE'),
      recent: [
        {
          classGroupId: MORNING.id,
          sessions: [
            { date: '2026-11-03', status: 'absent' },
            { date: '2026-11-04', status: 'excused' },
          ],
        },
      ],
    });
    expect(missingStudents([bia])).toEqual([]);
  });

  it('turma com menos de 2 chamadas, ou em que ele ainda não estava, não decide', () => {
    const one = candidate({
      id: '1',
      name: 'Uma chamada',
      recent: [{ classGroupId: MORNING.id, sessions: [{ date: '2026-11-04', status: 'absent' }] }],
    });
    const newbie = candidate({
      id: '2',
      name: 'Novo',
      recent: [
        {
          classGroupId: MORNING.id,
          sessions: [
            { date: '2026-11-03', status: null },
            { date: '2026-11-04', status: 'absent' },
          ],
        },
      ],
    });
    expect(missingStudents([one, newbie])).toEqual([]);
  });

  it('aluno em duas turmas: só é sumido se não veio a nenhuma', () => {
    const cameToOther = candidate({
      id: '1',
      name: 'Foi na outra',
      recent: [
        absentTwice(MORNING.id),
        {
          classGroupId: EVENING.id,
          sessions: [
            { date: '2026-11-03', status: 'absent' },
            { date: '2026-11-04', status: 'present' },
          ],
        },
      ],
    });
    const goneFromBoth = candidate({
      id: '2',
      name: 'Sumiu das duas',
      history: [...days('AA'), ...days('AA', EVENING)],
      recent: [absentTwice(MORNING.id), absentTwice(EVENING.id)],
    });
    // Turma nova sem chamadas ainda não impede.
    const newOther = candidate({
      id: '3',
      name: 'Turma nova',
      history: days('AA'),
      recent: [absentTwice(MORNING.id), { classGroupId: EVENING.id, sessions: [] }],
    });
    const result = missingStudents([cameToOther, goneFromBoth, newOther]);
    expect(result.map((item) => [item.student.id, item.classGroupIds, item.missedCount])).toEqual([
      ['2', [MORNING.id, EVENING.id], 4],
      ['3', [MORNING.id], 2],
    ]);
  });

  it('ordem: mais faltas primeiro, depois o nome sem acento importar', () => {
    const make = (id: string, name: string, pattern: string) =>
      candidate({ id, name, history: days(pattern), recent: [absentTwice()] });
    const result = missingStudents([
      make('1', 'Davi', 'AA'),
      make('2', 'Érica', 'AA'),
      make('3', 'Bruno', 'AAAA'),
      make('4', 'Eduardo', 'AA'),
    ]);
    expect(result.map((item) => item.student.name)).toEqual(['Bruno', 'Davi', 'Eduardo', 'Érica']);
  });

  it('trailingAbsences para em presença ou justificada', () => {
    expect(trailingAbsences(days('AAPAA'))).toBe(2);
    expect(trailingAbsences(days('AEA'))).toBe(1);
    expect(trailingAbsences(days('AAA'))).toBe(3);
    expect(trailingAbsences(days('P'))).toBe(0);
  });

  it('missedLabel', () => {
    expect(missedLabel(1)).toBe('Faltou ao último treino');
    expect(missedLabel(3)).toBe('Faltou aos 3 últimos treinos');
  });
});

describe('mensagem aos pais', () => {
  it('usa o primeiro nome do responsável e do aluno, sem a turma', () => {
    expect(
      missingMessage({
        guardianName: '  Mariana Souza Lima ',
        schoolName: 'Escolinha Bola de Ouro',
        studentName: 'João Pedro Lima',
      }),
    ).toBe(
      'Oi, Mariana! Aqui é da Escolinha Bola de Ouro. Sentimos falta de João nos últimos ' +
        'treinos. Está tudo bem? Se precisar de alguma coisa, é só falar.',
    );
    expect(firstName('Ana')).toBe('Ana');
  });

  it('wa.me com o telefone só em dígitos e o texto codificado', () => {
    const link = whatsAppLink('+5512991234567', 'Oi, Ana! Está tudo bem? É só falar & pronto');
    expect(link).toBe(
      'https://wa.me/5512991234567?text=' +
        'Oi%2C%20Ana!%20Est%C3%A1%20tudo%20bem%3F%20%C3%89%20s%C3%B3%20falar%20%26%20pronto',
    );
    expect(decodeURIComponent(link.split('?text=')[1]!)).toBe(
      'Oi, Ana! Está tudo bem? É só falar & pronto',
    );
  });
});

describe('peso (150 alunos, 1 ano, 3 treinos por semana)', () => {
  it('o cálculo da escola inteira é rápido e o JSON do modo aluno é pequeno', () => {
    const statuses: AttendanceStatus[] = ['present', 'present', 'present', 'absent', 'excused'];
    const students: MissingCandidate[] = Array.from({ length: 150 }, (_, s) => {
      const history: AttendanceEntry[] = [];
      for (let week = 0; week < 52; week++) {
        for (const offset of [0, 2, 4]) {
          const index = week * 3 + offset + s;
          history.push(entry(addDays('2025-11-03', week * 7 + offset), statuses[index % 5]!));
        }
      }
      return {
        id: String(s),
        name: `Aluno ${s}`,
        active: true,
        history,
        recent: [absent2()],
      };
    });
    function absent2() {
      return {
        classGroupId: MORNING.id,
        sessions: [
          { date: '2026-10-28', status: 'absent' as const },
          { date: '2026-10-30', status: 'absent' as const },
        ],
      };
    }

    const started = performance.now();
    for (const student of students) attendanceStreak(student.history);
    missingStudents(students);
    const elapsed = performance.now() - started;

    // Modo aluno: o histórico inteiro de um aluno, como o banco devolve.
    const oneStudentJson = JSON.stringify(
      students[0]!.history.map((item) => ({
        date: item.date,
        class_group_id: item.classGroupId,
        start_time: item.startTime,
        status: item.status,
      })),
    );
    console.info(
      `[medição] 150 alunos × 156 treinos: ${elapsed.toFixed(1)} ms; ` +
        `histórico de 1 aluno: ${(oneStudentJson.length / 1024).toFixed(1)} KB`,
    );
    expect(elapsed).toBeLessThan(500);
    expect(oneStudentJson.length).toBeLessThan(30 * 1024);
  });
});
