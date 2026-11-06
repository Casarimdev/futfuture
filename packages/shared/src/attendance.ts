import { NETWORK_ERROR_MESSAGE, UNKNOWN_ERROR_MESSAGE } from './authErrors';
import { WEEKDAYS, joinPtBr } from './classGroup';
import type { DbErrorLike } from './schoolErrors';

// Chamada (tarefa 15). As janelas de dias são as mesmas dos gatilhos da migração
// 20261105180000_sessions_and_attendance; "hoje" é sempre no fuso da escola, como no banco.

export type AttendanceStatus = 'present' | 'absent' | 'excused';

/** Chamada de até 7 dias atrás até hoje. */
export const ATTENDANCE_PAST_DAYS = 7;
/** Cancelar treino até 30 dias à frente. */
export const CANCEL_FUTURE_DAYS = 30;
export const CANCEL_REASON_MAX = 200;

// ---------------------------------------------------------------------------
// Datas de calendário ("YYYY-MM-DD")
// ---------------------------------------------------------------------------

/**
 * Hoje no fuso da escola (`schools.timezone`), como `YYYY-MM-DD`. Nunca o relógio local do
 * aparelho: um celular em outro fuso, ou perto da meia-noite, daria outro dia que o banco.
 */
export function schoolToday(timeZone: string, now: Date = new Date()): string {
  // en-CA formata como YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

function toUtcDate(date: string): Date {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(year, month - 1, day));
}

/** `YYYY-MM-DD` mais `days` dias (negativo volta). */
export function addDays(date: string, days: number): string {
  const next = toUtcDate(date);
  next.setUTCDate(next.getUTCDate() + days);
  return next.toISOString().slice(0, 10);
}

/** Dia da semana (0 = domingo), como em `class_groups.weekdays`. */
export function weekdayOf(date: string): number {
  return toUtcDate(date).getUTCDay();
}

/** `true` se o texto é uma data de calendário de verdade ("2026-11-04"). */
export function isCalendarDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && addDays(value, 0) === value;
}

/**
 * Dias de treino da turma em volta de hoje: `past` de hoje até 7 dias atrás (mais recente
 * primeiro, hoje incluído) e `upcoming` de amanhã até 30 dias à frente (mais perto primeiro).
 */
export function trainingDays(
  weekdays: readonly number[],
  today: string,
): { past: string[]; upcoming: string[] } {
  const past: string[] = [];
  for (let offset = 0; offset <= ATTENDANCE_PAST_DAYS; offset++) {
    const date = addDays(today, -offset);
    if (weekdays.includes(weekdayOf(date))) past.push(date);
  }
  const upcoming: string[] = [];
  for (let offset = 1; offset <= CANCEL_FUTURE_DAYS; offset++) {
    const date = addDays(today, offset);
    if (weekdays.includes(weekdayOf(date))) upcoming.push(date);
  }
  return { past, upcoming };
}

/** O que dá para fazer num dia: chamada (de 7 dias atrás até hoje), só cancelar, ou nada. */
export function sessionDayKind(date: string, today: string): 'attendance' | 'future' | 'closed' {
  if (date > today) return date <= addDays(today, CANCEL_FUTURE_DAYS) ? 'future' : 'closed';
  return date >= addDays(today, -ATTENDANCE_PAST_DAYS) ? 'attendance' : 'closed';
}

const MONTHS_SHORT = [
  'jan',
  'fev',
  'mar',
  'abr',
  'mai',
  'jun',
  'jul',
  'ago',
  'set',
  'out',
  'nov',
  'dez',
];
const MONTHS_LONG = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

function weekday(date: string) {
  const value = weekdayOf(date);
  return WEEKDAYS.find((day) => day.value === value)!;
}

/** Nome do mês de uma data: "2026-10-10" → "outubro". */
export function monthName(date: string): string {
  return MONTHS_LONG[toUtcDate(date).getUTCMonth()]!;
}

/** "2026-11-04" → "Qua, 4 nov". */
export function formatSessionDate(date: string): string {
  const parsed = toUtcDate(date);
  return `${weekday(date).short}, ${parsed.getUTCDate()} ${MONTHS_SHORT[parsed.getUTCMonth()]}`;
}

/** "2026-11-04" → "quarta, 4 de novembro": a data do topo do início (como no desenho). */
export function formatHomeDate(date: string): string {
  const parsed = toUtcDate(date);
  const day = weekday(date).long.replace('-feira', '');
  return `${day}, ${parsed.getUTCDate()} de ${MONTHS_LONG[parsed.getUTCMonth()]}`;
}

