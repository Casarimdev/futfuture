import { addDays, formatDayMonth, weekdayOf } from './attendance';
import { WEEKDAYS, formatHour, timeToMinutes, type Weekday } from './classGroup';
import { weekStart } from './home';

// Grade da semana do início (tarefa 30). Regras puras: a entrada são as turmas ativas como o app
// lê ("HH:MM:SS"); "hoje" vem de fora, sempre no fuso da escola.

interface ScheduleGroup {
  name: string;
  weekdays: readonly number[];
  start_time: string;
  end_time: string;
}

/** Horas cheias da grade: `startHour` incluída, `endHour` é a linha de baixo (até 24). */
export interface HourRange {
  startHour: number;
  endHour: number;
}

/**
 * Do começo da turma mais cedo ao fim da mais tarde, arredondado para a hora cheia (07:30–19:15
 * → 7h a 20h). `null` sem turma.
 */
export function hourRange(groups: readonly ScheduleGroup[]): HourRange | null {
  if (groups.length === 0) return null;
  const start = Math.min(...groups.map((group) => timeToMinutes(group.start_time)));
  const end = Math.max(...groups.map((group) => timeToMinutes(group.end_time)));
  return { startHour: Math.floor(start / 60), endHour: Math.ceil(end / 60) };
}

/** Turma encaixada no dia: `lane` é a faixa (0 à esquerda) e `lanes` quantas faixas o grupo tem. */
export interface PlacedBlock<G extends ScheduleGroup = ScheduleGroup> {
  group: G;
  lane: number;
  lanes: number;
}

function compareBlocks(a: ScheduleGroup, b: ScheduleGroup): number {
  return (
    a.start_time.localeCompare(b.start_time) ||
    a.end_time.localeCompare(b.end_time) ||
    a.name.localeCompare(b.name, 'pt-BR')
  );
}

/**
 * Turmas de um dia lado a lado, sem se cobrir. Ordem: início, fim e nome. Cada turma vai para a
 * primeira faixa livre; as que se sobrepõem em cadeia formam um grupo, e todas do grupo dividem a
 * largura pelo número de faixas dele. Encostar (17–18 e 18–19) não é sobrepor.
 */
export function layoutDay<G extends ScheduleGroup>(groups: readonly G[]): PlacedBlock<G>[] {
  const sorted = [...groups].sort(compareBlocks);
  const placed: PlacedBlock<G>[] = [];
  let cluster: PlacedBlock<G>[] = [];
  let laneEnds: number[] = [];
  let clusterEnd = -1;

  const closeCluster = () => {
    for (const block of cluster) block.lanes = laneEnds.length;
    cluster = [];
    laneEnds = [];
  };

  for (const group of sorted) {
    const start = timeToMinutes(group.start_time);
    const end = timeToMinutes(group.end_time);
    // Começa depois de tudo o que veio antes: grupo novo, faixas zeradas.
    const fresh = start >= clusterEnd;
    if (fresh) closeCluster();
    let lane = laneEnds.findIndex((laneEnd) => laneEnd <= start);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(end);
    } else {
      laneEnds[lane] = end;
    }
    clusterEnd = fresh ? end : Math.max(clusterEnd, end);
    const block = { group, lane, lanes: 1 };
    cluster.push(block);
    placed.push(block);
  }
  closeCluster();
  return placed;
}

export interface ScheduleDay<G extends ScheduleGroup = ScheduleGroup> {
  date: string;
  weekday: Weekday;
  isToday: boolean;
  blocks: PlacedBlock<G>[];
}

/** Segunda a domingo da semana de `today`, cada dia com as turmas encaixadas. */
export function weekSchedule<G extends ScheduleGroup>(
  groups: readonly G[],
  today: string,
): ScheduleDay<G>[] {
  const monday = weekStart(today);
  return WEEKDAYS.map((weekday, index) => {
    const date = addDays(monday, index);
    const value = weekdayOf(date);
    return {
      date,
      weekday,
      isToday: date === today,
      blocks: layoutDay(groups.filter((group) => group.weekdays.includes(value))),
    };
  });
}

