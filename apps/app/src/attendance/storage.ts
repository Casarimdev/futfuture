import type { AttendanceStatus, QueuedAttendance } from '@futfuture/shared';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { largeSecureStore } from '../lib/largeSecureStore';

/**
 * O que a chamada guarda no aparelho, por usuário:
 * - turmas (id, nome, dias e horário) e a lista de cada turma (id e nome do aluno), para abrir a
 *   chamada sem internet. Nada de telefone, CPF ou nascimento;
 * - a fila de chamadas ainda não enviadas (só turma, dia, ids e status);
 * - os avisos de recusa (ids e códigos; os nomes saem da lista guardada na hora de mostrar).
 *
 * No celular, cifrado com o mesmo LargeSecureStore da sessão (chave nova a cada gravação). Na
 * web, o AsyncStorage (localStorage), como a sessão.
 */
const backend: Pick<typeof AsyncStorage, 'getItem' | 'setItem' | 'removeItem'> =
  Platform.OS === 'web' ? AsyncStorage : largeSecureStore;

export interface CachedClassGroup {
  id: string;
  name: string;
  weekdays: number[];
  start_time: string;
  end_time: string;
}

export interface CachedRoster {
  classGroupName: string;
  students: { id: string; name: string }[];
  /** Dia a que `statuses` se refere (a lista guardada é sempre a de hoje). */
  date?: string;
  /**
   * Último status de cada aluno conhecido do servidor nesse dia: o da última abertura com
   * internet ou do último envio que chegou. `null`: o aluno ainda não tinha chamada. Sem este
   * campo (ou de outro dia), não sabemos se a chamada já foi feita. Só ids e status.
   */
  statuses?: Record<string, AttendanceStatus | null>;
}

export interface AttendanceCache {
  classGroups: CachedClassGroup[];
  rosters: Record<string, CachedRoster>;
}

/** Recusa guardada até a pessoa fechar o aviso. */
export interface StoredRefusal {
  id: string;
  classGroupId: string;
  date: string;
  /** Recusa da chamada inteira. */
  code?: string;
  students: { studentId: string; code?: string }[];
}

export type { QueuedAttendance, AttendanceStatus };

const NAMES = ['cache', 'queue', 'refusals'] as const;
type Name = (typeof NAMES)[number];

// Só letras, números, ponto, hífen e sublinhado: o SecureStore recusa outras chaves.
function key(userId: string, name: Name): string {
  return `futfuture.attendance.${name}.${userId}`;
}

// Um acesso por vez. No celular, gravar é chave no SecureStore e depois o texto cifrado no
// AsyncStorage: uma leitura no meio decifraria com a chave errada e voltaria vazia (e um
// "lê, muda e grava" no meio apagaria o que estava guardado).
let chain: Promise<unknown> = Promise.resolve();

function serial<T>(task: () => Promise<T>): Promise<T> {
  const next = chain.then(task);
  chain = next.catch(() => undefined);
  return next;
}

async function rawRead<T>(userId: string, name: Name, fallback: T): Promise<T> {
  try {
    const raw = await backend.getItem(key(userId, name));
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    // Valor ilegível (ex.: chave do SecureStore perdida): começa de novo.
    return fallback;
  }
}

async function rawWrite(userId: string, name: Name, value: unknown): Promise<void> {
  await backend.setItem(key(userId, name), JSON.stringify(value));
}

function read<T>(userId: string, name: Name, fallback: T): Promise<T> {
  return serial(() => rawRead(userId, name, fallback));
}

function write(userId: string, name: Name, value: unknown): Promise<void> {
  return serial(() => rawWrite(userId, name, value));
}

/** Lê, muda e grava sem nenhum outro acesso no meio. */
function update<T>(userId: string, name: Name, fallback: T, change: (value: T) => T) {
  return serial(async () => rawWrite(userId, name, change(await rawRead(userId, name, fallback))));
}

const EMPTY_CACHE: AttendanceCache = { classGroups: [], rosters: {} };

export function readCache(userId: string): Promise<AttendanceCache> {
  return read(userId, 'cache', EMPTY_CACHE);
}

export function writeCache(userId: string, cache: AttendanceCache): Promise<void> {
  return write(userId, 'cache', cache);
}

/** Lê, muda e grava a lista guardada. Falha ao gravar não atrapalha a tela (é só um cache). */
export async function updateCache(
  userId: string,
  change: (cache: AttendanceCache) => AttendanceCache,
): Promise<void> {
  try {
    await update(userId, 'cache', EMPTY_CACHE, change);
  } catch {
    // Sem espaço ou sem acesso ao armazenamento: a tela segue com o que veio do banco.
  }
}

/**
 * Depois de um envio que chegou ao banco: os status salvos passam a ser os conhecidos do
 * servidor na lista guardada daquele dia (os alunos recusados ficam como estavam).
 */
export function rememberSavedStatuses(
  userId: string,
  classGroupId: string,
  date: string,
  saved: { studentId: string; status: AttendanceStatus }[],
): Promise<void> {
  return updateCache(userId, (cache) => {
    const roster = cache.rosters[classGroupId];
    if (!roster || roster.date !== date || !roster.statuses) return cache;
    const statuses = { ...roster.statuses };
    for (const entry of saved) statuses[entry.studentId] = entry.status;
    return { ...cache, rosters: { ...cache.rosters, [classGroupId]: { ...roster, statuses } } };
  });
}

export function readQueue(userId: string): Promise<QueuedAttendance[]> {
  return read<QueuedAttendance[]>(userId, 'queue', []);
}

export function writeQueue(userId: string, queue: QueuedAttendance[]): Promise<void> {
  return write(userId, 'queue', queue);
}

export function readRefusals(userId: string): Promise<StoredRefusal[]> {
  return read<StoredRefusal[]>(userId, 'refusals', []);
}

export function writeRefusals(userId: string, refusals: StoredRefusal[]): Promise<void> {
  return write(userId, 'refusals', refusals);
}

/** Lê, muda e grava os avisos de recusa de uma vez. */
export function updateRefusals(
  userId: string,
  change: (refusals: StoredRefusal[]) => StoredRefusal[],
): Promise<void> {
  return update<StoredRefusal[]>(userId, 'refusals', [], change);
}

/** Ao sair da conta: fila, avisos e listas guardadas saem do aparelho. */
export function clearAttendanceStorage(userId: string): Promise<void> {
  return serial(async () => {
    await Promise.all(
      NAMES.map((name) => backend.removeItem(key(userId, name)).catch(() => undefined)),
    );
  });
}