/** "2026-11-04" → "quarta-feira, 4 de novembro", para o leitor de tela. */
export function formatSessionDateLong(date: string): string {
  const parsed = toUtcDate(date);
  return `${weekday(date).long}, ${parsed.getUTCDate()} de ${MONTHS_LONG[parsed.getUTCMonth()]}`;
}

/** "2026-11-04" → "4 de novembro"; com o ano quando é outro que `sameYearAs`. */
export function formatDayMonth(date: string, sameYearAs: string = date): string {
  const parsed = toUtcDate(date);
  const text = `${parsed.getUTCDate()} de ${MONTHS_LONG[parsed.getUTCMonth()]}`;
  return date.slice(0, 4) === sameYearAs.slice(0, 4) ? text : `${text} de ${date.slice(0, 4)}`;
}

/**
 * Chamada sem ninguém matriculado no dia. `earliestStart`: a matrícula mais antiga entre os
 * alunos atuais da turma, ou `null` se a turma não tem aluno nenhum. Acontece com quem acabou
 * de importar os alunos e abre a chamada de um dia anterior.
 */
export function noStudentsOnDayMessage(day: string, earliestStart: string | null): string {
  if (earliestStart === null || earliestStart <= day) return 'Nenhum aluno nesta turma neste dia.';
  return (
    `Ninguém estava matriculado nesta turma em ${formatDayMonth(day)}. ` +
    `Os alunos atuais entraram a partir de ${formatDayMonth(earliestStart, day)}.`
  );
}

interface SortableSession {
  name: string;
  start_time: string;
}

/** Treinos de hoje: pelo horário de início e depois pelo nome da turma. */
export function sortByStartTime<T extends SortableSession>(groups: readonly T[]): T[] {
  return [...groups].sort(
    (a, b) =>
      a.start_time.localeCompare(b.start_time) ||
      a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' }),
  );
}

// ---------------------------------------------------------------------------
// Marcação
// ---------------------------------------------------------------------------

/** Texto do selo. */
export const ATTENDANCE_LABELS: Record<AttendanceStatus, string> = {
  present: 'Presente',
  absent: 'Faltou',
  excused: 'Justificada',
};

/** Nome da ação e do estado para o leitor de tela. */
export const ATTENDANCE_SPOKEN: Record<AttendanceStatus, string> = {
  present: 'presente',
  absent: 'faltou',
  excused: 'falta justificada',
};

/** Um toque: presente ↔ faltou. Da falta justificada, um toque volta para presente. */
export function toggleAttendance(status: AttendanceStatus): AttendanceStatus {
  return status === 'present' ? 'absent' : 'present';
}

/** Quantos estão presentes (o placar). Falta justificada não conta como presente. */
export function countPresent(statuses: Iterable<AttendanceStatus>): number {
  let present = 0;
  for (const status of statuses) if (status === 'present') present++;
  return present;
}

/** "Arthur Lima" → "AL"; "Enzo" → "E"; "Ana Luísa de Souza" → "AS". */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.charAt(0) ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1]?.charAt(0) ?? '') : '';
  return (first + last).toUpperCase();
}

// ---------------------------------------------------------------------------
// Fila no aparelho
// ---------------------------------------------------------------------------

/** Chamada guardada no aparelho até ser enviada: só ids e status. */
export interface QueuedAttendance {
  /** Aleatório: identifica esta versão da chamada (salvar de novo gera outra). */
  id: string;
  classGroupId: string;
  date: string;
  entries: { studentId: string; status: AttendanceStatus }[];
}

/**
 * Põe a chamada no fim da fila. Uma chamada da mesma turma e do mesmo dia ainda não enviada
 * sai: a nova substitui (salvar de novo substitui também no aparelho).
 */
export function enqueueAttendance(
  queue: readonly QueuedAttendance[],
  item: QueuedAttendance,
): QueuedAttendance[] {
  return [
    ...queue.filter(
      (queued) => queued.classGroupId !== item.classGroupId || queued.date !== item.date,
    ),
    item,
  ];
}

// ---------------------------------------------------------------------------
// Erros
// ---------------------------------------------------------------------------

/**
 * `hint`s fixos das funções e gatilhos da chamada (migração 20261105180000) e os códigos por
 * aluno do `save_attendance`, com a frase para o dono ou o treinador.
 */
