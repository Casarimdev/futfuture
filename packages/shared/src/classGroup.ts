import { z } from 'zod';
import { NETWORK_ERROR_MESSAGE, UNKNOWN_ERROR_MESSAGE } from './authErrors';
import type { DbErrorLike } from './schoolErrors';

export interface Weekday {
  /** Valor no banco: 0 = domingo ... 6 = sábado. */
  value: number;
  /** Sigla no chip e na lista ("Seg"). */
  short: string;
  /** Nome completo, para o leitor de tela ("segunda-feira"). */
  long: string;
}

/** Dias da semana na ordem da tela: começa na segunda. No banco, 0 continua sendo domingo. */
export const WEEKDAYS: readonly Weekday[] = [
  { value: 1, short: 'Seg', long: 'segunda-feira' },
  { value: 2, short: 'Ter', long: 'terça-feira' },
  { value: 3, short: 'Qua', long: 'quarta-feira' },
  { value: 4, short: 'Qui', long: 'quinta-feira' },
  { value: 5, short: 'Sex', long: 'sexta-feira' },
  { value: 6, short: 'Sáb', long: 'sábado' },
  { value: 0, short: 'Dom', long: 'domingo' },
];

/** Posição do dia na tela: segunda 0 ... domingo 6. */
export function weekdayDisplayIndex(value: number): number {
  return (value + 6) % 7;
}

export const CLASS_GROUP_NAME_MAX = 80;
export const CLASS_GROUP_CAPACITY_MAX = 999;

/**
 * Máscara do campo de hora enquanto digita: "1830" → "18:30", "830" → "8:30".
 * Se o primeiro número for maior que 2, a hora tem um dígito só.
 */
export function formatTimeInput(next: string): string {
  const digits = next.replace(/\D/g, '');
  const hourLength = digits.charAt(0) > '2' ? 1 : 2;
  const hour = digits.slice(0, hourLength);
  const minutes = digits.slice(hourLength, hourLength + 2);
  return digits.length > hourLength ? `${hour}:${minutes}` : hour;
}

/** "18:00:00" (como o Postgres devolve) → "18:00", para pôr no campo. */
export function toTimeInput(dbTime: string): string {
  return dbTime.slice(0, 5);
}