/** Pedaço da linha do tempo: horas normais ou faixa compacta de horas sem treino. */
export interface TimelineSegment {
  kind: 'hours' | 'gap';
  fromHour: number;
  toHour: number;
}

/** A partir de quantas horas cheias seguidas sem treino a grade junta tudo numa faixa compacta. */
export const COMPACT_GAP_MIN_HOURS = 2;

/**
 * A faixa de horas cortada em pedaços. Uma hora está ocupada se algum treino passa por ela;
 * `COMPACT_GAP_MIN_HOURS` ou mais horas livres seguidas viram um `gap` ("Sem treinos das 10h às
 * 17h"); menos que isso continua com a altura normal.
 */
export function timelineSegments(
  range: HourRange,
  groups: readonly ScheduleGroup[],
): TimelineSegment[] {
  const busy = (hour: number) =>
    groups.some(
      (group) =>
        timeToMinutes(group.start_time) < (hour + 1) * 60 &&
        timeToMinutes(group.end_time) > hour * 60,
    );
  const segments: TimelineSegment[] = [];
  const push = (kind: TimelineSegment['kind'], fromHour: number, toHour: number) => {
    const last = segments[segments.length - 1];
    if (last && last.kind === kind) last.toHour = toHour;
    else segments.push({ kind, fromHour, toHour });
  };
  let hour = range.startHour;
  while (hour < range.endHour) {
    if (busy(hour)) {
      push('hours', hour, hour + 1);
      hour += 1;
      continue;
    }
    let free = hour;
    while (free < range.endHour && !busy(free)) free += 1;
    push(free - hour >= COMPACT_GAP_MIN_HOURS ? 'gap' : 'hours', hour, free);
    hour = free;
  }
  return segments;
}

/** Altura total da linha do tempo. */
export function timelineHeight(
  segments: readonly TimelineSegment[],
  hourHeight: number,
  gapHeight: number,
): number {
  return segments.reduce(
    (sum, segment) =>
      sum + (segment.kind === 'gap' ? gapHeight : (segment.toHour - segment.fromHour) * hourHeight),
    0,
  );
}

/**
 * Posição vertical de um horário ("18:30" ou "18:30:00") na linha do tempo, para o bloco e para a
 * linha da hora atual. `null` fora da faixa ou no meio de uma faixa compacta (lá não há treino).
 */
export function timelineOffset(
  segments: readonly TimelineSegment[],
  time: string,
  hourHeight: number,
  gapHeight: number,
): number | null {
  const minutes = timeToMinutes(time);
  let offset = 0;
  for (const segment of segments) {
    const from = segment.fromHour * 60;
    const to = segment.toHour * 60;
    if (segment.kind === 'hours') {
      if (minutes >= from && minutes <= to) return offset + ((minutes - from) / 60) * hourHeight;
      offset += (segment.toHour - segment.fromHour) * hourHeight;
    } else {
      if (minutes === from) return offset;
      if (minutes === to) return offset + gapHeight;
      if (minutes > from && minutes < to) return null;
      offset += gapHeight;
    }
  }
  return null;
}

/** "Sem treinos das 10h às 17h". */
export function gapLabel(segment: TimelineSegment): string {
  return `Sem treinos das ${formatHour(`${segment.fromHour}:00`)} às ${formatHour(`${segment.toHour}:00`)}`;
}

/** "9 a 15 de novembro"; virando o mês, "30 de novembro a 6 de dezembro". */
export function weekRangeLabel(today: string): string {
  const monday = weekStart(today);
  const sunday = addDays(monday, 6);
  const start =
    monday.slice(0, 7) === sunday.slice(0, 7)
      ? String(Number(monday.slice(8)))
      : formatDayMonth(monday, sunday);
  return `${start} a ${formatDayMonth(sunday)}`;
}

/** "1 turma", "3 turmas". */
export function classGroupCountLabel(count: number): string {
  return count === 1 ? '1 turma' : `${count} turmas`;
}