const HINT_MESSAGES: Record<string, string> = {
  class_group_not_found: 'Não encontramos essa turma. Volte para a lista e tente de novo.',
  class_group_archived: 'Essa turma foi arquivada e não tem mais chamada.',
  not_training_day: 'Esse dia não é dia de treino da turma. Escolha outro dia.',
  session_too_old: 'Só dá para fazer ou corrigir a chamada dos últimos 7 dias.',
  session_too_far: 'Só dá para cancelar treinos dos próximos 30 dias.',
  session_in_future: 'Esse treino ainda não aconteceu. A chamada abre no dia do treino.',
  session_cancelled: 'Esse treino foi cancelado. Para fazer a chamada, descancele o treino.',
  session_has_attendance: 'Esse treino já tem chamada e não pode ser cancelado.',
  session_not_cancelled: 'Esse treino não está mais cancelado. Volte e confira.',
  student_not_enrolled: 'O aluno não estava na turma nesse dia.',
  student_not_found: 'Não encontramos o aluno.',
  attendance_invalid: 'Não deu para salvar a chamada. Abra a turma de novo e salve outra vez.',
  cancel_reason_invalid: 'Escreva o motivo do cancelamento, com até 200 letras.',
  permission_denied: 'Você não tem permissão para fazer a chamada desta escola.',
  invalid_data: 'Não deu para salvar a chamada. Abra a turma de novo e salve outra vez.',
};

const PERMISSION_DENIED = '42501';

/**
 * Traduz um erro da chamada. Usa só o `code` e o `hint` (o `message` e o `details` do banco
 * nunca aparecem). `status` 0: a requisição nem chegou ao servidor.
 */
export function attendanceErrorMessage(error: DbErrorLike, status?: number): string {
  if (status === 0) return NETWORK_ERROR_MESSAGE;
  const byHint = error.hint ? HINT_MESSAGES[error.hint] : undefined;
  if (byHint) return byHint;
  if (error.code === PERMISSION_DENIED && status !== 401) return HINT_MESSAGES.permission_denied!;
  return UNKNOWN_ERROR_MESSAGE;
}

/** Frase de um código por aluno do `save_attendance`. */
export function attendanceCodeMessage(code: string | undefined): string {
  return (code && HINT_MESSAGES[code]) ?? UNKNOWN_ERROR_MESSAGE;
}

/**
 * A recusa é de regra do banco e não muda tentando de novo? Só então a chamada sai da fila.
 * Rede (status 0), erro do servidor (5xx), tempo esgotado e sessão expirada (401) ficam na
 * fila. Regra: um `hint` conhecido, ou 42501 com 403 (o usuário não é mais da escola).
 */
export function isRuleRefusal(error: DbErrorLike, status: number): boolean {
  if (status === 0 || status === 401 || status === 408 || status >= 500) return false;
  if (error.hint && error.hint in HINT_MESSAGES) return true;
  return error.code === PERMISSION_DENIED && status === 403;
}

/** Aviso de uma chamada da fila que o banco recusou (inteira ou de alguns alunos). */
export interface AttendanceRefusal {
  classGroupName: string;
  date: string;
  /** Recusa da chamada inteira (ex.: `session_cancelled`). */
  code?: string;
  /** Alunos recusados, com o código de cada um. */
  students: { name: string; code?: string }[];
}

/**
 * "A chamada de Sub-9 manhã de Ter, 4 nov não foi enviada. Esse treino foi cancelado. …" ou
 * "Na chamada de Sub-9 manhã de Ter, 4 nov, a presença de Ana e Bia não foi salva. Motivo: o
 * aluno não estava na turma nesse dia."
 */
export function attendanceRefusalMessage(refusal: AttendanceRefusal): string {
  const where = `${refusal.classGroupName} de ${formatSessionDate(refusal.date)}`;
  if (refusal.code) {
    return `A chamada de ${where} não foi enviada. ${attendanceCodeMessage(refusal.code)}`;
  }
  const byReason = new Map<string, string[]>();
  for (const student of refusal.students) {
    const reason = attendanceCodeMessage(student.code);
    byReason.set(reason, [...(byReason.get(reason) ?? []), student.name]);
  }
  const sentences = [...byReason].map(([reason, names]) => {
    const lower = reason.charAt(0).toLowerCase() + reason.slice(1);
    return `A presença de ${joinPtBr(names)} não foi salva. Motivo: ${lower}`;
  });
  const text = sentences.join(' ');
  return `Na chamada de ${where}: ${text.charAt(0).toLowerCase()}${text.slice(1)}`;
}
