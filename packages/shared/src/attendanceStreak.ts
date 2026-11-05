import type { AttendanceStatus } from './attendance';

// Sequência de presença e "sumidos dos treinos" (tarefa 23). Regras puras: a entrada são as
// presenças do aluno lidas pelas funções attendance_history e student_attendance_history
// (migração 20261105210000), que só filtram o necessário.

/** Uma presença do aluno: o treino (dia e turma, com o horário de início) e o status salvo. */
export interface AttendanceEntry {
  date: string;
  classGroupId: string;
  /** Horário de início da turma ("18:00:00"): ordena dois treinos do mesmo dia. */
  startTime: string;
  status: AttendanceStatus;
}

/** Posição de um treino na ordem das presenças. */
export type SessionPosition = Pick<AttendanceEntry, 'date' | 'startTime' | 'classGroupId'>;

/** Compara dois treinos: dia, horário da turma e id da turma (desempate fixo). */
export function compareSessions(a: SessionPosition, b: SessionPosition): number {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  if (a.startTime !== b.startTime) return a.startTime < b.startTime ? -1 : 1;
  if (a.classGroupId !== b.classGroupId) return a.classGroupId < b.classGroupId ? -1 : 1;
  return 0;
}

/** As presenças em ordem, sem confiar na ordem recebida. */
export function sortEntries(entries: readonly AttendanceEntry[]): AttendanceEntry[] {
  return [...entries].sort(compareSessions);
}

export interface Streak {
  /** Treinos seguidos com presença até agora. */
  current: number;
  /** A maior sequência do histórico recebido. */
  best: number;
}

/**
 * Sequência de presença do aluno (a criança, atravessando as turmas dela). Presença soma, falta
 * comum zera, falta justificada não soma nem quebra. Treino sem chamada (ou cancelado) não tem
 * registro e não entra; aluno novo não tem registro antes da matrícula, então começa do zero.
 * `before`: só conta o que vem antes desse treino (o número "de antes da chamada" aberta).
 */
export function attendanceStreak(
  entries: readonly AttendanceEntry[],
  options: { before?: SessionPosition } = {},
): Streak {
  const { before } = options;
  let current = 0;
  let best = 0;
  for (const entry of sortEntries(entries)) {
    if (before && compareSessions(entry, before) >= 0) break;
    if (entry.status === 'present') {
      current++;
      if (current > best) best = current;
    } else if (entry.status === 'absent') {
      current = 0;
    }
  }
  return { current, best };
}

/** "1 treino seguido", "12 treinos seguidos". Celebra, nunca culpa. */
export function streakLabel(count: number): string {
  return count === 1 ? '1 treino seguido' : `${count} treinos seguidos`;
}

// ---------------------------------------------------------------------------
// Sumidos dos treinos
// ---------------------------------------------------------------------------

/** Quantas das últimas chamadas de cada turma o aluno precisa ter faltado. */
export const MISSING_THRESHOLD = 2;

/** As últimas chamadas feitas de uma turma aberta do aluno, com o status dele (`null`: não estava). */
export interface RecentClassSessions {
  classGroupId: string;
  sessions: { date: string; status: AttendanceStatus | null }[];
}

export interface MissingCandidate {
  id: string;
  name: string;
  active: boolean;
  history: readonly AttendanceEntry[];
  /** Uma por turma com matrícula aberta. */
  recent: readonly RecentClassSessions[];
}

export interface MissingStudent<T extends MissingCandidate = MissingCandidate> {
  student: T;
  /** Turmas em que faltou às últimas chamadas. */
  classGroupIds: string[];
  /** Faltas comuns seguidas no fim do histórico (para em presença ou justificada). */
  missedCount: number;
}

type ClassVerdict = 'missed' | 'came' | 'unknown';

function classVerdict(recent: RecentClassSessions): ClassVerdict {
  const last = [...recent.sessions]
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
    .slice(-MISSING_THRESHOLD);
  if (last.some((session) => session.status === 'present' || session.status === 'excused')) {
    return 'came';
  }
  if (last.length === MISSING_THRESHOLD && last.every((session) => session.status === 'absent')) {
    return 'missed';
  }
  // Menos chamadas que o necessário, ou chamada em que ele ainda não estava.
  return 'unknown';
}

/** Faltas comuns seguidas no fim das presenças. */
export function trailingAbsences(entries: readonly AttendanceEntry[]): number {
  const sorted = sortEntries(entries);
  let count = 0;
  for (let index = sorted.length - 1; index >= 0; index--) {
    if (sorted[index]!.status !== 'absent') break;
    count++;
  }
  return count;
}

/**
 * Alunos sumidos dos treinos: ativos, que faltaram (falta comum) às 2 últimas chamadas de pelo
 * menos uma turma aberta e não vieram (nem justificaram) a nenhuma das últimas chamadas das
 * outras. Turma com menos de 2 chamadas, ou em que o aluno ainda não estava, não decide.
 * Ordem: mais faltas seguidas primeiro, depois o nome (pt-BR) e o id.
 */
export function missingStudents<T extends MissingCandidate>(
  candidates: readonly T[],
): MissingStudent<T>[] {
  const missing: MissingStudent<T>[] = [];
  for (const student of candidates) {
    if (!student.active) continue;
    const verdicts = student.recent.map((recent) => ({
      classGroupId: recent.classGroupId,
      verdict: classVerdict(recent),
    }));
    if (verdicts.some((item) => item.verdict === 'came')) continue;
    const classGroupIds = verdicts
      .filter((item) => item.verdict === 'missed')
      .map((item) => item.classGroupId);
    if (classGroupIds.length === 0) continue;
    missing.push({ student, classGroupIds, missedCount: trailingAbsences(student.history) });
  }
  return missing.sort(
    (a, b) =>
      b.missedCount - a.missedCount ||
      a.student.name.localeCompare(b.student.name, 'pt-BR', { sensitivity: 'base' }) ||
      (a.student.id < b.student.id ? -1 : a.student.id > b.student.id ? 1 : 0),
  );
}

/** "Faltou aos 3 últimos treinos." */
export function missedLabel(count: number): string {
  return count === 1 ? 'Faltou ao último treino' : `Faltou aos ${count} últimos treinos`;
}

// ---------------------------------------------------------------------------
// Mensagem aos pais (texto aprovado pelo Lucas)
// ---------------------------------------------------------------------------

/** "Ana Luísa de Souza" → "Ana". */
export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? '';
}

export function missingMessage(input: {
  guardianName: string;
  schoolName: string;
  studentName: string;
}): string {
  return (
    `Oi, ${firstName(input.guardianName)}! Aqui é da ${input.schoolName.trim()}. ` +
    `Sentimos falta de ${firstName(input.studentName)} nos últimos treinos. ` +
    'Está tudo bem? Se precisar de alguma coisa, é só falar.'
  );
}

/**
 * Link do WhatsApp com a mensagem pronta: abre o WhatsApp do próprio dono (no celular ou na
 * web), sem provedor e sem custo. `phone` em E.164 ("+5512991234567").
 */
export function whatsAppLink(phone: string, text: string): string {
  const digits = phone.replace(/\D/g, '');
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}