/** Hora digitada → "HH:MM", ou `null` se não for uma hora. Aceita "18", "8:30", "1830". */
export function parseTime(input: string): string | null {
  const match = /^(\d{1,2})(?::?(\d{2}))?$/.exec(input.trim());
  if (!match) return null;
  const hour = Number(match[1]);
  const minutes = match[2] === undefined ? 0 : Number(match[2]);
  if (hour > 23 || minutes > 59) return null;
  return `${String(hour).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

/**
 * Hora já completa ("18:30", "8:30") → "HH:MM"; `null` enquanto ainda está sendo digitada ("18",
 * "18:3") ou vazia. O campo do celular passa por "1", "18", "18:3" até "18:30": a regra do fim só
 * olha a hora completa, para não mexer no fim no meio da digitação.
 */
export function completeTime(input: string): string | null {
  return /^\d{1,2}:\d{2}$/.test(input.trim()) ? parseTime(input) : null;
}

/** "18:30" (ou "18:30:00") → 1110 (minutos desde a meia-noite). */
export function timeToMinutes(time: string): number {
  const [hour = '0', minutes = '0'] = time.split(':');
  return Number(hour) * 60 + Number(minutes);
}

/** "18:00" + 60 → "19:00". `null` se passar de 23:59 (a turma não vira o dia). */
export function addMinutes(time: string, minutes: number): string | null {
  const total = timeToMinutes(time) + minutes;
  if (total < 0 || total >= 24 * 60) return null;
  const hour = String(Math.floor(total / 60)).padStart(2, '0');
  return `${hour}:${String(total % 60).padStart(2, '0')}`;
}

const DEFAULT_DURATION_MINUTES = 60;

/**
 * O fim depois de um novo início (os dois já completos, ver `completeTime`). Fim vazio: início +
 * 1 hora. Fim preenchido: mantém a duração que havia (18:00–19:30 e início 18:15 → 19:45). Se o
 * novo fim passaria de 23:59, ou se a duração antiga não faz sentido (fim antes do início, ou sem
 * início anterior), o fim fica como está e a validação do formulário avisa.
 */
export function nextEndTime(previousStart: string, nextStart: string, end: string): string {
  const start = completeTime(nextStart);
  if (!start) return end;
  if (end.trim() === '') return addMinutes(start, DEFAULT_DURATION_MINUTES) ?? end;
  const currentEnd = completeTime(end);
  const oldStart = completeTime(previousStart);
  if (!currentEnd || !oldStart) return end;
  const duration = timeToMinutes(currentEnd) - timeToMinutes(oldStart);
  if (duration <= 0) return end;
  return addMinutes(start, duration) ?? end;
}

const TIME_INVALID_MESSAGE = 'Digite a hora com 4 números, ex.: 18:00.';

function timeSchema(emptyMessage: string) {
  return z
    .string()
    .trim()
    .min(1, emptyMessage)
    .transform((value, ctx) => {
      const time = parseTime(value);
      if (!time) {
        ctx.addIssue({ code: 'custom', message: TIME_INVALID_MESSAGE });
        return z.NEVER;
      }
      return time;
    });
}

/** Texto opcional: vazio vira `null`. */
const optionalText = z
  .string()
  .trim()
  .transform((value) => (value === '' ? null : value));

const CAPACITY_MESSAGE = `Digite só números de 1 a ${CLASS_GROUP_CAPACITY_MAX}, ou deixe em branco.`;

export const classGroupSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Digite o nome da turma.')
      .max(CLASS_GROUP_NAME_MAX, `O nome pode ter até ${CLASS_GROUP_NAME_MAX} letras.`),
    weekdays: z
      .array(z.number().int().min(0).max(6))
      .transform((days) => [...new Set(days)].sort((a, b) => a - b))
      .pipe(z.array(z.number()).min(1, 'Escolha pelo menos um dia de treino.')),
    startTime: timeSchema('Digite a hora em que o treino começa.'),
    endTime: timeSchema('Digite a hora em que o treino termina.'),
    category: optionalText,
    capacity: optionalText.pipe(
      z
        .string()
        .regex(/^\d+$/, CAPACITY_MESSAGE)
        .transform(Number)
        .pipe(z.number().min(1, CAPACITY_MESSAGE).max(CLASS_GROUP_CAPACITY_MAX, CAPACITY_MESSAGE))
        .nullable(),
    ),
  })
  .superRefine((data, ctx) => {
    // "HH:MM" com zero à esquerda: a ordem do texto é a ordem do relógio.
    if (data.endTime <= data.startTime) {
      ctx.addIssue({
        code: 'custom',
        path: ['endTime'],
        message: 'O fim precisa ser depois do início, ex.: 18:00 às 19:00.',
      });
    }
  });

export type ClassGroupInput = z.input<typeof classGroupSchema>;
export type ClassGroupData = z.output<typeof classGroupSchema>;

/** "18:00" → "18h", "19:30:00" → "19h30". */
export function formatHour(time: string): string {
  const [hour = '0', minutes = '00'] = time.split(':');
  return `${Number(hour)}h${minutes === '00' ? '' : minutes}`;
}

/** Junta em português: "Seg", "Seg e Qua", "Seg, Qua e Sex". */
export function joinPtBr(items: readonly string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} e ${items[items.length - 1]}`;
}

/** "Seg, Qua e Sex, 18h às 19h30". Os dias saem na ordem da tela (segunda primeiro). */
export function formatSchedule(weekdays: readonly number[], start: string, end: string): string {
  const days = WEEKDAYS.filter((day) => weekdays.includes(day.value)).map((day) => day.short);
  return `${joinPtBr(days)}, ${formatHour(start)} às ${formatHour(end)}`;
}

interface SortableClassGroup {
  name: string;
  weekdays: readonly number[];
  start_time: string;
}

/**
 * Ordem da lista: pelo primeiro dia da semana (segunda → domingo), depois pelo horário de
 * início e, empatando, pelo nome. Devolve uma cópia.
 */
export function sortClassGroups<T extends SortableClassGroup>(groups: readonly T[]): T[] {
  const firstDay = (group: T) => Math.min(...group.weekdays.map(weekdayDisplayIndex));
  return [...groups].sort(
    (a, b) =>
      firstDay(a) - firstDay(b) ||
      a.start_time.localeCompare(b.start_time) ||
      a.name.localeCompare(b.name, 'pt-BR'),
  );
}

const PERMISSION_DENIED = '42501';
const CHECK_VIOLATION = '23514';

/**
 * Traduz um erro ao gravar uma turma numa frase para o dono. `status` é o da resposta:
 * 0 quando a requisição nem chegou ao servidor.
 */
export function classGroupErrorMessage(error: DbErrorLike, status?: number): string {
  if (status === 0) {
    return NETWORK_ERROR_MESSAGE;
  }
  if (error.hint === 'class_group_not_found') {
    return 'Não encontramos essa turma. Volte para a lista e tente de novo.';
  }
  if (error.code === PERMISSION_DENIED) {
    return 'Só o dono ou um administrador pode mudar as turmas.';
  }
  // O formulário já valida; isto cobre o que só o banco pega.
  if (error.code === CHECK_VIOLATION) {
    return 'Confira os dias e o horário (o fim depois do início) e tente de novo.';
  }
  return UNKNOWN_ERROR_MESSAGE;
}
