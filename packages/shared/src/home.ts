import { addDays, schoolToday, sortByStartTime, weekdayOf } from './attendance';
import { attendanceStreak, type AttendanceEntry } from './attendanceStreak';
import { WEEKDAYS } from './classGroup';

// Início do dono (tarefa 20). Regras puras: a entrada são as leituras que o app já faz (turmas,
// treinos com o placar da chamada, presenças); "hoje" e "agora" sempre no fuso da escola.

/** Treino com o placar da chamada salva (`total` 0 = sem chamada), como o app lê. */
export interface SessionScore {
  classGroupId: string;
  date: string;
  cancelled: boolean;
  present: number;
  total: number;
}

// ---------------------------------------------------------------------------
// Presença da semana
// ---------------------------------------------------------------------------

export interface WeekDayPresence {
  date: string;
  /** "Seg", "Ter"... */
  label: string;
  /** Nome do dia para o leitor de tela ("segunda-feira"). */
  spoken: string;
  present: number;
  total: number;
}

export interface WeekPresence {
  /** Segunda a domingo da semana de hoje. */
  days: WeekDayPresence[];
  /** Presentes sobre o total das chamadas feitas na semana, em %; `null` sem chamada. */
  percent: number | null;
}

/** Segunda-feira da semana de `date`. */
export function weekStart(date: string): string {
  return addDays(date, -((weekdayOf(date) + 6) % 7));
}

/**
 * Presença da semana (segunda a domingo) pelas chamadas feitas. Treino cancelado e treino sem
 * chamada não entram (nada a contar).
 */
export function weekPresence(sessions: readonly SessionScore[], today: string): WeekPresence {
  const monday = weekStart(today);
  const days = WEEKDAYS.map((weekday, index) => {
    const date = addDays(monday, index);
    let present = 0;
    let total = 0;
    for (const session of sessions) {
      if (session.date !== date || session.cancelled) continue;
      present += session.present;
      total += session.total;
    }
    return { date, label: weekday.short, spoken: weekday.long, present, total };
  });
  const present = days.reduce((sum, day) => sum + day.present, 0);
  const total = days.reduce((sum, day) => sum + day.total, 0);
  return { days, percent: total > 0 ? Math.round((present * 100) / total) : null };
}

// ---------------------------------------------------------------------------
// Treinos de hoje
// ---------------------------------------------------------------------------

/** Hora agora no fuso da escola, "HH:MM:SS" (compara com `start_time` e `end_time`). */
export function schoolTime(timeZone: string, now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).format(now);
}

/** "08:00:00" → "8:00" (horário grande dos treinos de hoje). */
export function formatClock(time: string): string {
  const [hour = '0', minutes = '00'] = time.split(':');
  return `${Number(hour)}:${minutes}`;
}

interface TodayGroup {
  id: string;
  name: string;
  weekdays: readonly number[];
  start_time: string;
  end_time: string;
}

/** `later`: ainda não começou; `now`: no horário; `past`: já acabou. */
export type TodayTiming = 'later' | 'now' | 'past';

export interface TodaySession<G extends TodayGroup = TodayGroup> {
  group: G;
  timing: TodayTiming;
  cancelled: boolean;
  /** Placar da chamada salva; `total` 0 = chamada ainda não feita. */
  present: number;
  total: number;
}

/** As turmas com treino hoje, em ordem de horário, com o andamento de cada uma. */
export function todaySessions<G extends TodayGroup>(
  groups: readonly G[],
  sessions: readonly SessionScore[],
  today: string,
  time: string,
): TodaySession<G>[] {
  const weekday = weekdayOf(today);
  return sortByStartTime(groups.filter((group) => group.weekdays.includes(weekday))).map(
    (group) => {
      const session = sessions.find(
        (item) => item.classGroupId === group.id && item.date === today,
      );
      const timing: TodayTiming =
        time < group.start_time ? 'later' : time < group.end_time ? 'now' : 'past';
      return {
        group,
        timing,
        cancelled: session?.cancelled ?? false,
        present: session?.present ?? 0,
        total: session?.total ?? 0,
      };
    },
  );
}

/**
 * Subtítulo do topo do início: "Nenhum treino hoje.", "3 treinos hoje. O treino do Sub-9 manhã
 * já começou." ou "2 treinos hoje. Todas as chamadas feitas." Treino cancelado não conta.
 */
export function homeSubtitle(sessions: readonly TodaySession[]): string {
  const active = sessions.filter((session) => !session.cancelled);
  if (active.length === 0) return 'Nenhum treino hoje.';
  const count = active.length === 1 ? '1 treino hoje.' : `${active.length} treinos hoje.`;
  const happening = active.find((session) => session.timing === 'now');
  if (happening) return `${count} O treino do ${happening.group.name} já começou.`;
  if (active.every((session) => session.total > 0)) return `${count} Todas as chamadas feitas.`;
  return count;
}

// ---------------------------------------------------------------------------
// Alunos e sequências
// ---------------------------------------------------------------------------

/** O aluno entrou no mês de `today` (no fuso da escola)? `createdAt` é o timestamptz do banco. */
export function isNewThisMonth(createdAt: string, timeZone: string, today: string): boolean {
  return schoolToday(timeZone, new Date(createdAt)).slice(0, 7) === today.slice(0, 7);
}

export interface TopStreak {
  id: string;
  name: string;
  current: number;
}

/**
 * Maiores sequências atuais (treinos seguidos com presença até agora), só com 1 ou mais.
 * Empate: ordem alfabética do nome.
 */
export function topStreaks(
  students: readonly { id: string; name: string; history: readonly AttendanceEntry[] }[],
  limit = 3,
): TopStreak[] {
  return students
    .map((student) => ({
      id: student.id,
      name: student.name,
      current: attendanceStreak(student.history).current,
    }))
    .filter((student) => student.current >= 1)
    .sort(
      (a, b) =>
        b.current - a.current || a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' }),
    )
    .slice(0, limit);
}
